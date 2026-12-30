import { createHmac, timingSafeEqual } from "node:crypto";
import { PAYMENT_PROVIDER_TIMEOUT_MS, paymentApiUrl, type PaymentsConfig } from "./config.server";
import {
  normalizeProviderStatus,
  providerCreateOrderResponseSchema,
  providerOrderStatusResponseSchema,
  type PaymentOrderStatus,
  type ProviderCreateOrderResponse,
  type ProviderOrderStatusResponse,
} from "./shared";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type ProviderErrorCode = "UNREACHABLE" | "TIMEOUT" | "REJECTED" | "BAD_RESPONSE";

export class PaymentProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly httpStatus?: number;

  constructor(message: string, code: ProviderErrorCode, httpStatus?: number) {
    super(message);
    this.name = "PaymentProviderError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export type FamPayCreatedOrder = {
  providerOrderId: string;
  paymentUrl: string | null;
  upiLink: string | null;
  qrBase64: string | null;
  exactAmountInr: number | null;
  expiresAt: string | null;
};

export type FamPayOrderStatus = {
  providerOrderId: string;
  status: PaymentOrderStatus;
  paidAmountInr: number | null;
  utr: string | null;
  paidAt: string | null;
};

export function buildUpiIntent(
  config: PaymentsConfig,
  input: { orderId: string; amountInr: number; note: string },
): string | null {
  if (!config.merchantUpiId) return null;
  const params = [
    ["pa", config.merchantUpiId],
    ["pn", "Esports Royale"],
    ["am", input.amountInr.toFixed(2)],
    ["cu", "INR"],
    ["tr", input.orderId],
    ["tn", input.note],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return `upi://pay?${params}`;
}

async function requestProvider(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(PAYMENT_PROVIDER_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const timedOut = name === "TimeoutError" || name === "AbortError";
    throw new PaymentProviderError(
      timedOut ? "Payment provider timed out." : "Payment provider is unreachable.",
      timedOut ? "TIMEOUT" : "UNREACHABLE",
    );
  }
}

async function readJsonObject(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function resolveExpiresAt(data: ProviderCreateOrderResponse, nowMs: number): string | null {
  if (data.expires_at !== null && data.expires_at !== undefined) {
    if (typeof data.expires_at === "string") {
      const parsed = new Date(data.expires_at);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    } else if (Number.isFinite(data.expires_at) && data.expires_at > 0) {
      const ms = data.expires_at > 1e12 ? data.expires_at : data.expires_at * 1000;
      return new Date(ms).toISOString();
    }
  }
  if (typeof data.expires_in_sec === "number" && data.expires_in_sec > 0) {
    return new Date(nowMs + data.expires_in_sec * 1000).toISOString();
  }
  return null;
}

function normalizeTimestamp(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizeProviderOrderStatus(data: ProviderOrderStatusResponse): FamPayOrderStatus {
  const paidAmount =
    typeof data.payable_amount === "number"
      ? data.payable_amount
      : typeof data.exact_amount === "number"
        ? data.exact_amount
        : typeof data.amount === "number"
          ? data.amount
          : null;
  return {
    providerOrderId: data.order_id,
    status: normalizeProviderStatus(data.status),
    paidAmountInr: paidAmount,
    utr: data.utr?.trim() || null,
    paidAt: normalizeTimestamp(data.paid_at),
  };
}

export async function createFamPayOrder(
  config: PaymentsConfig,
  input: {
    orderId: string;
    amountInr: number;
    customerEmail?: string | null;
    note: string;
  },
  fetchImpl: FetchLike = fetch,
): Promise<FamPayCreatedOrder> {
  if (!config.apiBaseUrl || !config.apiKey) {
    throw new PaymentProviderError("Payment provider is not configured.", "UNREACHABLE");
  }

  const body: Record<string, unknown> = {
    amount: input.amountInr,
    payment_provider: "fampay",
    client_order_id: input.orderId,
    description: input.note,
    expiry_minutes: 15,
  };
  if (input.customerEmail) body.customer_email = input.customerEmail;

  const response = await requestProvider(fetchImpl, paymentApiUrl(config.apiBaseUrl, "create"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Api-Key": config.apiKey,
    },
    body: JSON.stringify(body),
  });

  const data = await readJsonObject(response);
  if (!response.ok || data?.ok !== true) {
    const message =
      typeof data?.error === "string" && data.error
        ? data.error
        : "Payment provider rejected the order.";
    throw new PaymentProviderError(message, "REJECTED", response.status);
  }

  const parsed = providerCreateOrderResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new PaymentProviderError(
      "Payment provider returned an unexpected response.",
      "BAD_RESPONSE",
      response.status,
    );
  }

  const order = parsed.data;
  const paymentUrl = (order.payment_url || order.hosted_checkout_url || "").trim() || null;
  const upiLink =
    (order.upi_link || "").trim() || (paymentUrl ? null : buildUpiIntent(config, input));
  const qrBase64 = (order.qr_data || order.qr_base64 || "").trim() || null;
  const exactAmountInr =
    typeof order.payable_amount === "number"
      ? order.payable_amount
      : typeof order.exact_amount === "number"
        ? order.exact_amount
        : typeof order.amount === "number"
          ? order.amount
          : null;

  return {
    providerOrderId: order.order_id,
    paymentUrl,
    upiLink,
    qrBase64,
    exactAmountInr,
    expiresAt: resolveExpiresAt(order, Date.now()),
  };
}

export async function getFamPayOrderStatus(
  config: PaymentsConfig,
  providerOrderId: string,
  fetchImpl: FetchLike = fetch,
): Promise<FamPayOrderStatus> {
  if (!config.apiBaseUrl || !config.apiKey) {
    throw new PaymentProviderError("Payment provider is not configured.", "UNREACHABLE");
  }

  const url = new URL(paymentApiUrl(config.apiBaseUrl, "check"));
  url.searchParams.set("order_id", providerOrderId);

  const response = await requestProvider(fetchImpl, url.toString(), {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-Api-Key": config.apiKey,
    },
  });

  const data = await readJsonObject(response);
  if (!response.ok || data?.ok !== true) {
    const message =
      typeof data?.error === "string" && data.error
        ? data.error
        : "Payment provider status check failed.";
    throw new PaymentProviderError(message, "REJECTED", response.status);
  }

  const parsed = providerOrderStatusResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new PaymentProviderError(
      "Payment provider returned an unexpected status response.",
      "BAD_RESPONSE",
      response.status,
    );
  }

  return normalizeProviderOrderStatus(parsed.data);
}

export function verifyFamPayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string,
): boolean {
  if (!secret || !signatureHeader) return false;
  const trimmed = signatureHeader.trim();
  const providedHex = trimmed.toLowerCase().startsWith("sha256=")
    ? trimmed.slice(7).trim()
    : trimmed;
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) return false;

  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const provided = Buffer.from(providedHex, "hex");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}
