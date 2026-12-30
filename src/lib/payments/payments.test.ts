import { createHmac } from "node:crypto";
import { test } from "node:test";
import { equal, ok, rejects } from "node:assert/strict";
import {
  PaymentProviderError,
  buildUpiIntent,
  createFamPayOrder,
  verifyFamPayWebhookSignature,
} from "./fampay.server";
import {
  DEFAULT_MERCHANT_UPI_ID,
  normalizePaymentApiBaseUrl,
  readPaymentsConfig,
  type PaymentsConfig,
} from "./config.server";
import { COIN_PACKS, normalizeProviderStatus } from "./shared";

function sign(body: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}

test("coin packs are fixed on the server with rupee prices", () => {
  equal(COIN_PACKS.pack_100.coins, 100);
  equal(COIN_PACKS.pack_100.amountInr, 99);
  equal(COIN_PACKS.pack_550.coins, 550);
  equal(COIN_PACKS.pack_550.amountInr, 499);
});

test("payment base URL normalisation accepts https and appends the API prefix", () => {
  equal(normalizePaymentApiBaseUrl(undefined), "https://payzapi.in/api/v1");
  equal(normalizePaymentApiBaseUrl("https://pay.example.com"), "https://pay.example.com/api/v1");
  equal(
    normalizePaymentApiBaseUrl("https://pay.example.com/api/v1/"),
    "https://pay.example.com/api/v1",
  );
  equal(
    normalizePaymentApiBaseUrl("https://pay.example.com/custom?x=1#frag"),
    "https://pay.example.com/custom",
  );
  equal(normalizePaymentApiBaseUrl("ftp://pay.example.com"), null);
  equal(normalizePaymentApiBaseUrl("https://user:pass@pay.example.com"), null);
});

test("payment config keeps secrets server-side and defaults the merchant UPI", () => {
  const config = readPaymentsConfig({
    PAYMENT_API_BASE_URL: "https://pay.example.com",
    PAYMENT_API_SECRET_KEY: "fp_live_test",
    PAYMENT_WEBHOOK_SECRET: "whsec_test",
  });
  equal(config.apiBaseUrl, "https://pay.example.com/api/v1");
  equal(config.apiKey, "fp_live_test");
  equal(config.webhookSecret, "whsec_test");
  equal(config.merchantUpiId, DEFAULT_MERCHANT_UPI_ID);

  const custom = readPaymentsConfig({ MERCHANT_UPI_ID: "bad upi" });
  equal(custom.merchantUpiId, null);
});

test("webhook signature verification matches HMAC-SHA256 over the raw body", () => {
  const secret = "whsec_unit_test";
  const rawBody = JSON.stringify({
    event: "order.paid",
    order_id: "FG-1",
    amount: 99,
    payable_amount: 99.42,
    utr: "412345678901",
  });
  const signature = sign(rawBody, secret);

  equal(verifyFamPayWebhookSignature(rawBody, signature, secret), true);
  equal(verifyFamPayWebhookSignature(rawBody, signature.slice(7), secret), true);
  equal(verifyFamPayWebhookSignature(rawBody, signature.toUpperCase(), secret), true);
  equal(verifyFamPayWebhookSignature(`${rawBody} `, signature, secret), false);
  equal(verifyFamPayWebhookSignature(rawBody, sign(rawBody, "wrong-secret"), secret), false);
  equal(verifyFamPayWebhookSignature(rawBody, "sha256=deadbeef", secret), false);
  equal(verifyFamPayWebhookSignature(rawBody, null, secret), false);
  equal(verifyFamPayWebhookSignature(rawBody, signature, ""), false);
});

test("UPI intent fallback uses the server-configured merchant UPI without exposing it in responses", () => {
  const config: PaymentsConfig = {
    apiBaseUrl: "https://pay.example.com/api/v1",
    apiKey: "key",
    webhookSecret: "secret",
    merchantUpiId: "9958025731@yesfam",
  };
  const intent = buildUpiIntent(config, {
    orderId: "er_abc12345",
    amountInr: 99,
    note: "Starter Pack",
  });
  ok(intent?.startsWith("upi://pay?pa=9958025731%40yesfam&"));
  ok(intent?.includes("am=99.00"));
  ok(intent?.includes("tr=er_abc12345"));
  ok(intent?.includes("cu=INR"));

  equal(
    buildUpiIntent(
      { ...config, merchantUpiId: null },
      { orderId: "er_x", amountInr: 99, note: "x" },
    ),
    null,
  );
});

test("provider statuses map onto the order status set", () => {
  equal(normalizeProviderStatus("PAID"), "PAID");
  equal(normalizeProviderStatus("paid"), "PAID");
  equal(normalizeProviderStatus("EXPIRED"), "EXPIRED");
  equal(normalizeProviderStatus("CANCELLED"), "FAILED");
  equal(normalizeProviderStatus("PENDING"), "PENDING");
  equal(normalizeProviderStatus("something-else"), "PENDING");
});

test("createFamPayOrder sends the server amount and falls back to the merchant UPI intent", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const config: PaymentsConfig = {
    apiBaseUrl: "https://pay.example.com/api/v1",
    apiKey: "fp_live_unit",
    webhookSecret: "whsec_unit",
    merchantUpiId: "surajhere@fam",
  };

  const created = await createFamPayOrder(
    config,
    {
      orderId: "er_order_12345",
      amountInr: 99,
      customerEmail: "player@test.dev",
      note: "Starter Pack",
    },
    async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          ok: true,
          order_id: "FG-UNIT-1",
          amount: 99,
          payable_amount: 99.42,
          payment_provider: "fampay",
          status: "pending",
          payment_url: "https://pay.example.com/checkout/FG-UNIT-1",
          upi_link: "upi://pay?pa=surajhere%40fam&am=99.42",
          qr_data: "data:image/png;base64,QUJD",
          expires_at: new Date(Date.now() + 900_000).toISOString(),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  );

  equal(capturedUrl, "https://pay.example.com/api/v1/create");
  equal(capturedInit?.method, "POST");
  const headers = capturedInit?.headers as Record<string, string>;
  equal(headers["X-Api-Key"], "fp_live_unit");
  const sent = JSON.parse(String(capturedInit?.body)) as Record<string, unknown>;
  equal(sent.amount, 99);
  equal(sent.client_order_id, "er_order_12345");
  equal(sent.payment_provider, "fampay");
  equal(sent.description, "Starter Pack");
  equal(sent.customer_email, "player@test.dev");

  equal(created.providerOrderId, "FG-UNIT-1");
  equal(created.paymentUrl, "https://pay.example.com/checkout/FG-UNIT-1");
  equal(created.upiLink, "upi://pay?pa=surajhere%40fam&am=99.42");
  equal(created.qrBase64, "data:image/png;base64,QUJD");
  equal(created.exactAmountInr, 99.42);
  ok(created.expiresAt && !Number.isNaN(Date.parse(created.expiresAt)));
});

test("createFamPayOrder throws a provider error when the API rejects the order", async () => {
  const config: PaymentsConfig = {
    apiBaseUrl: "https://pay.example.com/api/v1",
    apiKey: "fp_live_unit",
    webhookSecret: "whsec_unit",
    merchantUpiId: "9958025731@yesfam",
  };
  await rejects(
    () =>
      createFamPayOrder(
        config,
        { orderId: "er_order_12345", amountInr: 99, note: "Starter Pack" },
        async () =>
          new Response(JSON.stringify({ ok: false, error: "amount must be at least 10" }), {
            status: 400,
          }),
      ),
    (error: unknown) =>
      error instanceof PaymentProviderError &&
      error.code === "REJECTED" &&
      error.message.includes("amount must be at least 10"),
  );
});
