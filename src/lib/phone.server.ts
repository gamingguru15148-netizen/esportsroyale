import type { SupabaseClient } from "@supabase/supabase-js";

/** An OTP stays valid for 10 minutes. */
export const OTP_TTL_MS = 10 * 60 * 1000;
/** A new OTP can only be requested once every 60 seconds. */
export const RESEND_COOLDOWN_MS = 60 * 1000;
/** Maximum wrong attempts before the code is burned. */
export const MAX_OTP_ATTEMPTS = 5;

export const VERIFY_REQUIRED_MESSAGE =
  "Verify your phone number to unlock deposits, withdrawals and rewards.";

type AdminClient = SupabaseClient<any, any, any>;

/** Normalises an Indian mobile number to +91XXXXXXXXXX. */
export function normalizePhone(input: string) {
  const digits = input.replace(/[^0-9]/g, "");
  const last10 = digits.slice(-10);
  if (last10.length !== 10 || !/^[6-9]/.test(last10)) return null;
  return `+91${last10}`;
}

export function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Placeholder SMS delivery. Replace the body with an MSG91 API call once
 * credentials are available — the rest of the flow stays the same.
 */
export async function deliverOtpSms(phone: string, code: string) {
  console.log(`[MOCK SMS] OTP for ${phone}: ${code}`);
  return { ok: true as const, mocked: true as const };
}

export async function getPhoneState(supabaseAdmin: AdminClient, userId: string) {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("id, phone, phone_verified")
    .eq("id", userId)
    .maybeSingle();
  return data as { id: string; phone: string | null; phone_verified: boolean } | null;
}

/** Returns an error string when the account has no verified phone number yet. */
export async function requireVerifiedPhone(supabaseAdmin: AdminClient, userId: string) {
  const state = await getPhoneState(supabaseAdmin, userId);
  if (!state) return "Profile not found.";
  if (!state.phone_verified) return VERIFY_REQUIRED_MESSAGE;
  return null;
}

export async function latestOtp(supabaseAdmin: AdminClient, userId: string) {
  const { data } = await supabaseAdmin
    .from("phone_otps")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as
    | {
        id: string;
        phone: string;
        code: string;
        attempts: number;
        consumed: boolean;
        sent_at: string;
      }
    | null;
}

export function cooldownRemainingMs(sentAt: string | null | undefined) {
  if (!sentAt) return 0;
  return Math.max(0, RESEND_COOLDOWN_MS - (Date.now() - new Date(sentAt).getTime()));
}

export function isOtpExpired(sentAt: string) {
  return Date.now() - new Date(sentAt).getTime() > OTP_TTL_MS;
}
