import type { SupabaseClient } from "@supabase/supabase-js";

/** Verification links stay valid for 30 minutes. */
export const VERIFICATION_TTL_MS = 30 * 60 * 1000;
/** A new verification email can only be requested once every 60 seconds. */
export const RESEND_COOLDOWN_MS = 60 * 1000;

export const VERIFY_REQUIRED_MESSAGE =
  "Verify your email to unlock deposits, withdrawals and rewards.";

type AdminClient = SupabaseClient<any, any, any>;

export async function getVerificationState(supabaseAdmin: AdminClient, userId: string) {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("id, email, email_verified, verification_sent_at")
    .eq("id", userId)
    .maybeSingle();
  return data as
    | { id: string; email: string; email_verified: boolean; verification_sent_at: string | null }
    | null;
}

/** Returns an error string when the account is not email-verified yet. */
export async function requireVerifiedEmail(supabaseAdmin: AdminClient, userId: string) {
  const state = await getVerificationState(supabaseAdmin, userId);
  if (!state) return "Profile not found.";
  if (!state.email_verified) return VERIFY_REQUIRED_MESSAGE;
  return null;
}

export function cooldownRemainingMs(sentAt: string | null) {
  if (!sentAt) return 0;
  const elapsed = Date.now() - new Date(sentAt).getTime();
  return Math.max(0, RESEND_COOLDOWN_MS - elapsed);
}

export function isLinkExpired(sentAt: string | null) {
  if (!sentAt) return true;
  return Date.now() - new Date(sentAt).getTime() > VERIFICATION_TTL_MS;
}
