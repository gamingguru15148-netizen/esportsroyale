import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const signUpSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(20, "Username must be under 20 characters")
    .regex(/^[a-zA-Z0-9_]+$/, "Only letters, numbers and underscores"),
  email: z.string().trim().email("Enter a valid email address").max(120),
  phone: z.string().trim().min(10, "Enter a valid mobile number").max(20),
  password: z.string().min(6, "Password must be at least 6 characters").max(72),
  referralCode: z.string().trim().max(20).optional().nullable(),
});

const signInSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(72),
  admin: z.boolean().optional(),
});

function makeReferralCode(username: string) {
  const base = username.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6) || "ROYALE";
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${base}${suffix}`;
}

export const signUpUser = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => signUpSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { normalizePhone } = await import("@/lib/phone.server");

    const phone = normalizePhone(data.phone);
    if (!phone)
      return { ok: false as const, error: "Enter a valid 10-digit Indian mobile number." };

    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("username", data.username)
      .maybeSingle();
    if (existing) return { ok: false as const, error: "That username is already taken." };

    const { data: phoneTaken } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (phoneTaken)
      return { ok: false as const, error: "An account with that phone number already exists." };

    let referrer: { id: string } | null = null;
    if (data.referralCode) {
      const { data: ref } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .ilike("referral_code", data.referralCode)
        .maybeSingle();
      if (!ref) return { ok: false as const, error: "That referral code doesn't exist." };
      referrer = ref;
    }

    const email = data.email.toLowerCase();
    const { data: emailTaken } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", email)
      .maybeSingle();
    if (emailTaken)
      return { ok: false as const, error: "An account with that email already exists." };

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { username: data.username, phone },
    });
    if (createError || !created.user) {
      return {
        ok: false as const,
        error: createError?.message?.includes("already")
          ? "That username is already taken."
          : "Could not create the account. Try again.",
      };
    }

    const userId = created.user.id;
    const { error: profileError } = await supabaseAdmin.from("profiles").insert({
      id: userId,
      username: data.username,
      email,
      phone,
      referral_code: makeReferralCode(data.username),
      referred_by: referrer?.id ?? null,
    });
    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      return { ok: false as const, error: "Could not create the profile. Try again." };
    }

    await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: "user" });
    if (referrer) {
      await supabaseAdmin
        .from("referrals")
        .insert({ referrer_id: referrer.id, referred_id: userId, status: "pending" });
    }

    return { ok: true as const };
  });

export const signInWithUsername = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => signInSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createSupabasePublicClient } = await import("@/lib/supabase-public.server");

    const identifier = data.username;
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, email, banned")
      .ilike("username", identifier)
      .maybeSingle();

    if (!profile?.email) return { ok: false as const, error: "Invalid username or password." };
    if (profile.banned) return { ok: false as const, error: "This account has been banned." };

    if (data.admin) {
      const { data: isAdmin } = await supabaseAdmin.rpc("has_role", {
        _user_id: profile.id,
        _role: "admin",
      });
      if (!isAdmin) return { ok: false as const, error: "This account is not an admin." };
    }

    const publicClient = createSupabasePublicClient();
    const { data: session, error } = await publicClient.auth.signInWithPassword({
      email: profile.email,
      password: data.password,
    });
    if (error || !session.session) {
      return { ok: false as const, error: "Invalid username or password." };
    }

    return {
      ok: true as const,
      access_token: session.session.access_token,
      refresh_token: session.session.refresh_token,
    };
  });
