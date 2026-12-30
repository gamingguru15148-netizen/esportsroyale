import { randomUUID } from "node:crypto";
import {
  COIN_PACKS,
  FAMPAY_PAID_WEBHOOK_EVENT,
  createOrderRequestSchema,
  fampayWebhookPayloadSchema,
  idempotencyKeySchema,
  normalizeProviderStatus,
  packForId,
  paymentStatusQuerySchema,
  type ApiErrorBody,
  type CoinPackId,
  type PaymentLaunchPayload,
  type PaymentOrderRecord,
  type PaymentStatusPayload,
} from "./shared";
import {
  missingApiConfigMessage,
  missingWebhookConfigMessage,
  readPaymentsConfig,
  type PaymentsConfig,
} from "./config.server";
import {
  PaymentProviderError,
  createFamPayOrder,
  getFamPayOrderStatus,
  verifyFamPayWebhookSignature,
  type FetchLike,
} from "./fampay.server";
import type { AuthUser, PaymentStore } from "./store.server";

const MAX_CREATE_BODY_BYTES = 4_096;
const MAX_WEBHOOK_BODY_BYTES = 65_536;
const CREATE_ORDER_RATE_LIMIT = {
  action: "payment_create_order",
  max: 20,
  windowMinutes: 10,
} as const;
const STATUS_RATE_LIMIT = {
  action: "payment_status",
  max: 600,
  windowMinutes: 10,
} as const;

export type PaymentDeps = {
  store: PaymentStore;
  config: PaymentsConfig;
  fetchImpl?: FetchLike;
  authenticate?: (request: Request) => Promise<AuthUser | null>;
  now?: () => Date;
  requestId?: () => string;
};

export async function createProductionPaymentDeps(): Promise<PaymentDeps> {
  const { createSupabasePaymentStore, authenticateSupabaseRequest } =
    await import("./store.server");
  return {
    store: await createSupabasePaymentStore(),
    config: readPaymentsConfig(),
    authenticate: authenticateSupabaseRequest,
  };
}

function jsonResponse(body: unknown, status: number, requestId: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
    },
  });
}

function apiError(
  code: string,
  message: string,
  status: number,
  requestId: string,
  details?: Record<string, string>,
): Response {
  const body: ApiErrorBody = { error: { code, message, ...(details ? { details } : {}) } };
  return jsonResponse(body, status, requestId);
}

function log(
  level: "info" | "warn" | "error",
  event: string,
  fields: Record<string, unknown>,
): void {
  const line = JSON.stringify({
    level,
    event,
    timestamp: new Date().toISOString(),
    ...fields,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function fieldErrorsFromZod(error: {
  issues: Array<{ path: Array<string | number>; message: string }>;
}): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "body";
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

function packIdForOrder(order: PaymentOrderRecord): CoinPackId {
  const pack = packForId(order.packId);
  return pack ? pack.id : COIN_PACKS.pack_100.id;
}

function buildLaunchPayload(order: PaymentOrderRecord): PaymentLaunchPayload {
  return {
    orderId: order.orderId,
    packId: packIdForOrder(order),
    coins: order.coins,
    amountInr: order.amountInr,
    status: order.status,
    paymentUrl: order.paymentUrl,
    upiLink: order.upiLink,
    qrBase64: order.qrBase64,
    exactAmountInr: order.exactAmountInr,
    expiresAt: order.expiresAt,
  };
}

function buildStatusPayload(order: PaymentOrderRecord): PaymentStatusPayload {
  const payload: PaymentStatusPayload = {
    orderId: order.orderId,
    packId: packIdForOrder(order),
    coins: order.coins,
    amountInr: order.amountInr,
    status: order.status,
    expiresAt: order.expiresAt,
    paidAt: order.paidAt,
    creditedAt: order.creditedAt,
  };
  if (order.status === "PENDING") {
    payload.paymentUrl = order.paymentUrl;
    payload.upiLink = order.upiLink;
    payload.qrBase64 = order.qrBase64;
    payload.exactAmountInr = order.exactAmountInr;
  }
  return payload;
}

function mapCompleteError(error: string): { code: string; status: number } {
  switch (error) {
    case "Order not found.":
      return { code: "ORDER_NOT_FOUND", status: 404 };
    case "Payment reference has already been used.":
      return { code: "PAYMENT_REFERENCE_REUSED", status: 409 };
    case "Order reference mismatch.":
      return { code: "ORDER_REFERENCE_MISMATCH", status: 409 };
    case "Paid amount is less than the order amount.":
    case "Paid amount is missing.":
      return { code: "AMOUNT_MISMATCH", status: 400 };
    case "Invalid payment reference.":
      return { code: "INVALID_PAYMENT_REFERENCE", status: 400 };
    default:
      return { code: "CREDIT_FAILED", status: 500 };
  }
}

export async function handleCreateOrder(request: Request, deps: PaymentDeps): Promise<Response> {
  const startedAt = Date.now();
  const requestId = (deps.requestId ?? randomUUID)();
  const fetchImpl = deps.fetchImpl ?? fetch;

  const authenticate = deps.authenticate;
  const user = authenticate ? await authenticate(request) : null;
  if (!user) {
    return apiError("UNAUTHORIZED", "Sign in to continue.", 401, requestId);
  }

  const configError = missingApiConfigMessage(deps.config);
  if (configError) {
    log("error", "payments.config_missing", {
      requestId,
      route: "create-order",
      message: configError,
    });
    return apiError("PAYMENT_NOT_CONFIGURED", configError, 503, requestId);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return apiError("INVALID_BODY", "Could not read the request body.", 400, requestId);
  }
  if (Buffer.byteLength(rawBody, "utf8") > MAX_CREATE_BODY_BYTES) {
    return apiError("PAYLOAD_TOO_LARGE", "Request body is too large.", 413, requestId);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON.", 400, requestId);
  }

  const parsedBody = createOrderRequestSchema.safeParse(parsedJson);
  if (!parsedBody.success) {
    return apiError(
      "VALIDATION_ERROR",
      "Choose a valid coin pack.",
      400,
      requestId,
      fieldErrorsFromZod(parsedBody.error),
    );
  }

  let idempotencyKey: string | null = null;
  const idempotencyHeader = request.headers.get("idempotency-key");
  if (idempotencyHeader !== null && idempotencyHeader.trim() !== "") {
    const parsedKey = idempotencyKeySchema.safeParse(idempotencyHeader);
    if (!parsedKey.success) {
      return apiError("VALIDATION_ERROR", "Invalid Idempotency-Key header.", 400, requestId, {
        "Idempotency-Key":
          "Use 1-80 characters: letters, numbers, dots, underscores, colons or hyphens.",
      });
    }
    idempotencyKey = parsedKey.data;
  }

  let allowed: boolean;
  try {
    allowed = await deps.store.hitRateLimit(
      user.userId,
      CREATE_ORDER_RATE_LIMIT.action,
      CREATE_ORDER_RATE_LIMIT.max,
      CREATE_ORDER_RATE_LIMIT.windowMinutes,
    );
  } catch (error) {
    log("error", "payments.rate_limit_error", {
      requestId,
      route: "create-order",
      error: messageOf(error),
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Payments are temporarily unavailable. Please try again.",
      503,
      requestId,
    );
  }
  if (!allowed) {
    return apiError(
      "RATE_LIMITED",
      "Too many payment attempts. Please wait a few minutes and try again.",
      429,
      requestId,
    );
  }

  const pack = COIN_PACKS[parsedBody.data.packId];
  const orderId = `er_${randomUUID().replace(/-/g, "")}`;

  let created;
  try {
    created = await deps.store.createOrder({
      orderId,
      userId: user.userId,
      packId: pack.id,
      coins: pack.coins,
      amountInr: pack.amountInr,
      idempotencyKey,
      expiresAt: null,
    });
  } catch (error) {
    log("error", "payments.create_order_db_error", {
      requestId,
      error: messageOf(error),
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Could not create the payment order. Please try again.",
      503,
      requestId,
    );
  }

  if (!created.ok) {
    const missingProfile = created.error === "Profile not found.";
    log("warn", "payments.create_order_rejected", {
      requestId,
      userId: user.userId,
      reason: created.error,
    });
    return apiError(
      missingProfile ? "PROFILE_MISSING" : "ORDER_CREATE_FAILED",
      missingProfile ? "Complete your profile before buying coins." : created.error,
      missingProfile ? 409 : 400,
      requestId,
    );
  }

  if (created.reused) {
    if (
      created.order.status === "PAID" ||
      created.order.paymentUrl ||
      created.order.upiLink ||
      created.order.qrBase64
    ) {
      return jsonResponse(buildLaunchPayload(created.order), 200, requestId);
    }
    return apiError(
      "ORDER_IN_PROGRESS",
      "This payment order is already being prepared. Please try again in a moment.",
      409,
      requestId,
    );
  }

  let providerOrder;
  try {
    providerOrder = await createFamPayOrder(
      deps.config,
      {
        orderId,
        amountInr: pack.amountInr,
        customerEmail: user.email,
        note: `${pack.name} - ${pack.coins} Royal Coins`,
      },
      fetchImpl,
    );
  } catch (error) {
    log("error", "payments.provider_create_failed", {
      requestId,
      orderId,
      error:
        error instanceof PaymentProviderError
          ? `${error.code}: ${error.message}`
          : messageOf(error),
    });
    try {
      await deps.store.markOrderStatus(orderId, "FAILED");
    } catch (markError) {
      log("error", "payments.provider_failure_mark_failed", {
        requestId,
        orderId,
        error: messageOf(markError),
      });
    }
    return apiError(
      "PAYMENT_PROVIDER_ERROR",
      "Could not start the payment right now. Please try again.",
      502,
      requestId,
    );
  }

  let attached;
  try {
    attached = await deps.store.attachProvider({
      orderId,
      providerOrderId: providerOrder.providerOrderId,
      paymentUrl: providerOrder.paymentUrl,
      upiLink: providerOrder.upiLink,
      qrBase64: providerOrder.qrBase64,
      exactAmountInr: providerOrder.exactAmountInr,
      expiresAt: providerOrder.expiresAt,
    });
  } catch (error) {
    log("error", "payments.attach_provider_error", {
      requestId,
      orderId,
      providerOrderId: providerOrder.providerOrderId,
      error: messageOf(error),
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Payment was started but could not be saved. Please try again.",
      503,
      requestId,
    );
  }
  if (!attached.ok) {
    log("error", "payments.attach_provider_rejected", {
      requestId,
      orderId,
      providerOrderId: providerOrder.providerOrderId,
      reason: attached.error,
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Payment was started but could not be saved. Please try again.",
      503,
      requestId,
    );
  }

  log("info", "payments.order_created", {
    requestId,
    orderId,
    userId: user.userId,
    packId: pack.id,
    coins: pack.coins,
    amountInr: pack.amountInr,
    providerOrderId: providerOrder.providerOrderId,
    durationMs: Date.now() - startedAt,
  });
  return jsonResponse(buildLaunchPayload(attached.order), 201, requestId);
}

export async function handleWebhook(request: Request, deps: PaymentDeps): Promise<Response> {
  const startedAt = Date.now();
  const requestId = (deps.requestId ?? randomUUID)();

  const configError = missingWebhookConfigMessage(deps.config);
  if (configError) {
    log("error", "payments.webhook_config_missing", { requestId, message: configError });
    return apiError("PAYMENT_NOT_CONFIGURED", configError, 503, requestId);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return apiError("INVALID_BODY", "Could not read the request body.", 400, requestId);
  }
  if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BODY_BYTES) {
    return apiError("PAYLOAD_TOO_LARGE", "Webhook body is too large.", 413, requestId);
  }

  const signature =
    request.headers.get("x-famgateway-signature") ??
    request.headers.get("x-payzapi-signature") ??
    request.headers.get("x-fampay-signature") ??
    request.headers.get("x-famgate-signature");
  if (!verifyFamPayWebhookSignature(rawBody, signature, deps.config.webhookSecret)) {
    log("warn", "payments.webhook_invalid_signature", { requestId });
    return apiError("INVALID_SIGNATURE", "Webhook signature is invalid.", 401, requestId);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return apiError("INVALID_JSON", "Webhook body must be valid JSON.", 400, requestId);
  }

  const parsed = fampayWebhookPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) {
    log("warn", "payments.webhook_invalid_payload", { requestId });
    return apiError(
      "VALIDATION_ERROR",
      "Webhook payload is invalid.",
      400,
      requestId,
      fieldErrorsFromZod(parsed.error),
    );
  }

  const payload = parsed.data;
  const headerEvent =
    request.headers.get("x-famgateway-event")?.trim() ||
    request.headers.get("x-payzapi-event")?.trim() ||
    request.headers.get("x-fampay-event")?.trim() ||
    request.headers.get("x-famgate-event")?.trim();
  const eventName = headerEvent || payload.event || "";
  const payloadStatus = payload.status ? normalizeProviderStatus(payload.status) : null;
  const isPaidEvent =
    payloadStatus === "PAID" ||
    (payloadStatus === null &&
      (eventName === FAMPAY_PAID_WEBHOOK_EVENT || eventName === "payment.verified"));

  if (!isPaidEvent) {
    log("info", "payments.webhook_ignored", {
      requestId,
      event: eventName,
      providerOrderId: payload.order_id,
    });
    return jsonResponse({ received: true, ignored: true }, 200, requestId);
  }

  let order: PaymentOrderRecord | null = null;
  try {
    const clientRef = (payload.client_ref ?? "").trim();
    if (clientRef) order = await deps.store.getOrderById(clientRef);
    if (!order) order = await deps.store.getOrderByProviderId(payload.order_id);
  } catch (error) {
    log("error", "payments.webhook_lookup_error", {
      requestId,
      error: messageOf(error),
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Could not process the webhook right now.",
      503,
      requestId,
    );
  }

  if (!order) {
    log("warn", "payments.webhook_order_not_found", {
      requestId,
      providerOrderId: payload.order_id,
      hasClientRef: Boolean(payload.client_ref),
    });
    return apiError("ORDER_NOT_FOUND", "Payment order not found.", 404, requestId);
  }

  const utr = (payload.utr ?? "").trim();
  if (!utr) {
    log("warn", "payments.webhook_missing_utr", {
      requestId,
      orderId: order.orderId,
      providerOrderId: payload.order_id,
    });
    return apiError("MISSING_UTR", "Payment reference is missing.", 400, requestId);
  }

  const paidAmountInr = payload.payable_amount ?? payload.amount;
  if (typeof paidAmountInr !== "number" || !Number.isFinite(paidAmountInr)) {
    return apiError(
      "VALIDATION_ERROR",
      "Webhook payload is missing the paid amount.",
      400,
      requestId,
    );
  }

  let result;
  try {
    result = await deps.store.completeOrder({
      orderId: order.orderId,
      providerOrderId: payload.order_id,
      utr,
      paidAmountInr,
    });
  } catch (error) {
    log("error", "payments.webhook_complete_error", {
      requestId,
      orderId: order.orderId,
      error: messageOf(error),
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Could not process the webhook right now.",
      503,
      requestId,
    );
  }

  if (!result.ok) {
    const mapped = mapCompleteError(result.error);
    log("warn", "payments.webhook_rejected", {
      requestId,
      orderId: order.orderId,
      providerOrderId: payload.order_id,
      reason: result.error,
    });
    return apiError(mapped.code, result.error, mapped.status, requestId);
  }

  log("info", "payments.webhook_processed", {
    requestId,
    orderId: result.orderId || order.orderId,
    providerOrderId: payload.order_id,
    alreadyCredited: result.already,
    coins: result.already ? 0 : result.coins,
    durationMs: Date.now() - startedAt,
  });
  return jsonResponse(
    {
      received: true,
      status: "PAID",
      credited: !result.already,
      alreadyCredited: result.already,
      coins: result.already ? 0 : result.coins,
    },
    200,
    requestId,
  );
}

export async function handlePaymentStatus(request: Request, deps: PaymentDeps): Promise<Response> {
  const startedAt = Date.now();
  const requestId = (deps.requestId ?? randomUUID)();
  const fetchImpl = deps.fetchImpl ?? fetch;

  const authenticate = deps.authenticate;
  const user = authenticate ? await authenticate(request) : null;
  if (!user) {
    return apiError("UNAUTHORIZED", "Sign in to continue.", 401, requestId);
  }

  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return apiError("VALIDATION_ERROR", "A valid orderId is required.", 400, requestId);
  }
  const parsedQuery = paymentStatusQuerySchema.safeParse({
    orderId: url.searchParams.get("orderId") ?? "",
  });
  if (!parsedQuery.success) {
    return apiError(
      "VALIDATION_ERROR",
      "A valid orderId is required.",
      400,
      requestId,
      fieldErrorsFromZod(parsedQuery.error),
    );
  }

  let allowed: boolean;
  try {
    allowed = await deps.store.hitRateLimit(
      user.userId,
      STATUS_RATE_LIMIT.action,
      STATUS_RATE_LIMIT.max,
      STATUS_RATE_LIMIT.windowMinutes,
    );
  } catch (error) {
    log("error", "payments.rate_limit_error", {
      requestId,
      route: "status",
      error: messageOf(error),
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Payments are temporarily unavailable. Please try again.",
      503,
      requestId,
    );
  }
  if (!allowed) {
    return apiError(
      "RATE_LIMITED",
      "Too many status checks. Please wait a moment.",
      429,
      requestId,
    );
  }

  let order: PaymentOrderRecord | null;
  try {
    order = await deps.store.getOrderById(parsedQuery.data.orderId);
  } catch (error) {
    log("error", "payments.status_lookup_error", {
      requestId,
      error: messageOf(error),
    });
    return apiError(
      "SERVICE_UNAVAILABLE",
      "Could not check the payment status right now.",
      503,
      requestId,
    );
  }

  if (!order || order.userId !== user.userId) {
    log("warn", "payments.status_not_found", {
      requestId,
      userId: user.userId,
      orderId: parsedQuery.data.orderId,
    });
    return apiError("ORDER_NOT_FOUND", "Payment order not found.", 404, requestId);
  }

  if (
    order.status === "PENDING" &&
    order.providerOrderId &&
    deps.config.apiBaseUrl &&
    deps.config.apiKey
  ) {
    try {
      const remote = await getFamPayOrderStatus(deps.config, order.providerOrderId, fetchImpl);
      if (remote.status === "PAID") {
        if (remote.utr && typeof remote.paidAmountInr === "number") {
          const result = await deps.store.completeOrder({
            orderId: order.orderId,
            providerOrderId: remote.providerOrderId,
            utr: remote.utr,
            paidAmountInr: remote.paidAmountInr,
          });
          if (!result.ok) {
            const mapped = mapCompleteError(result.error);
            log("error", "payments.status_credit_rejected", {
              requestId,
              orderId: order.orderId,
              reason: result.error,
            });
            return apiError(mapped.code, result.error, mapped.status, requestId);
          }
          order = (await deps.store.getOrderById(order.orderId)) ?? {
            ...order,
            status: "PAID",
          };
        } else {
          log("warn", "payments.status_paid_without_reference", {
            requestId,
            orderId: order.orderId,
          });
        }
      } else if (remote.status === "FAILED" || remote.status === "EXPIRED") {
        const marked = await deps.store.markOrderStatus(order.orderId, remote.status);
        if (marked.ok) order = marked.order;
      }
    } catch (error) {
      log("warn", "payments.status_provider_check_failed", {
        requestId,
        orderId: order.orderId,
        error:
          error instanceof PaymentProviderError
            ? `${error.code}: ${error.message}`
            : messageOf(error),
      });
    }
  }

  log("info", "payments.status_checked", {
    requestId,
    orderId: order.orderId,
    userId: user.userId,
    status: order.status,
    durationMs: Date.now() - startedAt,
  });
  return jsonResponse(buildStatusPayload(order), 200, requestId);
}
