import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import {
  SPACEPAY_MIN_AMOUNT_PAISE,
  createSpacePayPayment,
  decideSpacePayAction,
  getSpacePayOrder,
  normalizeIndianMobile,
  readSpacePayConfig,
  royalCoinsForRupees,
} from "./spacepay";
import { resolveTopupOffer, type TopupOffer } from "./topup-offers";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function allow(admin: Admin, userId: string, action: string, max: number, minutes: number) {
  const { data, error } = await admin.rpc("hit_rate_limit", {
    _user_id: userId,
    _action: action,
    _max: max,
    _window_minutes: minutes,
  });
  return !error && data === true;
}

export const getSpacePayStatus = createServerFn({ method: "GET" }).handler(async () => {
  return { enabled: readSpacePayConfig() !== null, minAmountPaise: SPACEPAY_MIN_AMOUNT_PAISE };
});

export const createSpacePayDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        amount: z.number().int().min(1).max(1000000),
        mobile: z.string().trim().min(10).max(15),
        offerId: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const config = readSpacePayConfig();
    if (!config)
      return { ok: false as const, error: "UPI payments via SpacePay are not set up yet." };
    const mobile = normalizeIndianMobile(data.mobile);
    if (!mobile) {
      return { ok: false as const, error: "Enter a valid 10-digit Indian mobile number." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!(await allow(supabaseAdmin, context.userId, "spacepay_deposit", 10, 60))) {
      return { ok: false as const, error: "Too many add-money requests. Try again in an hour." };
    }

    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("min_deposit, rupees_per_coin")
      .eq("id", 1)
      .maybeSingle();
    const minDeposit = Math.max(
      settings?.min_deposit ?? 10,
      Math.ceil(SPACEPAY_MIN_AMOUNT_PAISE / 100),
    );
    if (data.amount < minDeposit) {
      return {
        ok: false as const,
        error: `Minimum UPI deposit is ₹${minDeposit}.`,
      };
    }
    const amountPaise = data.amount * 100;
    const rupeesPerCoin = Number(settings?.rupees_per_coin ?? 1);
    const coins = royalCoinsForRupees(data.amount, rupeesPerCoin);
    if (coins < 1) {
      return { ok: false as const, error: "Amount is too small to credit any Royal Coins." };
    }

    const offerResult = await resolveTopupOffer(
      async (id) => {
        const { data: offer } = await supabaseAdmin
          .from("topup_offers")
          .select("id, topup_amount, bonus_coins, active")
          .eq("id", id)
          .maybeSingle();
        return (offer as TopupOffer | null) ?? null;
      },
      data.offerId,
      data.amount,
    );
    if (!offerResult.ok) return { ok: false as const, error: offerResult.error };
    const offer = offerResult.offer;

    const { data: deposit, error: insertError } = await supabaseAdmin
      .from("deposits")
      .insert({
        user_id: context.userId,
        amount: data.amount,
        utr: null,
        method: "spacepay",
        spacepay_amount_paise: amountPaise,
        status: "pending",
        topup_offer_id: offer?.id ?? null,
        bonus_coins: offer?.bonus_coins ?? 0,
      })
      .select("id")
      .single();
    if (insertError || !deposit) {
      return { ok: false as const, error: "Could not start the UPI deposit. Please try again." };
    }

    const origin = new URL(getRequest().url).origin;
    const redirectUrl = `${origin}/wallet?spacepay=return&deposit=${deposit.id}`;
    const created = await createSpacePayPayment(config, {
      amountPaise,
      orderId: deposit.id,
      redirectUrl,
      customerMobile: mobile,
      note: `Royal Coins deposit ₹${data.amount}`,
    });
    if (!created.ok) {
      await supabaseAdmin.from("deposits").delete().eq("id", deposit.id);
      return { ok: false as const, error: created.error };
    }

    const { error: updateError } = await supabaseAdmin
      .from("deposits")
      .update({
        spacepay_payment_id: created.orderId,
        spacepay_checkout_url: created.paymentUrl,
      })
      .eq("id", deposit.id);
    if (updateError) {
      await supabaseAdmin.from("deposits").delete().eq("id", deposit.id);
      return { ok: false as const, error: "Could not start the UPI deposit. Please try again." };
    }

    return {
      ok: true as const,
      depositId: deposit.id,
      url: created.paymentUrl,
      amountPaise,
      coins,
      bonus: offer?.bonus_coins ?? 0,
    };
  });

export const syncSpacePayDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ depositId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: deposit } = await supabaseAdmin
      .from("deposits")
      .select("id, user_id, method, status, spacepay_payment_id, spacepay_amount_paise")
      .eq("id", data.depositId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!deposit || deposit.method !== "spacepay") {
      return { ok: false as const, error: "Deposit not found." };
    }
    if (deposit.status !== "pending" || !deposit.spacepay_payment_id) {
      return { ok: true as const, status: deposit.status, coins: 0 };
    }

    const config = readSpacePayConfig();
    if (!config) return { ok: true as const, status: deposit.status, coins: 0 };

    const result = await getSpacePayOrder(config, deposit.spacepay_payment_id);
    if (!result.found || !result.order) {
      if (result.message) console.error("[SpacePay] order status", result.message, deposit.id);
      return { ok: true as const, status: deposit.status, coins: 0 };
    }

    const action = decideSpacePayAction(result.order.status);
    if (action === "confirm") {
      const { data: res, error } = await supabaseAdmin.rpc("confirm_spacepay_deposit", {
        _deposit_id: deposit.id,
        _payment_id: result.order.orderId,
        _paid_paise: result.order.amountPaise,
      });
      if (error) {
        console.error("[SpacePay] confirm failed", error);
        return { ok: true as const, status: deposit.status, coins: 0 };
      }
      const r = (res ?? {}) as { ok?: boolean; status?: string; coins?: number; error?: string };
      if (!r.ok) {
        console.error("[SpacePay] confirm rejected", r.error, deposit.id);
        return { ok: true as const, status: deposit.status, coins: 0 };
      }
      return {
        ok: true as const,
        status: r.status ?? "approved",
        coins: typeof r.coins === "number" ? r.coins : 0,
      };
    }
    if (action === "fail") {
      const { data: res, error } = await supabaseAdmin.rpc("fail_spacepay_deposit", {
        _deposit_id: deposit.id,
        _payment_id: result.order.orderId,
        _status: result.order.status,
      });
      if (error) console.error("[SpacePay] fail mark failed", error);
      const r = (res ?? {}) as { status?: string };
      return { ok: true as const, status: r.status ?? "rejected", coins: 0 };
    }
    return { ok: true as const, status: deposit.status, coins: 0 };
  });
