import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import {
  SPACEPAY_DEFAULT_API_URL,
  SPACEPAY_MIN_AMOUNT_PAISE,
  createSpacePayPayment,
  decideSpacePayAction,
  extractSpacePayOrderIds,
  formatPaiseAsRupees,
  getSpacePayOrder,
  normalizeIndianMobile,
  parseOrderStatusResponse,
  readSpacePayConfig,
  royalCoinsForRupees,
  rupeesToPaise,
} from "./spacepay";

const config = {
  publicKey: "pk_test_123",
  secretKey: "sk_test_456",
  apiUrl: "https://spacepay.in/api/payment/v1",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("readSpacePayConfig requires both keys and defaults to spacepay.in", () => {
  equal(readSpacePayConfig({}), null);
  equal(readSpacePayConfig({ SPACEPAY_PUBLIC_KEY: "pk" }), null);
  equal(readSpacePayConfig({ SPACEPAY_SECRET_KEY: "sk" }), null);
  deepEqual(readSpacePayConfig({ SPACEPAY_PUBLIC_KEY: " pk ", SPACEPAY_SECRET_KEY: " sk " }), {
    publicKey: "pk",
    secretKey: "sk",
    apiUrl: SPACEPAY_DEFAULT_API_URL,
  });
  equal(SPACEPAY_DEFAULT_API_URL, "https://spacepay.in/api/payment/v1");
  deepEqual(
    readSpacePayConfig({
      SPACEPAY_PUBLIC_KEY: "pk",
      SPACEPAY_SECRET_KEY: "sk",
      SPACEPAY_API_URL: "https://api.spacepay.in/v1/",
    }),
    { publicKey: "pk", secretKey: "sk", apiUrl: "https://api.spacepay.in/v1" },
  );
});

test("normalizeIndianMobile accepts common Indian formats and rejects invalid numbers", () => {
  equal(normalizeIndianMobile("9876543210"), "9876543210");
  equal(normalizeIndianMobile("+91 98765 43210"), "9876543210");
  equal(normalizeIndianMobile("09876543210"), "9876543210");
  equal(normalizeIndianMobile("919876543210"), "9876543210");
  equal(normalizeIndianMobile("1234567890"), null);
  equal(normalizeIndianMobile("987654321"), null);
  equal(normalizeIndianMobile(""), null);
  equal(normalizeIndianMobile(null), null);
});

test("amount helpers convert rupees and paise without rounding drift", () => {
  equal(rupeesToPaise(100), 10000);
  equal(rupeesToPaise("100"), 10000);
  equal(rupeesToPaise("99.99"), 9999);
  equal(rupeesToPaise("10.5"), 1050);
  equal(rupeesToPaise("-5"), null);
  equal(rupeesToPaise("abc"), null);
  equal(rupeesToPaise("1.999"), null);
  equal(formatPaiseAsRupees(10000), "100.00");
  equal(formatPaiseAsRupees(1999), "19.99");
  equal(SPACEPAY_MIN_AMOUNT_PAISE, 100);
  equal(royalCoinsForRupees(400, 2), 200);
  equal(royalCoinsForRupees(15, 2), 7);
  equal(royalCoinsForRupees(100, 0), 100);
});

test("createSpacePayPayment posts to /pay and returns the redirect URL", async () => {
  let seenUrl = "";
  let seenBody: Record<string, unknown> = {};
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    seenUrl = String(url);
    seenBody = JSON.parse(String(init?.body ?? "{}"));
    return jsonResponse({
      status: true,
      message: "Order created successfully",
      result: {
        orderId: "ORD_1768753123456",
        payment_url: "https://spacepay.in/pay/ORD_1768753123456",
      },
    });
  }) as typeof fetch;

  const result = await createSpacePayPayment(config, {
    amountPaise: 40000,
    orderId: "11111111-1111-4111-8111-111111111111",
    redirectUrl: "https://example.com/wallet?spacepay=return&deposit=1",
    customerMobile: "+91 9876543210",
    note: "Royal Coins deposit ₹400",
    fetchImpl,
  });

  equal(seenUrl, "https://spacepay.in/api/payment/v1/pay");
  deepEqual(seenBody, {
    public_key: "pk_test_123",
    secret_key: "sk_test_456",
    customer_mobile: "9876543210",
    amount: "400.00",
    order_id: "11111111-1111-4111-8111-111111111111",
    redirect_url: "https://example.com/wallet?spacepay=return&deposit=1",
    note: "Royal Coins deposit ₹400",
  });
  deepEqual(result, {
    ok: true,
    orderId: "ORD_1768753123456",
    paymentUrl: "https://spacepay.in/pay/ORD_1768753123456",
  });
});

test("createSpacePayPayment handles API errors, bad payloads and network failures", async () => {
  const apiError = await createSpacePayPayment(config, {
    amountPaise: 40000,
    orderId: "order-1",
    redirectUrl: "https://example.com/wallet",
    customerMobile: "9876543210",
    fetchImpl: (async () =>
      jsonResponse({ status: false, message: "Invalid API credentials" }, 401)) as typeof fetch,
  });
  deepEqual(apiError, { ok: false, error: "Invalid API credentials" });

  const badPayload = await createSpacePayPayment(config, {
    amountPaise: 40000,
    orderId: "order-1",
    redirectUrl: "https://example.com/wallet",
    customerMobile: "9876543210",
    fetchImpl: (async () =>
      jsonResponse({ status: true, result: { orderId: "ORD_1" } })) as typeof fetch,
  });
  equal(badPayload.ok, false);

  const network = await createSpacePayPayment(config, {
    amountPaise: 40000,
    orderId: "order-1",
    redirectUrl: "https://example.com/wallet",
    customerMobile: "9876543210",
    fetchImpl: (async () => {
      throw new Error("offline");
    }) as typeof fetch,
  });
  equal(network.ok, false);
  if (!network.ok) equal(network.error, "Could not reach SpacePay. Please try again.");

  const badMobile = await createSpacePayPayment(config, {
    amountPaise: 40000,
    orderId: "order-1",
    redirectUrl: "https://example.com/wallet",
    customerMobile: "12345",
    fetchImpl: (async () => {
      throw new Error("should not be called");
    }) as typeof fetch,
  });
  equal(badMobile.ok, false);

  const tooSmall = await createSpacePayPayment(config, {
    amountPaise: 99,
    orderId: "order-1",
    redirectUrl: "https://example.com/wallet",
    customerMobile: "9876543210",
    fetchImpl: (async () => {
      throw new Error("should not be called");
    }) as typeof fetch,
  });
  equal(tooSmall.ok, false);
});

test("getSpacePayOrder queries order-status and parses order_details", async () => {
  let seenUrl = "";
  let seenBody: Record<string, unknown> = {};
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    seenUrl = String(url);
    seenBody = JSON.parse(String(init?.body ?? "{}"));
    return jsonResponse({
      status: true,
      order_details: {
        ORDERID: "ORD_1768753123456",
        STATUS: "TXN_SUCCESS",
        BANKTXNID: "402912345678",
        AMOUNT: "400.00",
        CUSTOMER_MOBILE: "9876543210",
      },
    });
  }) as typeof fetch;

  const result = await getSpacePayOrder(config, "ORD_1768753123456", fetchImpl);
  equal(seenUrl, "https://spacepay.in/api/payment/v1/order-status");
  deepEqual(seenBody, {
    public_key: "pk_test_123",
    secret_key: "sk_test_456",
    order_id: "ORD_1768753123456",
  });
  deepEqual(result, {
    found: true,
    message: null,
    order: {
      orderId: "ORD_1768753123456",
      status: "TXN_SUCCESS",
      bankTxnId: "402912345678",
      amountPaise: 40000,
    },
  });

  const denied = await getSpacePayOrder(config, "ORD_1", (async () =>
    jsonResponse({ status: false, message: "Invalid API credentials" }, 401)) as typeof fetch);
  deepEqual(denied, { found: false, message: "Invalid API credentials", order: null });

  const offline = await getSpacePayOrder(config, "ORD_1", (async () => {
    throw new Error("offline");
  }) as typeof fetch);
  deepEqual(offline, { found: false, message: null, order: null });
});

test("parseOrderStatusResponse requires status true and an order id", () => {
  deepEqual(parseOrderStatusResponse({ status: false, message: "Transaction not found" }), {
    found: false,
    message: "Transaction not found",
    order: null,
  });
  deepEqual(parseOrderStatusResponse(null), { found: false, message: null, order: null });
  equal(
    parseOrderStatusResponse({ status: true, order_details: { ORDERID: "ORD_1" } }).found,
    false,
  );
  const pending = parseOrderStatusResponse({
    status: true,
    order_details: { ORDERID: "ORD_1", STATUS: "PENDING", AMOUNT: "100.50" },
  });
  equal(pending.found, true);
  equal(pending.order?.amountPaise, 10050);
});

test("decideSpacePayAction maps SpacePay statuses to confirm, fail or ignore", () => {
  for (const status of ["success", "SUCCESS", "TXN_SUCCESS", "completed", "PAID"]) {
    equal(decideSpacePayAction(status), "confirm", status);
  }
  for (const status of [
    "failed",
    "TXN_FAILURE",
    "failure",
    "expired",
    "cancelled",
    "CANCELLED",
    "rejected",
  ]) {
    equal(decideSpacePayAction(status), "fail", status);
  }
  for (const status of ["pending", "PENDING", "processing", "", null, undefined]) {
    equal(decideSpacePayAction(status), "ignore", String(status));
  }
});

test("extractSpacePayOrderIds reads order ids from common webhook payload shapes", () => {
  deepEqual(extractSpacePayOrderIds('{"order_id":"ORD_1"}'), ["ORD_1"]);
  deepEqual(extractSpacePayOrderIds('{"data":{"orderId":"ORD_2"}}'), ["ORD_2"]);
  deepEqual(extractSpacePayOrderIds('{"ORDERID":"ORD_3","order_details":{"ORDERID":"ORD_3"}}'), [
    "ORD_3",
  ]);
  deepEqual(extractSpacePayOrderIds('{"merchant_order_id":"uuid-1","order_id":"ORD_4"}'), [
    "ORD_4",
    "uuid-1",
  ]);
  deepEqual(extractSpacePayOrderIds("not json"), []);
  deepEqual(extractSpacePayOrderIds('{"event":"ping"}'), []);
});
