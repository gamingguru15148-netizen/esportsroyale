import { createFileRoute } from "@tanstack/react-router";

function unavailable() {
  return new Response(
    JSON.stringify({
      error: { code: "SERVICE_UNAVAILABLE", message: "Payments are temporarily unavailable." },
    }),
    {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    },
  );
}

export const Route = createFileRoute("/api/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { createProductionPaymentDeps, handleWebhook } =
            await import("@/lib/payments/handlers.server");
          return await handleWebhook(request, await createProductionPaymentDeps());
        } catch (error) {
          console.error(
            JSON.stringify({
              level: "error",
              event: "payments.route_bootstrap_failed",
              route: "webhook",
              message: error instanceof Error ? error.message : "Unknown error",
            }),
          );
          return unavailable();
        }
      },
    },
  },
});
