import { z } from "zod";

export const COIN_PACKS = {
  pack_100: {
    id: "pack_100",
    name: "Starter Pack",
    note: "100 Royal Coins",
    coins: 100,
    amountInr: 99,
  },
  pack_550: {
    id: "pack_550",
    name: "Value Pack",
    note: "550 Royal Coins",
    coins: 550,
    amountInr: 499,
  },
} as const;

export type CoinPack = (typeof COIN_PACKS)[keyof typeof COIN_PACKS];
export type CoinPackId = keyof typeof COIN_PACKS;

export const COIN_PACK_IDS = Object.keys(COIN_PACKS) as [CoinPackId, ...CoinPackId[]];
export const COIN_PACK_LIST: readonly CoinPack[] = COIN_PACK_IDS.map((id) => COIN_PACKS[id]);

export const PAYMENT_ORDER_STATUSES = ["PENDING", "PAID", "FAILED", "EXPIRED"] as const;
export type PaymentOrderStatus = (typeof PAYMENT_ORDER_STATUSES)[number];

export const FAMPAY_PAID_WEBHOOK_EVENT = "order.paid";

export const coinPackIdSchema = z.enum(COIN_PACK_IDS);
export const paymentOrderStatusSchema = z.enum(PAYMENT_ORDER_STATUSES);

export const createOrderRequestSchema = z.object({ packId: coinPackIdSchema }).strict();

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9._:-]+$/);

export const orderIdSchema = z
  .string()
  .trim()
  .min(8)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/);

export const paymentStatusQuerySchema = z.object({ orderId: orderIdSchema });

const numberLike = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .regex(/^-?\d+(?:\.\d+)?$/),
  ])
  .transform((value) => Number(value))
  .pipe(z.number().finite());

export const providerCreateOrderResponseSchema = z
  .object({
    ok: z.literal(true),
    order_id: z.string().min(1),
    payment_url: z.string().nullish(),
    hosted_checkout_url: z.string().nullish(),
    upi_link: z.string().nullish(),
    qr_data: z.string().nullish(),
    qr_base64: z.string().nullish(),
    status: z.string().nullish(),
    amount: numberLike.nullish(),
    payable_amount: numberLike.nullish(),
    exact_amount: numberLike.nullish(),
    expires_at: z.union([z.string(), z.number()]).nullish(),
    expires_in_sec: numberLike.nullish(),
    client_ref: z.string().nullish(),
  })
  .passthrough();

export type ProviderCreateOrderResponse = z.infer<typeof providerCreateOrderResponseSchema>;

export const providerOrderStatusResponseSchema = z
  .object({
    ok: z.literal(true),
    order_id: z.string().min(1),
    status: z.string().min(1),
    amount: numberLike.nullish(),
    payable_amount: numberLike.nullish(),
    exact_amount: numberLike.nullish(),
    utr: z.string().nullish(),
    paid_at: z.union([z.string(), z.number()]).nullish(),
    client_ref: z.string().nullish(),
  })
  .passthrough();

export type ProviderOrderStatusResponse = z.infer<typeof providerOrderStatusResponseSchema>;

export const fampayWebhookPayloadSchema = z
  .object({
    event: z.string().trim().min(1).nullish(),
    order_id: z.string().trim().min(1),
    amount: numberLike.nullish(),
    payable_amount: numberLike.nullish(),
    utr: z.string().nullish(),
    client_ref: z.string().nullish(),
    status: z.string().nullish(),
  })
  .passthrough();

export type FamPayWebhookPayload = z.infer<typeof fampayWebhookPayloadSchema>;

export type PaymentOrderRecord = {
  orderId: string;
  userId: string;
  packId: string;
  coins: number;
  amountInr: number;
  status: PaymentOrderStatus;
  provider: string;
  providerOrderId: string | null;
  paymentUrl: string | null;
  upiLink: string | null;
  qrBase64: string | null;
  exactAmountInr: number | null;
  utr: string | null;
  paidAmountInr: number | null;
  paidAt: string | null;
  creditedAt: string | null;
  expiresAt: string | null;
  createdAt: string | null;
};

export type PaymentLaunchPayload = {
  orderId: string;
  packId: CoinPackId;
  coins: number;
  amountInr: number;
  status: PaymentOrderStatus;
  paymentUrl: string | null;
  upiLink: string | null;
  qrBase64: string | null;
  exactAmountInr: number | null;
  expiresAt: string | null;
};

export type PaymentStatusPayload = {
  orderId: string;
  packId: CoinPackId;
  coins: number;
  amountInr: number;
  status: PaymentOrderStatus;
  paymentUrl?: string | null;
  upiLink?: string | null;
  qrBase64?: string | null;
  exactAmountInr?: number | null;
  expiresAt: string | null;
  paidAt: string | null;
  creditedAt: string | null;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: Record<string, string>;
  };
};

export function normalizeProviderStatus(raw: string | null | undefined): PaymentOrderStatus {
  const status = (raw ?? "").trim().toUpperCase();
  if (status === "PAID" || status === "SUCCESS" || status === "COMPLETED") return "PAID";
  if (status === "FAILED" || status === "CANCELLED" || status === "CANCELED") return "FAILED";
  if (status === "EXPIRED") return "EXPIRED";
  return "PENDING";
}

export function packForId(packId: string): CoinPack | null {
  return (COIN_PACKS as Record<string, CoinPack | undefined>)[packId] ?? null;
}
