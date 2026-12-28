import { createFileRoute } from "@tanstack/react-router";
import {
  decideSpacePayAction,
  extractSpacePayOrderIds,
  getSpacePayOrder,
  readSpacePayConfig,
} from "@/lib/spacepay";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const Route = createFileRoute("/api/spacepay/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const config = readSpacePayConfig();
        if (!config) return json({ ok: false, error: "SpacePay is not configured." }, 503);

        const rawBody = await request.text();
        const orderIds = extractSpacePayOrderIds(rawBody);
        if (orderIds.length === 0) return json({ ok: true, ignored: true });

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          let deposit:
            | {
                id: string;
                method: string;
                status: string;
                spacepay_payment_id: string | null;
                spacepay_amount_paise: number | null;
              }
            | null = null;
          let spacepayOrderId: string | null = null;

          for (const orderId of orderIds) {
            const byPayment = await supabaseAdmin
              .from("deposits")
              .select("id, method, status, spacepay_payment_id, spacepay_amount_paise")
              .eq("spacepay_payment_id", orderId)
              .maybeSingle();
            if (byPayment.data) {
              deposit = byPayment.data;
              spacepayOrderId = byPayment.data.spacepay_payment_id ?? orderId;
              break;
            }
            if (UUID_RE.test(orderId)) {
              const byId = await supabaseAdmin
                .from("deposits")
                .select("id, method, status, spacepay_payment_id, spacepay_amount_paise")
                .eq("id", orderId)
                .eq("method", "spacepay")
                .maybeSingle();
              if (byId.data) {
                deposit = byId.data;
                spacepayOrderId = byId.data.spacepay_payment_id ?? (orderId === byId.data.id ? null : orderId);
                break;
              }
            }
          }
          if (!deposit || deposit.method !== "spacepay") return json({ ok: true, ignored: true });
          if (deposit.status !== "pending") {
            return json({ ok: true, status: deposit.status });
          }
          if (!spacepayOrderId) return json({ ok: true, ignored: true });

          // Webhook bodies are not trusted: always confirm against SpacePay's order-status API.
          const result = await getSpacePayOrder(config, spacepayOrderId);
          if (!result.found || !result.order) {
            return json({ ok: true, ignored: true, pending: true });
          }
          const order = result.order;
          const action = decideSpacePayAction(order.status);
          if (action === "ignore") return json({ ok: true, status: "pending" });

          if (action === "confirm") {
            const { data: res, error } = await supabaseAdmin.rpc("confirm_spacepay_deposit", {
              _deposit_id: deposit.id,
              _payment_id: order.orderId,
              _paid_paise: order.amountPaise,
            });
            if (error) {
              console.error("[SpacePay] webhook confirm error", error);
              return json({ ok: false, error: "Could not confirm deposit." }, 500);
            }
            const outcome = (res ?? {}) as { ok?: boolean; error?: string; status?: string };
            if (!outcome.ok) {
              console.error("[SpacePay] webhook confirm rejected", deposit.id, outcome.error);
              return json({ ok: false, error: outcome.error ?? "Rejected." }, 200);
            }
            return json({ ok: true, status: outcome.status ?? "approved" });
          }

          const { data: res, error } = await supabaseAdmin.rpc("fail_spacepay_deposit", {
            _deposit_id: deposit.id,
            _payment_id: order.orderId,
            _status: order.status,
          });
          if (error) {
            console.error("[SpacePay] webhook fail-mark error", error);
            return json({ ok: false, error: "Could not update deposit." }, 500);
          }
          const outcome = (res ?? {}) as { ok?: boolean; error?: string; status?: string };
          if (!outcome.ok) {
            console.error("[SpacePay] webhook fail-mark rejected", deposit.id, outcome.error);
            return json({ ok: false, error: outcome.error ?? "Rejected." }, 200);
          }
          return json({ ok: true, status: outcome.status ?? "rejected" });
        } catch (error) {
          console.error("[SpacePay] webhook processing failed", error);
          return json({ ok: false, error: "Webhook processing failed." }, 500);
        }
      },
    },
  },
});
