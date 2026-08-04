import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getMyPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getPhoneState, latestOtp, cooldownRemainingMs } = await import("@/lib/phone.server");

    const state = await getPhoneState(supabaseAdmin, context.userId);
    if (!state) return { ok: false as const, error: "Profile not found." };
    const otp = await latestOtp(supabaseAdmin, context.userId);
    return {
      ok: true as const,
      phone: state.phone,
      verified: state.phone_verified,
      retryInMs: cooldownRemainingMs(otp?.sent_at),
    };
  });

export const sendPhoneOtp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ phone: z.string().trim().max(20).optional().nullable() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const {
      getPhoneState,
      latestOtp,
      cooldownRemainingMs,
      normalizePhone,
      generateOtp,
      deliverOtpSms,
      RESEND_COOLDOWN_MS,
    } = await import("@/lib/phone.server");

    const state = await getPhoneState(supabaseAdmin, context.userId);
    if (!state) return { ok: false as const, error: "Profile not found." };
    if (state.phone_verified)
      return { ok: false as const, error: "Your phone number is already verified." };

    let phone = state.phone;
    if (data.phone) {
      const normalized = normalizePhone(data.phone);
      if (!normalized)
        return { ok: false as const, error: "Enter a valid 10-digit Indian mobile number." };
      if (normalized !== state.phone) {
        const { data: taken } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("phone", normalized)
          .neq("id", context.userId)
          .maybeSingle();
        if (taken)
          return { ok: false as const, error: "That number is already linked to another account." };
        await supabaseAdmin
          .from("profiles")
          .update({ phone: normalized })
          .eq("id", context.userId);
      }
      phone = normalized;
    }
    if (!phone) return { ok: false as const, error: "Add your phone number first." };

    const previous = await latestOtp(supabaseAdmin, context.userId);
    const remaining = cooldownRemainingMs(previous?.sent_at);
    if (remaining > 0) {
      return {
        ok: false as const,
        error: `Please wait ${Math.ceil(remaining / 1000)}s before requesting another code.`,
        retryInMs: remaining,
      };
    }

    const code = generateOtp();
    await supabaseAdmin.from("phone_otps").insert({ user_id: context.userId, phone, code });
    await deliverOtpSms(phone, code);

    return { ok: true as const, phone, retryInMs: RESEND_COOLDOWN_MS };
  });

export const verifyPhoneOtp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ code: z.string().trim().regex(/^[0-9]{6}$/, "Enter the 6-digit code") }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getPhoneState, latestOtp, isOtpExpired, MAX_OTP_ATTEMPTS } = await import(
      "@/lib/phone.server"
    );

    const state = await getPhoneState(supabaseAdmin, context.userId);
    if (!state) return { ok: false as const, error: "Profile not found." };
    if (state.phone_verified) return { ok: true as const, already: true };

    const otp = await latestOtp(supabaseAdmin, context.userId);
    if (!otp || otp.consumed)
      return { ok: false as const, expired: true, error: "Request a new code to continue." };
    if (isOtpExpired(otp.sent_at))
      return { ok: false as const, expired: true, error: "That code expired. Request a new one." };
    if (otp.attempts >= MAX_OTP_ATTEMPTS)
      return {
        ok: false as const,
        expired: true,
        error: "Too many wrong attempts. Request a new code.",
      };

    if (otp.code !== data.code) {
      await supabaseAdmin
        .from("phone_otps")
        .update({ attempts: otp.attempts + 1 })
        .eq("id", otp.id);
      return { ok: false as const, error: "That code is incorrect." };
    }

    await supabaseAdmin.from("phone_otps").update({ consumed: true }).eq("id", otp.id);
    await supabaseAdmin
      .from("profiles")
      .update({ phone_verified: true, phone_verified_at: new Date().toISOString() })
      .eq("id", context.userId);

    return { ok: true as const, already: false };
  });
