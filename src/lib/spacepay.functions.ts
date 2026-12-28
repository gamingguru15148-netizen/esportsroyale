import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import {
  SPACEPAY_MIN_AMOUNT_CENTS,
  createSpacePayPayment,
  decideSpacePayAction,
  getSpacePayPayment,
  minimumRoyalCoinsForSpacePay,
  parseInrPerUsd,
  readSpacePayConfig,
  usdCentsForRoyalCoins,
} from "./spacepay";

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
  return { enabled: readSpacePayConfig() !== null, minAmountCents: SPACEPAY_MIN_AMOUNT_CENTS };
});

export const createSpacePayDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ amount: z.number().int().min(1).max(1000000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const config = readSpacePayConfig();
    if (!config) return { ok: false as const, error: "UPI payments via SpacePay are not set up yet." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!(await allow(supabaseAdmin, context.userId, "spacepay_deposit", 10, 60))) {
      return { ok: false as const, error: "Too many add-money requests. Try again in an hour." };
    }

    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("min_deposit, inr_per_usd")
      .eq("id", 1)
      .maybeSingle();
    const inrPerUsd = parseInrPerUsd(settings?.inr_per_usd);
    const minDeposit = Math.max(
      settings?.min_deposit ?? 10,
      minimumRoyalCoinsForSpacePay(inrPerUsd),
    );
    if (data.amount < minDeposit) {
      return {
        ok: false as const,
        error: `Minimum UPI deposit is ${minDeposit} Royal Coins ($${(SPACEPAY_MIN_AMOUNT_CENTS / 100).toFixed(2)}).`,
      };
    }
    const usdCents = usdCentsForRoyalCoins(data.amount, inrPerUsd);
    if (usdCents < SPACEPAY_MIN_AMOUNT_CENTS) {
      return { ok: false as const, error: "Amount is below the SpacePay minimum." };
    }

    const { data: deposit, error: insertError } = await supabaseAdmin
      .from("deposits")
      .insert({
        user_id: context.userId,
        amount: data.amount,
        utr: null,
        method: "spacepay",
        spacepay_amount_cents: usdCents,
        status: "pending",
      })
      .select("id")
      .single();
    if (insertError || !deposit) {
      return { ok: false as const, error: "Could not start the UPI deposit. Please try again." };
    }

    const origin = new URL(getRequest().url).origin;
    const redirectUrl = `${origin}/wallet?spacepay=return&deposit=${deposit.id}`;
    const created = await createSpacePayPayment(config, {
      amountCents: usdCents,
      orderId: deposit.id,
      redirectUrl,
      customerRefId: context.userId,
      description: `Royal Coins deposit (${data.amount})`,
    });
    if (!created.ok) {
      await supabaseAdmin.from("deposits").delete().eq("id", deposit.id);
      return { ok: false as const, error: created.error };
    }

    await supabaseAdmin
      .from("deposits")
      .update({
        spacepay_payment_id: created.paymentId,
        spacepay_checkout_url: created.paymentUrl,
      })
      .eq("id", deposit.id);

    if (!created.paymentUrl) {
      return { ok: false as const, error: "SpacePay did not return a checkout link. Please try again." };
    }
    return {
      ok: true as const,
      depositId: deposit.id,
      url: created.paymentUrl,
      amountCents: usdCents,
    };
  });

export const syncSpacePayDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ depositId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: deposit } = await supabaseAdmin
      .from("deposits")
      .select("id, user_id, method, status, spacepay_payment_id, spacepay_amount_cents")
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

    const payment = await getSpacePayPayment(config, deposit.spacepay_payment_id);
    if (!payment) return { ok: true as const, status: deposit.status, coins: 0 };

    const action = decideSpacePayAction({ event: "sync", payment });
    if (action === "confirm") {
      const { data: res, error } = await supabaseAdmin.rpc("confirm_spacepay_deposit", {
        _deposit_id: deposit.id,
        _payment_id: payment.paymentId,
        _paid_cents: payment.amountCents,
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
        _payment_id: payment.paymentId,
        _status: payment.status,
      });
      if (error) console.error("[SpacePay] fail mark failed", error);
      const r = (res ?? {}) as { status?: string };
      return { ok: true as const, status: r.status ?? "rejected", coins: 0 };
    }
    return { ok: true as const, status: deposit.status, coins: 0 };
  });
