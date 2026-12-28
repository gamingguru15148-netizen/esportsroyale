import { createFileRoute } from "@tanstack/react-router";
import {
  decideSpacePayAction,
  parseSpacePayWebhook,
  readSpacePayConfig,
  verifySpacePaySignature,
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
        const valid = await verifySpacePaySignature({
          secret: config.webhookSecret,
          timestamp: request.headers.get("x-spacepay-timestamp"),
          signature: request.headers.get("x-spacepay-signature"),
          rawBody,
        });
        if (!valid) return json({ ok: false, error: "Invalid signature." }, 401);

        const event = parseSpacePayWebhook(rawBody);
        const action = decideSpacePayAction(event);
        const payment = event?.payment;
        if (action === "ignore" || !payment) return json({ ok: true, ignored: true });

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          let deposit: { id: string; method: string } | null = null;
          const byPayment = await supabaseAdmin
            .from("deposits")
            .select("id, method")
            .eq("spacepay_payment_id", payment.paymentId)
            .maybeSingle();
          if (byPayment.data) {
            deposit = byPayment.data;
          } else if (payment.orderId && UUID_RE.test(payment.orderId)) {
            const byOrder = await supabaseAdmin
              .from("deposits")
              .select("id, method")
              .eq("id", payment.orderId)
              .eq("method", "spacepay")
              .maybeSingle();
            if (byOrder.data) deposit = byOrder.data;
          }
          if (!deposit || deposit.method !== "spacepay") return json({ ok: true, ignored: true });

          if (action === "confirm") {
            const { data: res, error } = await supabaseAdmin.rpc("confirm_spacepay_deposit", {
              _deposit_id: deposit.id,
              _payment_id: payment.paymentId,
              _paid_cents: payment.amountCents,
            });
            if (error) {
              console.error("[SpacePay] webhook confirm error", error);
              return json({ ok: false, error: "Could not confirm deposit." }, 500);
            }
            const result = (res ?? {}) as { ok?: boolean; error?: string };
            if (!result.ok) {
              console.error("[SpacePay] webhook confirm rejected", deposit.id, result.error);
              return json({ ok: false, error: result.error ?? "Rejected." }, 200);
            }
            return json({ ok: true, status: "approved" });
          }

          const { data: res, error } = await supabaseAdmin.rpc("fail_spacepay_deposit", {
            _deposit_id: deposit.id,
            _payment_id: payment.paymentId,
            _status: payment.status,
          });
          if (error) {
            console.error("[SpacePay] webhook fail-mark error", error);
            return json({ ok: false, error: "Could not update deposit." }, 500);
          }
          const result = (res ?? {}) as { ok?: boolean; error?: string };
          if (!result.ok) {
            console.error("[SpacePay] webhook fail-mark rejected", deposit.id, result.error);
            return json({ ok: false, error: result.error ?? "Rejected." }, 200);
          }
          return json({ ok: true, status: "rejected" });
        } catch (error) {
          console.error("[SpacePay] webhook processing failed", error);
          return json({ ok: false, error: "Webhook processing failed." }, 500);
        }
      },
    },
  },
});
