import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { registrationSchema, loginSchema, fieldErrors } from "./account-validation";

export const signUpUser = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => data)
  .handler(async ({ data }) => {
    const parsed = registrationSchema.safeParse(data);
    if (!parsed.success)
      return {
        ok: false as const,
        error: "Please check your details.",
        fields: fieldErrors(parsed.error),
      };
    const input = parsed.data;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { normalizePhone } = await import("@/lib/phone.server");
    const phone = normalizePhone(input.phone);
    if (!phone)
      return { ok: false as const, error: "Enter a valid 10-digit Indian mobile number." };
    const email = input.email.toLowerCase();
    for (const [column, value, message] of [
      ["username", input.username, "That username is already taken."],
      ["email", email, "An account with that email already exists."],
      ["phone", phone, "An account with that phone number already exists."],
    ] as const) {
      const { data: existing, error } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq(column, value)
        .maybeSingle();
      if (error) return { ok: false as const, error: "Something went wrong. Please try again." };
      if (existing) return { ok: false as const, error: message };
    }
    let referrerId: string | null = null;
    if (input.referralCode) {
      const { data: ref, error } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .ilike("referral_code", input.referralCode)
        .maybeSingle();
      if (error) return { ok: false as const, error: "Something went wrong. Please try again." };
      if (!ref)
        return {
          ok: false as const,
          error: "That referral code doesn't exist.",
          fields: { referralCode: "That referral code doesn't exist." },
        };
      referrerId = ref.id;
    }
    // Preserve the existing no-verification registration behavior.
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: input.password,
      email_confirm: true,
      user_metadata: { username: input.username },
    });
    if (error || !created.user)
      return {
        ok: false as const,
        error: error?.message?.toLowerCase().includes("already")
          ? "An account with that email already exists."
          : "Could not create your account. Please try again.",
      };
    const { createProfileRecords } = await import("@/lib/registration");
    const profileResult = await createProfileRecords(supabaseAdmin, {
      userId: created.user.id,
      username: input.username,
      email,
      phone,
      referralCode: `${input.username.slice(0, 6).toUpperCase()}${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
      referredBy: referrerId,
    });
    if (!profileResult.ok) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      return {
        ok: false as const,
        error:
          profileResult.code === "23505"
            ? "Those account details are already in use. Please check them."
            : "Could not create your account. Please try again.",
      };
    }
    return { ok: true as const };
  });

export const signInAccount = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => data)
  .handler(async ({ data }) => {
    const parsed = loginSchema.safeParse(data);
    if (!parsed.success)
      return {
        ok: false as const,
        error: "Please check your details.",
        fields: fieldErrors(parsed.error),
      };
    const { identifier, password } = parsed.data;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { normalizePhone } = await import("@/lib/phone.server");
    const select = "id,email,banned,ban_reason";
    const emailLogin = identifier.includes("@");
    const isPhone = !emailLogin && /^(?:\+91|91)?[6-9][0-9]{9}$/.test(identifier);
    let profile: {
      id: string;
      email: string | null;
      banned: boolean;
      ban_reason: string | null;
    } | null = null;
    if (emailLogin) {
      const { data } = await supabaseAdmin
        .from("profiles")
        .select(select)
        .eq("email", identifier.toLowerCase())
        .maybeSingle();
      profile = data;
    } else {
      if (isPhone) {
        const { data } = await supabaseAdmin
          .from("profiles")
          .select(select)
          .eq("phone", normalizePhone(identifier) ?? "")
          .maybeSingle();
        profile = data;
      }
      if (!profile) {
        const { data } = await supabaseAdmin
          .from("profiles")
          .select(select)
          .ilike("username", identifier)
          .maybeSingle();
        profile = data;
      }
    }
    if (!profile?.email)
      return { ok: false as const, error: "Phone, email, username or password is incorrect." };
    return await authenticate(profile, password, false);
  });

// The separate admin login retains its existing username credential.
export const signInWithUsername = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => data)
  .handler(async ({ data }) => {
    const parsed = z
      .object({
        username: z.string().trim().min(1).max(64),
        password: z.string().min(1).max(72),
        admin: z.literal(true),
      })
      .safeParse(data);
    if (!parsed.success)
      return { ok: false as const, error: "Enter your admin username and password." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id,email,banned,ban_reason")
      .ilike("username", parsed.data.username)
      .maybeSingle();
    if (!profile?.email) return { ok: false as const, error: "Username or password is incorrect." };
    return await authenticate(profile, parsed.data.password, true);
  });

async function authenticate(
  profile: { id: string; email: string | null; banned: boolean; ban_reason: string | null },
  password: string,
  admin: boolean,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { createSupabasePublicClient } = await import("@/lib/supabase-public.server");
  const { count, error: limitError } = await supabaseAdmin
    .from("action_attempts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", profile.id)
    .eq("action", "login_fail")
    .gte("created_at", new Date(Date.now() - 15 * 60 * 1000).toISOString());
  if (limitError) return { ok: false as const, error: "Something went wrong. Please try again." };
  if ((count ?? 0) >= 5)
    return {
      ok: false as const,
      error: "Too many attempts. Please wait 15 minutes and try again.",
    };
  if (!profile.email)
    return { ok: false as const, error: "Phone, email, username or password is incorrect." };
  const client = createSupabasePublicClient();
  const { data: session, error } = await client.auth.signInWithPassword({
    email: profile.email,
    password,
  });
  if (error || !session.session) {
    await supabaseAdmin
      .from("action_attempts")
      .insert({ user_id: profile.id, action: "login_fail" });
    return { ok: false as const, error: "Phone, email, username or password is incorrect." };
  }
  if (profile.banned) {
    await client.auth.signOut();
    return {
      ok: false as const,
      error: `This account has been banned.${profile.ban_reason ? ` Reason: ${profile.ban_reason}` : " Contact support for help."}`,
    };
  }
  if (admin) {
    const { data: isAdmin } = await client.rpc("has_role", {
      _user_id: profile.id,
      _role: "admin",
    });
    if (!isAdmin) {
      await client.auth.signOut();
      return { ok: false as const, error: "This account is not an admin." };
    }
  }
  const { error: stampError } = await supabaseAdmin
    .from("profiles")
    .update({ last_login_at: new Date().toISOString() })
    .eq("id", profile.id);
  if (stampError) {
    await client.auth.signOut();
    return { ok: false as const, error: "Could not start your session. Please try again." };
  }
  return {
    ok: true as const,
    access_token: session.session.access_token,
    refresh_token: session.session.refresh_token,
  };
}
