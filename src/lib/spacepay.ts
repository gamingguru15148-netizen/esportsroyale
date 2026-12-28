export const SPACEPAY_MIN_AMOUNT_PAISE = 100;
export const SPACEPAY_DEFAULT_API_URL = "https://spacepay.in/api/payment/v1";
export const SPACEPAY_TIMEOUT_MS = 15_000;

export type SpacePayEnv = Record<string, string | undefined>;

export type SpacePayConfig = {
  publicKey: string;
  secretKey: string;
  apiUrl: string;
};

export type SpacePayOrder = {
  orderId: string;
  status: string;
  bankTxnId: string | null;
  amountPaise: number | null;
};

export type SpacePayOrderResult = {
  found: boolean;
  message: string | null;
  order: SpacePayOrder | null;
};

export function readSpacePayConfig(env?: SpacePayEnv): SpacePayConfig | null {
  const source: SpacePayEnv =
    env ?? (typeof process !== "undefined" && process.env ? process.env : {});
  const publicKey = source.SPACEPAY_PUBLIC_KEY?.trim();
  const secretKey = source.SPACEPAY_SECRET_KEY?.trim();
  if (!publicKey || !secretKey) return null;
  const apiUrl = (source.SPACEPAY_API_URL?.trim() || SPACEPAY_DEFAULT_API_URL).replace(/\/+$/, "");
  return { publicKey, secretKey, apiUrl };
}

export function normalizeIndianMobile(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  const local =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

export function rupeesToPaise(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100);
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function formatPaiseAsRupees(paise: number): string {
  return (Math.max(0, Math.round(paise)) / 100).toFixed(2);
}

export function royalCoinsForRupees(rupees: number, rupeesPerCoin: number): number {
  const rate = Number.isFinite(rupeesPerCoin) && rupeesPerCoin > 0 ? rupeesPerCoin : 1;
  return Math.max(0, Math.floor(rupees / rate));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function pickString(
  source: Record<string, unknown> | null | undefined,
  keys: string[],
): string | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

export function parseCreateOrderResponse(body: unknown): {
  orderId: string;
  paymentUrl: string;
} | null {
  const root = asRecord(body);
  if (!root || root.status !== true) return null;
  const result = asRecord(root.result) ?? root;
  const orderId = pickString(result, ["orderId", "order_id", "ORDERID"]);
  const paymentUrl = pickString(result, ["payment_url", "paymentUrl", "url"]);
  if (!orderId || !paymentUrl) return null;
  return { orderId, paymentUrl };
}

export function parseOrderStatusResponse(body: unknown): SpacePayOrderResult {
  const root = asRecord(body);
  if (!root) return { found: false, message: null, order: null };
  const message = pickString(root, ["message", "MSG", "error"]);
  if (root.status !== true) return { found: false, message, order: null };
  const details =
    asRecord(root.order_details) ??
    asRecord(root.orderDetails) ??
    asRecord(root.result) ??
    root;
  const orderId = pickString(details, ["ORDERID", "orderId", "order_id"]);
  const status = pickString(details, ["STATUS", "status"]);
  if (!orderId || !status) return { found: false, message, order: null };
  return {
    found: true,
    message,
    order: {
      orderId,
      status,
      bankTxnId: pickString(details, [
        "BANKTXNID",
        "BANKTXNID ",
        "bankTxnId",
        "bank_txn_id",
        "txn_id",
      ]),
      amountPaise: rupeesToPaise(pickString(details, ["AMOUNT", "amount"])),
    },
  };
}

const SUCCESS_STATUSES = new Set([
  "success",
  "successful",
  "completed",
  "complete",
  "paid",
  "captured",
  "txn_success",
]);
const FAILED_STATUSES = new Set([
  "failed",
  "failure",
  "expired",
  "cancelled",
  "canceled",
  "rejected",
  "txn_failure",
]);

export type SpacePayAction = "confirm" | "fail" | "ignore";

export function decideSpacePayAction(status: string | null | undefined): SpacePayAction {
  const normalized = (status ?? "").trim().toLowerCase();
  if (SUCCESS_STATUSES.has(normalized)) return "confirm";
  if (FAILED_STATUSES.has(normalized)) return "fail";
  return "ignore";
}

export function extractSpacePayOrderIds(rawBody: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return [];
  }
  const ids = new Set<string>();
  const visit = (value: unknown, depth: number) => {
    if (depth > 4) return;
    const record = asRecord(value);
    if (!record) return;
    for (const key of [
      "order_id",
      "orderId",
      "ORDERID",
      "merchant_order_id",
      "merchantOrderId",
    ]) {
      const candidate = pickString(record, [key]);
      if (candidate) ids.add(candidate);
    }
    for (const nested of ["data", "order_details", "orderDetails", "result", "order", "payload"]) {
      visit(record[nested], depth + 1);
    }
  };
  visit(parsed, 0);
  return Array.from(ids);
}

export async function createSpacePayPayment(
  config: SpacePayConfig,
  input: {
    amountPaise: number;
    orderId: string;
    redirectUrl: string;
    customerMobile: string;
    note?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<{ ok: true; orderId: string; paymentUrl: string } | { ok: false; error: string }> {
  const mobile = normalizeIndianMobile(input.customerMobile);
  if (!mobile) return { ok: false, error: "Enter a valid 10-digit Indian mobile number." };
  if (!Number.isInteger(input.amountPaise) || input.amountPaise < SPACEPAY_MIN_AMOUNT_PAISE) {
    return { ok: false, error: "Amount is too small for a UPI payment." };
  }
  const doFetch = input.fetchImpl ?? fetch;
  try {
    const response = await doFetch(`${config.apiUrl}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        public_key: config.publicKey,
        secret_key: config.secretKey,
        customer_mobile: mobile,
        amount: formatPaiseAsRupees(input.amountPaise),
        order_id: input.orderId,
        redirect_url: input.redirectUrl,
        note: input.note ?? "Royal Coins deposit",
      }),
      signal: AbortSignal.timeout(input.timeoutMs ?? SPACEPAY_TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        pickString(asRecord(body), ["message", "error", "detail"]) ??
        `SpacePay returned ${response.status}.`;
      return { ok: false, error: message };
    }
    const parsed = parseCreateOrderResponse(body);
    if (!parsed) {
      const message = pickString(asRecord(body), ["message", "error", "detail"]);
      return { ok: false, error: message ?? "SpacePay returned an unexpected response." };
    }
    return { ok: true, orderId: parsed.orderId, paymentUrl: parsed.paymentUrl };
  } catch (error) {
    console.error("[SpacePay] create payment failed", error);
    return { ok: false, error: "Could not reach SpacePay. Please try again." };
  }
}

export async function getSpacePayOrder(
  config: SpacePayConfig,
  orderId: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = SPACEPAY_TIMEOUT_MS,
): Promise<SpacePayOrderResult> {
  try {
    const response = await fetchImpl(`${config.apiUrl}/order-status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        public_key: config.publicKey,
        secret_key: config.secretKey,
        order_id: orderId,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        found: false,
        message: pickString(asRecord(body), ["message", "error", "detail"]),
        order: null,
      };
    }
    return parseOrderStatusResponse(body);
  } catch (error) {
    console.error("[SpacePay] order status failed", error);
    return { found: false, message: null, order: null };
  }
}
