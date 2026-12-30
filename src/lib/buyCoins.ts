import { supabase } from "@/integrations/supabase/client";
import type {
  ApiErrorBody,
  CoinPackId,
  PaymentLaunchPayload,
  PaymentOrderStatus,
  PaymentStatusPayload,
} from "@/lib/payments/shared";

export const DEFAULT_POLL_INTERVAL_MS = 3000;
export const DEFAULT_PAYMENT_TIMEOUT_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

export class BuyCoinsRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "BuyCoinsRequestError";
    this.status = status;
    this.code = code;
  }
}

function requestSignal(signal?: AbortSignal): AbortSignal | undefined {
  if (typeof AbortSignal.timeout !== "function") return signal;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([signal, timeout]);
  return signal;
}

function errorFromBody(body: unknown, fallback: string): { message: string; code: string } {
  if (body && typeof body === "object" && "error" in body) {
    const error = (body as ApiErrorBody).error;
    if (error && typeof error.message === "string") {
      return {
        message: error.message,
        code: typeof error.code === "string" ? error.code : "ERROR",
      };
    }
  }
  return { message: fallback, code: "ERROR" };
}

async function getAuthToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new BuyCoinsRequestError("Your session expired. Sign in again.", 401, "UNAUTHORIZED");
  }
  const token = data.session?.access_token;
  if (!token) {
    throw new BuyCoinsRequestError("Sign in to buy coins.", 401, "UNAUTHORIZED");
  }
  return token;
}

export async function createCoinPackOrder(
  packId: CoinPackId,
  options: { signal?: AbortSignal; idempotencyKey?: string } = {},
): Promise<PaymentLaunchPayload> {
  const token = await getAuthToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  let response: Response;
  try {
    response = await fetch("/api/payments/create-order", {
      method: "POST",
      headers,
      body: JSON.stringify({ packId }),
      signal: requestSignal(options.signal),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new BuyCoinsRequestError(
      "Could not reach the payment server. Check your connection and try again.",
      0,
      "NETWORK_ERROR",
    );
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const info = errorFromBody(body, "Could not start the payment. Please try again.");
    throw new BuyCoinsRequestError(info.message, response.status, info.code);
  }

  const launch = body as PaymentLaunchPayload | null;
  if (!launch || typeof launch.orderId !== "string" || !launch.orderId) {
    throw new BuyCoinsRequestError(
      "The payment server returned an unexpected response.",
      response.status,
      "BAD_RESPONSE",
    );
  }
  return launch;
}

export async function fetchCoinOrderStatus(
  orderId: string,
  options: { signal?: AbortSignal } = {},
): Promise<PaymentStatusPayload> {
  const token = await getAuthToken();
  let response: Response;
  try {
    response = await fetch(`/api/payments/status?orderId=${encodeURIComponent(orderId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: requestSignal(options.signal),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new BuyCoinsRequestError("Could not reach the payment server.", 0, "NETWORK_ERROR");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const info = errorFromBody(body, "Could not check the payment status.");
    throw new BuyCoinsRequestError(info.message, response.status, info.code);
  }
  return body as PaymentStatusPayload;
}

export function openPaymentLaunch(launch: PaymentLaunchPayload): void {
  if (typeof window === "undefined") return;
  const target = launch.paymentUrl || launch.upiLink;
  if (!target) return;
  window.open(target, "_blank", "noopener,noreferrer");
}

export type PollCoinOrderOptions = {
  signal?: AbortSignal;
  onStatus?: (status: PaymentStatusPayload) => void;
  pollIntervalMs?: number;
  timeoutMs?: number;
};

export type BuyCoinsOptions = PollCoinOrderOptions & {
  packId: CoinPackId;
  idempotencyKey?: string;
  openCheckout?: boolean | ((launch: PaymentLaunchPayload) => void);
  onLaunch?: (launch: PaymentLaunchPayload) => void;
};

export type BuyCoinsResult =
  | { ok: true; orderId: string; status: "PAID"; coins: number }
  | {
      ok: false;
      orderId: string | null;
      status: PaymentOrderStatus | "ERROR";
      error: string;
    };

function wait(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function pollCoinOrder(
  orderId: string,
  options: PollCoinOrderOptions = {},
): Promise<BuyCoinsResult> {
  const { signal } = options;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS;

  let lastStatus: PaymentStatusPayload | null = null;
  const deadline = Date.now() + timeoutMs;

  while (true) {
    if (signal?.aborted) {
      return {
        ok: false,
        orderId,
        status: lastStatus?.status ?? "PENDING",
        error: "Payment check stopped.",
      };
    }
    if (Date.now() >= deadline) break;

    const waited = await wait(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())), signal);
    if (!waited) continue;

    try {
      const status = await fetchCoinOrderStatus(orderId, { signal });
      lastStatus = status;
      options.onStatus?.(status);

      if (status.status === "PAID") {
        return { ok: true, orderId, status: "PAID", coins: status.coins };
      }
      if (status.status === "FAILED" || status.status === "EXPIRED") {
        return {
          ok: false,
          orderId,
          status: status.status,
          error:
            status.status === "EXPIRED"
              ? "This payment expired before it was completed. No coins were added."
              : "The payment failed. No coins were added.",
        };
      }
    } catch (error) {
      if (signal?.aborted) {
        return {
          ok: false,
          orderId,
          status: lastStatus?.status ?? "PENDING",
          error: "Payment check stopped.",
        };
      }
      if (error instanceof BuyCoinsRequestError) {
        if (
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 408 &&
          error.status !== 429
        ) {
          return {
            ok: false,
            orderId,
            status: "ERROR",
            error: error.message,
          };
        }
      }
    }
  }

  return {
    ok: false,
    orderId,
    status: lastStatus?.status ?? "PENDING",
    error:
      "Payment confirmation is taking longer than expected. If you paid, your coins will appear automatically once it is confirmed.",
  };
}

export async function buyCoins(options: BuyCoinsOptions): Promise<BuyCoinsResult> {
  const { packId, signal } = options;

  let launch: PaymentLaunchPayload;
  try {
    launch = await createCoinPackOrder(packId, {
      signal,
      idempotencyKey: options.idempotencyKey,
    });
  } catch (error) {
    return {
      ok: false,
      orderId: null,
      status: "ERROR",
      error: error instanceof Error ? error.message : "Could not start the payment.",
    };
  }

  options.onLaunch?.(launch);

  if (options.openCheckout === undefined || options.openCheckout === true) {
    openPaymentLaunch(launch);
  } else if (typeof options.openCheckout === "function") {
    options.openCheckout(launch);
  }

  return pollCoinOrder(launch.orderId, options);
}
