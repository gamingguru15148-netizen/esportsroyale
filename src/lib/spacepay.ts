export const SPACEPAY_MIN_AMOUNT_CENTS = 400;
export const SPACEPAY_DEFAULT_API_URL = "https://api.spacepay.co.uk";
export const SPACEPAY_TESTNET_API_URL = "https://api-testnet.spacepay.co.uk";
export const DEFAULT_INR_PER_USD = 85;

export type SpacePayEnv = Record<string, string | undefined>;

export type SpacePayConfig = {
  secretKey: string;
  webhookSecret: string;
  apiUrl: string;
};

export type SpacePayPayment = {
  paymentId: string;
  status: string;
  orderId: string | null;
  amountCents: number | null;
  paymentUrl: string | null;
};

export function readSpacePayConfig(env?: SpacePayEnv): SpacePayConfig | null {
  const source: SpacePayEnv =
    env ?? (typeof process !== "undefined" && process.env ? process.env : {});
  const secretKey = source.SPACEPAY_SECRET_KEY?.trim();
  const webhookSecret = source.SPACEPAY_WEBHOOK_SECRET?.trim();
  if (!secretKey || !webhookSecret) return null;
  const apiUrl = (source.SPACEPAY_API_URL?.trim() || SPACEPAY_DEFAULT_API_URL).replace(/\/+$/, "");
  return { secretKey, webhookSecret, apiUrl };
}

export function parseInrPerUsd(value: unknown): number {
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_INR_PER_USD;
}

export function usdCentsForRoyalCoins(amount: number, inrPerUsd: number): number {
  const rate = Number.isFinite(inrPerUsd) && inrPerUsd > 0 ? inrPerUsd : DEFAULT_INR_PER_USD;
  return Math.max(0, Math.ceil((amount / rate) * 100));
}

export function minimumRoyalCoinsForSpacePay(inrPerUsd: number): number {
  const rate = Number.isFinite(inrPerUsd) && inrPerUsd > 0 ? inrPerUsd : DEFAULT_INR_PER_USD;
  return Math.ceil((SPACEPAY_MIN_AMOUNT_CENTS / 100) * rate);
}

export function buildSpacePayPaymentUrl(apiUrl: string, paymentId: string): string {
  return `${apiUrl.replace(/\/+$/, "")}/v1/external/secretkey-auth/payments/${encodeURIComponent(paymentId)}`;
}

function pickString(source: Record<string, unknown> | null | undefined, keys: string[]): string | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function pickNumber(source: Record<string, unknown> | null | undefined, keys: string[]): number | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Math.round(Number(value));
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseCreatePaymentResponse(body: unknown): {
  paymentId: string;
  paymentUrl: string | null;
} | null {
  const root = asRecord(body);
  if (!root) return null;
  const nested = asRecord(root.payment) ?? asRecord(root.data) ?? root;
  const paymentId = pickString(nested, ["paymentId", "payment_id", "id"]) ?? pickString(root, ["paymentId", "payment_id", "id"]);
  if (!paymentId) return null;
  const paymentUrl =
    pickString(nested, ["paymentUrl", "payment_url", "checkoutUrl", "checkout_url", "url"]) ??
    pickString(root, ["paymentUrl", "payment_url", "checkoutUrl", "checkout_url", "url"]);
  return { paymentId, paymentUrl };
}

export function parsePaymentDetails(body: unknown): SpacePayPayment | null {
  const root = asRecord(body);
  if (!root) return null;
  const payment = asRecord(root.payment) ?? asRecord(root.data) ?? root;
  const paymentId = pickString(payment, ["paymentId", "payment_id", "id"]) ?? pickString(root, ["paymentId", "payment_id", "id"]);
  const status = (pickString(payment, ["status"]) ?? pickString(root, ["status"]) ?? "").toLowerCase();
  if (!paymentId || !status) return null;
  return {
    paymentId,
    status,
    orderId: pickString(payment, ["orderId", "order_id", "merchantOrderId"]) ?? pickString(root, ["orderId", "order_id"]),
    amountCents:
      pickNumber(payment, ["amountInCents", "amount_in_cents", "amountCents", "amount_cents", "amount"]) ??
      pickNumber(root, ["amountInCents", "amount_in_cents", "amountCents", "amount_cents", "amount"]),
    paymentUrl:
      pickString(payment, ["paymentUrl", "payment_url", "checkoutUrl", "checkout_url"]) ??
      pickString(root, ["paymentUrl", "payment_url", "checkoutUrl", "checkout_url"]),
  };
}

export type SpacePayWebhookEvent = {
  event: string | null;
  payment: SpacePayPayment | null;
};

export function parseSpacePayWebhook(rawBody: string): SpacePayWebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const root = asRecord(parsed);
  if (!root) return null;
  const event = pickString(root, ["event", "type"]);
  const data = asRecord(root.data) ?? root;
  const paymentId = pickString(data, ["paymentId", "payment_id", "id"]);
  const status = (pickString(data, ["status"]) ?? "").toLowerCase();
  if (!paymentId) return null;
  return {
    event,
    payment: {
      paymentId,
      status,
      orderId: pickString(data, ["orderId", "order_id", "merchantOrderId"]),
      amountCents: pickNumber(data, ["amountInCents", "amount_in_cents", "amountCents", "amount_cents", "amount"]),
      paymentUrl: pickString(data, ["paymentUrl", "payment_url", "checkoutUrl", "checkout_url"]),
    },
  };
}

export type SpacePayAction = "confirm" | "fail" | "ignore";

const FAILED_STATUSES = new Set(["failed", "expired", "cancelled", "canceled"]);

export function decideSpacePayAction(event: SpacePayWebhookEvent | null): SpacePayAction {
  if (!event?.payment?.paymentId) return "ignore";
  const status = event.payment.status.toLowerCase();
  if (status === "completed") return "confirm";
  if (FAILED_STATUSES.has(status)) return "fail";
  return "ignore";
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (!left || !right || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export async function verifySpacePaySignature({
  secret,
  timestamp,
  rawBody,
  signature,
}: {
  secret: string;
  timestamp: string | null;
  rawBody: string;
  signature: string | null;
}): Promise<boolean> {
  if (!secret || !timestamp || !signature) return false;
  const expected = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
  return timingSafeEqualHex(expected, signature);
}

export async function createSpacePayPayment(
  config: SpacePayConfig,
  input: {
    amountCents: number;
    orderId: string;
    redirectUrl: string;
    customerRefId?: string;
    description?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<{ ok: true; paymentId: string; paymentUrl: string | null } | { ok: false; error: string }> {
  const doFetch = input.fetchImpl ?? fetch;
  try {
    const response = await doFetch(`${config.apiUrl}/v1/external/secretkey-auth/payments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-SpacePay-Secret-Key": config.secretKey,
        "Idempotency-Key": input.orderId,
      },
      body: JSON.stringify({
        type: "payment",
        amount: input.amountCents,
        currency: "USD",
        orderId: input.orderId,
        redirectUrl: input.redirectUrl,
        ...(input.customerRefId ? { customerRefId: input.customerRefId } : {}),
        ...(input.description ? { description: input.description } : {}),
        customMetadata: { depositId: input.orderId },
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        pickString(asRecord(body), ["message", "error", "detail"]) ??
        `SpacePay returned ${response.status}.`;
      return { ok: false, error: message };
    }
    const parsed = parseCreatePaymentResponse(body);
    if (!parsed) return { ok: false, error: "SpacePay returned an unexpected response." };
    return { ok: true, ...parsed };
  } catch (error) {
    console.error("[SpacePay] create payment failed", error);
    return { ok: false, error: "Could not reach SpacePay. Please try again." };
  }
}

export async function getSpacePayPayment(
  config: SpacePayConfig,
  paymentId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SpacePayPayment | null> {
  try {
    const response = await fetchImpl(buildSpacePayPaymentUrl(config.apiUrl, paymentId), {
      method: "GET",
      headers: { "X-SpacePay-Secret-Key": config.secretKey },
    });
    if (!response.ok) return null;
    const body = await response.json().catch(() => null);
    const parsed = parsePaymentDetails(body);
    if (!parsed) return null;
    return { ...parsed, paymentId: parsed.paymentId || paymentId };
  } catch (error) {
    console.error("[SpacePay] fetch payment failed", error);
    return null;
  }
}
