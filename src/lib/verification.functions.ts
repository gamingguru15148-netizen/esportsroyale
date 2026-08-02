import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const sendVerificationEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ redirectTo: z.string().url().max(400) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createSupabasePublicClient } = await import("@/lib/supabase-public.server");
    const { getVerificationState, cooldownRemainingMs } = await import(
      "@/lib/verification.server"
    );

    const state = await getVerificationState(supabaseAdmin, context.userId);
    if (!state) return { ok: false as const, error: "Profile not found." };
    if (state.email_verified)
      return { ok: false as const, error: "Your email is already verified." };

    const remaining = cooldownRemainingMs(state.verification_sent_at);
    if (remaining > 0) {
      return {
        ok: false as const,
        error: `Please wait ${Math.ceil(remaining / 1000)}s before requesting another email.`,
        retryInMs: remaining,
      };
    }

    const { error } = await createSupabasePublicClient().auth.signInWithOtp({
      email: state.email,
      options: { shouldCreateUser: false, emailRedirectTo: data.redirectTo },
    });
    if (error) {
      return {
        ok: false as const,
        error: "Could not send the email right now. Try again in a minute.",
      };
    }

    const sentAt = new Date().toISOString();
    await supabaseAdmin
      .from("profiles")
      .update({ verification_sent_at: sentAt })
      .eq("id", context.userId);

    return { ok: true as const, sentAt, email: state.email };
  });

export const confirmEmailVerified = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getVerificationState, isLinkExpired } = await import("@/lib/verification.server");

    const state = await getVerificationState(supabaseAdmin, context.userId);
    if (!state) return { ok: false as const, error: "Profile not found." };
    if (state.email_verified) return { ok: true as const, already: true };

    if (isLinkExpired(state.verification_sent_at)) {
      return {
        ok: false as const,
        expired: true,
        error: "That verification link has expired. Request a new one below.",
      };
    }

    await supabaseAdmin
      .from("profiles")
      .update({ email_verified: true, email_verified_at: new Date().toISOString() })
      .eq("id", context.userId);

    return { ok: true as const, already: false };
  });
