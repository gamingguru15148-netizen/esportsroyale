export const DEFAULT_PAYMENT_API_BASE_URL = "http://localhost:8000/api/v1";
export const DEFAULT_MERCHANT_UPI_ID = "9958025731@yesfam";
export const PAYMENT_PROVIDER_TIMEOUT_MS = 10_000;

export type PaymentsConfig = {
  apiBaseUrl: string | null;
  apiKey: string;
  webhookSecret: string;
  merchantUpiId: string | null;
};

const UPI_PATTERN = /^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/;

export function normalizePaymentApiBaseUrl(raw: string | undefined): string | null {
  const value = (raw ?? "").trim() || DEFAULT_PAYMENT_API_BASE_URL;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    url.hash = "";
    url.search = "";
    if (url.pathname === "/" || url.pathname === "") url.pathname = "/api/v1";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function readPaymentsConfig(
  env: Record<string, string | undefined> = process.env,
): PaymentsConfig {
  const rawUpi = (env.MERCHANT_UPI_ID ?? "").trim() || DEFAULT_MERCHANT_UPI_ID;
  return {
    apiBaseUrl: normalizePaymentApiBaseUrl(env.PAYMENT_API_BASE_URL),
    apiKey: (env.PAYMENT_API_SECRET_KEY ?? "").trim(),
    webhookSecret: (env.PAYMENT_WEBHOOK_SECRET ?? "").trim(),
    merchantUpiId: UPI_PATTERN.test(rawUpi) ? rawUpi : null,
  };
}

export function paymentApiUrl(apiBaseUrl: string, path: string): string {
  return `${apiBaseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export function missingApiConfigMessage(config: PaymentsConfig): string | null {
  if (!config.apiBaseUrl)
    return "PAYMENT_API_BASE_URL is invalid. Set it to your self-hosted FamPay API base URL.";
  if (!config.apiKey) return "PAYMENT_API_SECRET_KEY is not configured.";
  return null;
}

export function missingWebhookConfigMessage(config: PaymentsConfig): string | null {
  if (!config.webhookSecret) return "PAYMENT_WEBHOOK_SECRET is not configured.";
  return null;
}
