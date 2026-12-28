import { test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import {
  SPACEPAY_MIN_AMOUNT_CENTS,
  createSpacePayPayment,
  decideSpacePayAction,
  getSpacePayPayment,
  hmacSha256Hex,
  minimumRoyalCoinsForSpacePay,
  parseCreatePaymentResponse,
  parseInrPerUsd,
  parsePaymentDetails,
  parseSpacePayWebhook,
  readSpacePayConfig,
  usdCentsForRoyalCoins,
  verifySpacePaySignature,
} from "./spacepay";

const config = {
  secretKey: "sk_test_123",
  webhookSecret: "whsec_test_123",
  apiUrl: "https://api-testnet.spacepay.co.uk",
};

test("config requires both secret key and webhook secret", () => {
  equal(readSpacePayConfig({}), null);
  equal(readSpacePayConfig({ SPACEPAY_SECRET_KEY: "sk" }), null);
  const parsed = readSpacePayConfig({
    SPACEPAY_SECRET_KEY: " sk ",
    SPACEPAY_WEBHOOK_SECRET: "whs",
    SPACEPAY_API_URL: "https://api-testnet.spacepay.co.uk/",
  });
  deepEqual(parsed, {
    secretKey: "sk",
    webhookSecret: "whs",
    apiUrl: "https://api-testnet.spacepay.co.uk",
  });
  equal(readSpacePayConfig({ SPACEPAY_SECRET_KEY: "sk", SPACEPAY_WEBHOOK_SECRET: "w" })?.apiUrl, "https://api.spacepay.co.uk");
});

test("amount conversion prices Royal Coins in USD cents and enforces the $4 minimum", () => {
  equal(usdCentsForRoyalCoins(850, 85), 1000);
  equal(usdCentsForRoyalCoins(340, 85), SPACEPAY_MIN_AMOUNT_CENTS);
  equal(usdCentsForRoyalCoins(1, 85), 2);
  equal(usdCentsForRoyalCoins(100, 0), 118);
  equal(minimumRoyalCoinsForSpacePay(85), 340);
  equal(minimumRoyalCoinsForSpacePay(83.5), 334);
  equal(parseInrPerUsd(null), 85);
  equal(parseInrPerUsd(-5), 85);
  equal(parseInrPerUsd("90"), 90);
});

test("create payment response parser accepts camelCase and snake_case fields", () => {
  deepEqual(
    parseCreatePaymentResponse({ paymentUrl: "https://pay.example/1", paymentId: "pay_1" }),
    { paymentId: "pay_1", paymentUrl: "https://pay.example/1" },
  );
  deepEqual(
    parseCreatePaymentResponse({ checkout_url: "https://pay.example/2", payment_id: "pay_2" }),
    { paymentId: "pay_2", paymentUrl: "https://pay.example/2" },
  );
  deepEqual(parseCreatePaymentResponse({ payment: { id: "pay_3", url: "https://pay.example/3" } }), {
    paymentId: "pay_3",
    paymentUrl: "https://pay.example/3",
  });
  equal(parseCreatePaymentResponse({ paymentUrl: "https://pay.example/x" }), null);
  equal(parseCreatePaymentResponse(null), null);
});

test("webhook and status payloads map to confirm, fail or ignore", () => {
  const completed = parseSpacePayWebhook(
    JSON.stringify({
      event: "payment.updated",
      data: { id: "pay_1", status: "completed", orderId: "order-1", amountInCents: 500 },
    }),
  );
  deepEqual(completed, {
    event: "payment.updated",
    payment: {
      paymentId: "pay_1",
      status: "completed",
      orderId: "order-1",
      amountCents: 500,
      paymentUrl: null,
    },
  });
  equal(decideSpacePayAction(completed), "confirm");

  for (const status of ["failed", "expired", "cancelled", "canceled"]) {
    const event = parseSpacePayWebhook(JSON.stringify({ event: "payment.updated", data: { id: "pay_2", status } }));
    equal(decideSpacePayAction(event), "fail");
  }
  for (const status of ["pending", "processing", "funds_received_underpaid"]) {
    const event = parseSpacePayWebhook(JSON.stringify({ event: "payment.updated", data: { id: "pay_3", status } }));
    equal(decideSpacePayAction(event), "ignore");
  }
  equal(decideSpacePayAction(parseSpacePayWebhook(JSON.stringify({ event: "withdrawal.updated", data: { id: "w1", status: "completed" } }))), "confirm");
  equal(decideSpacePayAction(parseSpacePayWebhook(JSON.stringify({ event: "payment.updated", data: {} }))), "ignore");
  equal(parseSpacePayWebhook("not json"), null);

  const details = parsePaymentDetails({
    data: { payment_id: "pay_9", status: "completed", amount_in_cents: "900", order_id: "o9" },
  });
  ok(details);
  equal(details.paymentId, "pay_9");
  equal(details.amountCents, 900);
  equal(details.orderId, "o9");
  equal(decideSpacePayAction({ event: "sync", payment: details }), "confirm");
});

test("signature verification uses HMAC-SHA256 of timestamp and raw body", async () => {
  equal(
    await hmacSha256Hex("Jefe", "what do ya want for nothing?"),
    "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
  );
  const rawBody = JSON.stringify({ event: "payment.updated", data: { id: "pay_1", status: "completed" } });
  const timestamp = "1767225600";
  const signature = await hmacSha256Hex(config.webhookSecret, `${timestamp}.${rawBody}`);
  equal(
    await verifySpacePaySignature({ secret: config.webhookSecret, timestamp, rawBody, signature }),
    true,
  );
  equal(
    await verifySpacePaySignature({ secret: config.webhookSecret, timestamp, rawBody, signature: signature.toUpperCase() }),
    true,
  );
  equal(
    await verifySpacePaySignature({ secret: config.webhookSecret, timestamp: "1767225601", rawBody, signature }),
    false,
  );
  equal(
    await verifySpacePaySignature({ secret: config.webhookSecret, timestamp, rawBody: rawBody + " ", signature }),
    false,
  );
  equal(await verifySpacePaySignature({ secret: config.webhookSecret, timestamp: null, rawBody, signature }), false);
  equal(await verifySpacePaySignature({ secret: config.webhookSecret, timestamp, rawBody, signature: "abc" }), false);
});

test("createSpacePayPayment sends the expected request and handles failures", async () => {
  let seenUrl = "";
  let seenInit: RequestInit | undefined;
  const fakeFetch: typeof fetch = async (input, init) => {
    seenUrl = String(input);
    seenInit = init;
    return new Response(JSON.stringify({ paymentId: "pay_123", paymentUrl: "https://pay.example/123" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const created = await createSpacePayPayment(config, {
    amountCents: 500,
    orderId: "deposit-1",
    redirectUrl: "https://app.example/wallet?spacepay=return&deposit=deposit-1",
    customerRefId: "user-1",
    fetchImpl: fakeFetch,
  });
  deepEqual(created, { ok: true, paymentId: "pay_123", paymentUrl: "https://pay.example/123" });
  equal(seenUrl, "https://api-testnet.spacepay.co.uk/v1/external/secretkey-auth/payments");
  equal(seenInit?.method, "POST");
  const headers = seenInit?.headers as Record<string, string>;
  equal(headers["X-SpacePay-Secret-Key"], "sk_test_123");
  equal(headers["Idempotency-Key"], "deposit-1");
  const body = JSON.parse(String(seenInit?.body));
  equal(body.amount, 500);
  equal(body.currency, "USD");
  equal(body.orderId, "deposit-1");
  deepEqual(body.customMetadata, { depositId: "deposit-1" });

  const apiError = await createSpacePayPayment(config, {
    amountCents: 500,
    orderId: "deposit-2",
    redirectUrl: "https://app.example/wallet",
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: "Amount is below minimum" }), { status: 400 }),
  });
  deepEqual(apiError, { ok: false, error: "Amount is below minimum" });

  const networkError = await createSpacePayPayment(config, {
    amountCents: 500,
    orderId: "deposit-3",
    redirectUrl: "https://app.example/wallet",
    fetchImpl: async () => {
      throw new Error("network down");
    },
  });
  equal(networkError.ok, false);
});

test("getSpacePayPayment fetches by id with the secret key header", async () => {
  let seenUrl = "";
  let seenHeaders: Record<string, string> = {};
  const fakeFetch: typeof fetch = async (input, init) => {
    seenUrl = String(input);
    seenHeaders = (init?.headers ?? {}) as Record<string, string>;
    return new Response(
      JSON.stringify({ payment: { id: "pay/1", status: "Completed", amountInCents: 500 } }),
      { status: 200 },
    );
  };
  const payment = await getSpacePayPayment(config, "pay/1", fakeFetch);
  ok(payment);
  equal(seenUrl, "https://api-testnet.spacepay.co.uk/v1/external/secretkey-auth/payments/pay%2F1");
  equal(seenHeaders["X-SpacePay-Secret-Key"], "sk_test_123");
  equal(payment.paymentId, "pay/1");
  equal(payment.status, "completed");
  equal(payment.amountCents, 500);

  const missing = await getSpacePayPayment(config, "pay_2", async () => new Response("", { status: 404 }));
  equal(missing, null);
});
