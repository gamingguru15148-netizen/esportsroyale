import type { SupabaseClient } from "@supabase/supabase-js";
import {
  paymentOrderStatusSchema,
  type PaymentOrderRecord,
  type PaymentOrderStatus,
} from "./shared";

export type CreateOrderRpcResult =
  | { ok: true; reused: boolean; order: PaymentOrderRecord }
  | { ok: false; error: string };

export type AttachProviderRpcResult =
  | { ok: true; order: PaymentOrderRecord }
  | { ok: false; error: string };

export type MarkOrderStatusRpcResult =
  | { ok: true; order: PaymentOrderRecord }
  | { ok: false; error: string };

export type CompleteOrderRpcResult =
  | {
      ok: true;
      already: boolean;
      status: "PAID";
      coins: number;
      orderId: string;
      balance?: number;
    }
  | { ok: false; error: string };

export type AuthUser = { userId: string; email: string | null };

export interface PaymentStore {
  createOrder(input: {
    orderId: string;
    userId: string;
    packId: string;
    coins: number;
    amountInr: number;
    idempotencyKey: string | null;
    expiresAt: string | null;
  }): Promise<CreateOrderRpcResult>;
  attachProvider(input: {
    orderId: string;
    providerOrderId: string;
    paymentUrl: string | null;
    upiLink: string | null;
    qrBase64: string | null;
    exactAmountInr: number | null;
    expiresAt: string | null;
  }): Promise<AttachProviderRpcResult>;
  getOrderById(orderId: string): Promise<PaymentOrderRecord | null>;
  getOrderByProviderId(providerOrderId: string): Promise<PaymentOrderRecord | null>;
  markOrderStatus(orderId: string, status: "FAILED" | "EXPIRED"): Promise<MarkOrderStatusRpcResult>;
  completeOrder(input: {
    orderId: string;
    providerOrderId: string | null;
    utr: string;
    paidAmountInr: number;
  }): Promise<CompleteOrderRpcResult>;
  hitRateLimit(
    userId: string,
    action: string,
    max: number,
    windowMinutes: number,
  ): Promise<boolean>;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function timestamp(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  return null;
}

function parseStatus(value: unknown): PaymentOrderStatus {
  const parsed = paymentOrderStatusSchema.safeParse(
    typeof value === "string" ? value.toUpperCase() : value,
  );
  return parsed.success ? parsed.data : "PENDING";
}

export function paymentOrderFromRpc(value: unknown): PaymentOrderRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const orderId = text(raw.orderId);
  const userId = text(raw.userId);
  if (!orderId || !userId) return null;
  return {
    orderId,
    userId,
    packId: text(raw.packId) ?? "",
    coins: numberOrNull(raw.coins) ?? 0,
    amountInr: numberOrNull(raw.amountInr) ?? 0,
    status: parseStatus(raw.status),
    provider: text(raw.provider) ?? "fampay",
    providerOrderId: text(raw.providerOrderId),
    paymentUrl: text(raw.paymentUrl),
    upiLink: text(raw.upiLink),
    qrBase64: text(raw.qrBase64),
    exactAmountInr: numberOrNull(raw.exactAmountInr),
    utr: text(raw.utr),
    paidAmountInr: numberOrNull(raw.paidAmountInr),
    paidAt: timestamp(raw.paidAt),
    creditedAt: timestamp(raw.creditedAt),
    expiresAt: timestamp(raw.expiresAt),
    createdAt: timestamp(raw.createdAt),
  };
}

export function paymentOrderFromRow(value: unknown): PaymentOrderRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const orderId = text(raw.order_id);
  const userId = text(raw.user_id);
  if (!orderId || !userId) return null;
  return {
    orderId,
    userId,
    packId: text(raw.pack_id) ?? "",
    coins: numberOrNull(raw.coins) ?? 0,
    amountInr: numberOrNull(raw.amount_inr) ?? 0,
    status: parseStatus(raw.status),
    provider: text(raw.provider) ?? "fampay",
    providerOrderId: text(raw.provider_order_id),
    paymentUrl: text(raw.payment_url),
    upiLink: text(raw.upi_link),
    qrBase64: text(raw.qr_base64),
    exactAmountInr: numberOrNull(raw.exact_amount_inr),
    utr: text(raw.utr),
    paidAmountInr: numberOrNull(raw.paid_amount_inr),
    paidAt: timestamp(raw.paid_at),
    creditedAt: timestamp(raw.credited_at),
    expiresAt: timestamp(raw.expires_at),
    createdAt: timestamp(raw.created_at),
  };
}

export function parseCreateOrderRpc(data: unknown): CreateOrderRpcResult {
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Unexpected database response." };
  }
  const raw = data as Record<string, unknown>;
  if (raw.ok !== true) {
    return { ok: false, error: text(raw.error) ?? "Could not create payment order." };
  }
  const order = paymentOrderFromRpc(raw.order);
  if (!order) return { ok: false, error: "Unexpected database response." };
  return { ok: true, reused: raw.reused === true, order };
}

export function parseAttachProviderRpc(data: unknown): AttachProviderRpcResult {
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Unexpected database response." };
  }
  const raw = data as Record<string, unknown>;
  if (raw.ok !== true) {
    return { ok: false, error: text(raw.error) ?? "Could not attach provider details." };
  }
  const order = paymentOrderFromRpc(raw.order);
  if (!order) return { ok: false, error: "Unexpected database response." };
  return { ok: true, order };
}

export function parseMarkOrderStatusRpc(data: unknown): MarkOrderStatusRpcResult {
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Unexpected database response." };
  }
  const raw = data as Record<string, unknown>;
  if (raw.ok !== true) {
    return { ok: false, error: text(raw.error) ?? "Could not update payment order." };
  }
  const order = paymentOrderFromRpc(raw.order);
  if (!order) return { ok: false, error: "Unexpected database response." };
  return { ok: true, order };
}

export function parseCompleteOrderRpc(data: unknown): CompleteOrderRpcResult {
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Unexpected database response." };
  }
  const raw = data as Record<string, unknown>;
  if (raw.ok !== true) {
    return { ok: false, error: text(raw.error) ?? "Could not credit payment order." };
  }
  return {
    ok: true,
    already: raw.already === true,
    status: "PAID",
    coins: numberOrNull(raw.coins) ?? 0,
    orderId: text(raw.orderId) ?? "",
    balance: numberOrNull(raw.balance) ?? undefined,
  };
}

let cachedAdmin: SupabaseClient | null = null;

async function loadAdmin(): Promise<SupabaseClient> {
  if (cachedAdmin) return cachedAdmin;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  cachedAdmin = supabaseAdmin as unknown as SupabaseClient;
  return cachedAdmin;
}

export async function createSupabasePaymentStore(): Promise<PaymentStore> {
  const admin = await loadAdmin();
  return {
    async createOrder(input) {
      const { data, error } = await admin.rpc("create_payment_order", {
        _order_id: input.orderId,
        _user_id: input.userId,
        _pack_id: input.packId,
        _coins: input.coins,
        _amount_inr: input.amountInr,
        _idempotency_key: input.idempotencyKey,
        _expires_at: input.expiresAt,
      });
      if (error) throw new Error(`create_payment_order failed: ${error.message}`);
      return parseCreateOrderRpc(data);
    },

    async attachProvider(input) {
      const { data, error } = await admin.rpc("attach_payment_order_provider", {
        _order_id: input.orderId,
        _provider_order_id: input.providerOrderId,
        _payment_url: input.paymentUrl,
        _upi_link: input.upiLink,
        _qr_base64: input.qrBase64,
        _exact_amount_inr: input.exactAmountInr,
        _expires_at: input.expiresAt,
      });
      if (error) throw new Error(`attach_payment_order_provider failed: ${error.message}`);
      return parseAttachProviderRpc(data);
    },

    async getOrderById(orderId) {
      const { data, error } = await admin
        .from("payment_orders")
        .select("*")
        .eq("order_id", orderId)
        .maybeSingle();
      if (error) throw new Error(`payment_orders lookup failed: ${error.message}`);
      return paymentOrderFromRow(data);
    },

    async getOrderByProviderId(providerOrderId) {
      const { data, error } = await admin
        .from("payment_orders")
        .select("*")
        .eq("provider_order_id", providerOrderId)
        .maybeSingle();
      if (error) throw new Error(`payment_orders provider lookup failed: ${error.message}`);
      return paymentOrderFromRow(data);
    },

    async markOrderStatus(orderId, status) {
      const { data, error } = await admin.rpc("mark_payment_order_status", {
        _order_id: orderId,
        _status: status,
      });
      if (error) throw new Error(`mark_payment_order_status failed: ${error.message}`);
      return parseMarkOrderStatusRpc(data);
    },

    async completeOrder(input) {
      const { data, error } = await admin.rpc("complete_payment_order", {
        _order_id: input.orderId,
        _provider_order_id: input.providerOrderId,
        _utr: input.utr,
        _paid_amount_inr: input.paidAmountInr,
      });
      if (error) throw new Error(`complete_payment_order failed: ${error.message}`);
      return parseCompleteOrderRpc(data);
    },

    async hitRateLimit(userId, action, max, windowMinutes) {
      const { data, error } = await admin.rpc("hit_rate_limit", {
        _user_id: userId,
        _action: action,
        _max: max,
        _window_minutes: windowMinutes,
      });
      if (error) throw new Error(`hit_rate_limit failed: ${error.message}`);
      return data === true;
    },
  };
}

export async function authenticateSupabaseRequest(request: Request): Promise<AuthUser | null> {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const admin = await loadAdmin();
  const { data, error } = await admin.auth.getUser(match[1]);
  if (error || !data?.user) return null;
  return { userId: data.user.id, email: data.user.email ?? null };
}
