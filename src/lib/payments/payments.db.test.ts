import { after, before, beforeEach, test } from "node:test";
import { equal, ok } from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { resolve } from "node:path";
import postgres from "postgres";
import {
  handleCreateOrder,
  handlePaymentStatus,
  handleWebhook,
  type PaymentDeps,
} from "@/lib/payments/handlers.server";
import {
  parseAttachProviderRpc,
  parseCompleteOrderRpc,
  parseCreateOrderRpc,
  parseMarkOrderStatusRpc,
  paymentOrderFromRow,
  type AuthUser,
  type PaymentStore,
} from "@/lib/payments/store.server";
import { COIN_PACKS } from "@/lib/payments/shared";

const databaseUrl = process.env.DATABASE_URL;
const skip = !databaseUrl;

const PLAYER = "00000000-0000-4000-8000-000000000101";
const OTHER = "00000000-0000-4000-8000-000000000102";
const NO_PROFILE = "00000000-0000-4000-8000-000000000103";
const RATE_LIMITED_USER = "00000000-0000-4000-8000-000000000104";

const API_KEY = "fp_live_test_key";
const WEBHOOK_SECRET = "whsec_test_secret";

type FakeOrderStatus = "PENDING" | "PAID" | "EXPIRED" | "FAILED";
type FakeProviderOrder = {
  providerOrderId: string;
  clientRef: string;
  amount: number;
  exactAmount: number;
  status: FakeOrderStatus;
  utr?: string;
  paidAt?: number;
};

type ErrorBody = { error: { code: string; message: string; details?: Record<string, string> } };
type CreateBody = {
  orderId: string;
  packId: string;
  coins: number;
  amountInr: number;
  status: string;
  paymentUrl: string | null;
  upiLink: string | null;
  exactAmountInr: number | null;
  expiresAt: string | null;
};
type StatusBody = {
  orderId: string;
  packId: string;
  coins: number;
  status: string;
  paymentUrl?: string | null;
  utr?: string | null;
  creditedAt: string | null;
};
type WebhookBody = {
  received: boolean;
  ignored?: boolean;
  status?: string;
  credited?: boolean;
  alreadyCredited?: boolean;
  coins?: number;
};

let dbName = "";
let admin: ReturnType<typeof postgres> | null = null;
let db: ReturnType<typeof postgres> | null = null;
let providerServer: Server | null = null;
let providerOrigin = "";

const providerOrders = new Map<string, FakeProviderOrder>();
const providerOrdersByRef = new Map<string, FakeProviderOrder>();
const providerCreateRequests: Array<{
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
}> = [];
let providerCounter = 0;
let failProviderCreate = false;
let failProviderStatus = false;

function replaceDatabase(url: string, name: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

function startFakeProvider(): Promise<{ server: Server; origin: string }> {
  return new Promise((resolveStart) => {
    const server = createServer((req, res) => {
      void (async () => {
        const send = (status: number, body: unknown) => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(body));
        };
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(Buffer.from(chunk as Buffer));
          const rawBody = Buffer.concat(chunks).toString("utf8");
          const url = new URL(req.url ?? "/", "http://127.0.0.1");

          if (req.headers["x-api-key"] !== API_KEY) {
            send(401, { success: false, error: "Invalid API key." });
            return;
          }

          if (req.method === "POST" && url.pathname === "/api/v1/create") {
            if (failProviderCreate) {
              send(500, { ok: false, error: "Provider temporarily down." });
              return;
            }
            const body = JSON.parse(rawBody) as Record<string, unknown>;
            providerCreateRequests.push({ headers: req.headers, body });
            providerCounter += 1;
            const providerOrderId = `FG-${providerCounter}`;
            const amount = Number(body.amount);
            const exactAmount = Math.round((amount + 0.42) * 100) / 100;
            const order: FakeProviderOrder = {
              providerOrderId,
              clientRef: String(body.client_order_id),
              amount,
              exactAmount,
              status: "PENDING",
            };
            providerOrders.set(providerOrderId, order);
            providerOrdersByRef.set(order.clientRef, order);
            send(200, {
              ok: true,
              order_id: providerOrderId,
              payment_provider: "fampay",
              amount,
              payable_amount: exactAmount,
              status: "pending",
              payment_url: `https://pay.local/pay/${providerOrderId}`,
              upi_link: `upi://pay?pa=surajhere%40fam&am=${exactAmount}&tr=${order.clientRef}`,
              qr_data: "data:image/png;base64,QUJD",
              expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
            });
            return;
          }

          if (req.method === "GET" && url.pathname === "/api/v1/check") {
            if (failProviderStatus) {
              send(503, { ok: false, error: "Status endpoint unavailable." });
              return;
            }
            const providerOrderId = url.searchParams.get("order_id") ?? "";
            const order = providerOrders.get(providerOrderId);
            if (!order) {
              send(404, { ok: false, error: "Order not found." });
              return;
            }
            send(200, {
              ok: true,
              order_id: order.providerOrderId,
              status: order.status.toLowerCase(),
              amount: order.amount,
              payable_amount: order.exactAmount,
              utr: order.utr ?? null,
              paid_at: order.paidAt ?? null,
            });
            return;
          }

          send(404, { ok: false, error: "Not found." });
        } catch {
          send(500, { success: false, error: "Fake provider error." });
        }
      })();
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolveStart({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

function createTestStore(sql: ReturnType<typeof postgres>): PaymentStore {
  return {
    async createOrder(input) {
      const [row] = await sql<{ res: unknown }[]>`
        select public.create_payment_order(
          ${input.orderId}::text,
          ${input.userId}::uuid,
          ${input.packId}::text,
          ${input.coins}::integer,
          ${input.amountInr}::numeric,
          ${input.idempotencyKey}::text,
          ${input.expiresAt}::timestamptz
        ) as res
      `;
      return parseCreateOrderRpc(row.res);
    },
    async attachProvider(input) {
      const [row] = await sql<{ res: unknown }[]>`
        select public.attach_payment_order_provider(
          ${input.orderId}::text,
          ${input.providerOrderId}::text,
          ${input.paymentUrl}::text,
          ${input.upiLink}::text,
          ${input.qrBase64}::text,
          ${input.exactAmountInr}::numeric,
          ${input.expiresAt}::timestamptz
        ) as res
      `;
      return parseAttachProviderRpc(row.res);
    },
    async getOrderById(orderId) {
      const rows =
        await sql`select * from public.payment_orders where order_id = ${orderId} limit 1`;
      return rows[0] ? paymentOrderFromRow(rows[0]) : null;
    },
    async getOrderByProviderId(providerOrderId) {
      const rows = await sql`
        select * from public.payment_orders where provider_order_id = ${providerOrderId} limit 1
      `;
      return rows[0] ? paymentOrderFromRow(rows[0]) : null;
    },
    async markOrderStatus(orderId, status) {
      const [row] = await sql<{ res: unknown }[]>`
        select public.mark_payment_order_status(${orderId}::text, ${status}::text) as res
      `;
      return parseMarkOrderStatusRpc(row.res);
    },
    async completeOrder(input) {
      const [row] = await sql<{ res: unknown }[]>`
        select public.complete_payment_order(
          ${input.orderId}::text,
          ${input.providerOrderId}::text,
          ${input.utr}::text,
          ${input.paidAmountInr}::numeric
        ) as res
      `;
      return parseCompleteOrderRpc(row.res);
    },
    async hitRateLimit(userId, action, max, windowMinutes) {
      const [row] = await sql<{ res: boolean }[]>`
        select public.hit_rate_limit(
          ${userId}::uuid, ${action}::text, ${max}::integer, ${windowMinutes}::integer
        ) as res
      `;
      return row.res === true;
    },
  };
}

async function setupDatabase() {
  if (!databaseUrl) return;
  const started = await startFakeProvider();
  providerServer = started.server;
  providerOrigin = started.origin;

  dbName = `fam_payments_test_${process.pid}_${Date.now()}`;
  admin = postgres(replaceDatabase(databaseUrl, "postgres"), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  db = postgres(replaceDatabase(databaseUrl, dbName), { max: 8, onnotice: () => {} });

  await db.unsafe(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;
    grant usage on schema public to anon, authenticated, service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create table public.profiles (
      id uuid primary key references auth.users(id),
      coins integer not null default 0,
      has_deposited boolean not null default false
    );
    create table public.wallet_transactions (
      id bigserial primary key,
      user_id uuid not null,
      amount integer not null,
      type text not null,
      description text not null default ''
    );
    create table public.action_attempts (
      id bigserial primary key,
      user_id uuid not null,
      action text not null,
      created_at timestamptz not null default now()
    );
    create or replace function public.hit_rate_limit(
      _user_id uuid, _action text, _max integer, _window_minutes integer
    ) returns boolean language plpgsql as $$
    declare v_count integer;
    begin
      select count(*) into v_count from public.action_attempts
        where user_id = _user_id and action = _action
          and created_at > now() - make_interval(mins => _window_minutes);
      if v_count >= _max then return false; end if;
      insert into public.action_attempts (user_id, action) values (_user_id, _action);
      return true;
    end; $$;
    create or replace function public.add_coins(
      _user_id uuid, _amount integer, _type text, _description text default ''
    ) returns integer language plpgsql as $$
    declare new_balance integer;
    begin
      update public.profiles set coins = coins + _amount
        where id = _user_id returning coins into new_balance;
      if new_balance is null then raise exception 'Profile not found'; end if;
      insert into public.wallet_transactions (user_id, amount, type, description)
        values (_user_id, _amount, _type, _description);
      return new_balance;
    end; $$;
    create or replace function public.process_referral_on_deposit(_user_id uuid, _amount integer)
      returns text language sql as $$ select 'none' $$;
    insert into auth.users (id, email) values
      ('${PLAYER}'::uuid, 'player@test.dev'),
      ('${OTHER}'::uuid, 'other@test.dev'),
      ('${NO_PROFILE}'::uuid, 'noprofile@test.dev'),
      ('${RATE_LIMITED_USER}'::uuid, 'rate@test.dev');
    insert into public.profiles (id, coins) values
      ('${PLAYER}'::uuid, 0),
      ('${OTHER}'::uuid, 0),
      ('${RATE_LIMITED_USER}'::uuid, 0);
  `);

  await db.unsafe(readFileSync(resolve("drizzle/migrations/0031_fampay_payments.sql"), "utf8"));
}

function deps(): PaymentDeps {
  if (!db) throw new Error("test database not ready");
  const users: Record<string, AuthUser> = {
    "token-player": { userId: PLAYER, email: "player@test.dev" },
    "token-other": { userId: OTHER, email: "other@test.dev" },
    "token-noprofile": { userId: NO_PROFILE, email: "noprofile@test.dev" },
    "token-rate": { userId: RATE_LIMITED_USER, email: "rate@test.dev" },
  };
  return {
    store: createTestStore(db),
    config: {
      apiBaseUrl: `${providerOrigin}/api/v1`,
      apiKey: API_KEY,
      webhookSecret: WEBHOOK_SECRET,
      merchantUpiId: "surajhere@fam",
    },
    authenticate: async (request) => {
      const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
      return users[token] ?? null;
    },
    requestId: () => "req_test",
  };
}

function createRequest(
  body: unknown,
  options: { token?: string | null; idempotencyKey?: string; rawBody?: string } = {},
): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.token !== null) {
    headers.Authorization = `Bearer ${options.token ?? "token-player"}`;
  }
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  return new Request("http://localhost/api/payments/create-order", {
    method: "POST",
    headers,
    body: options.rawBody ?? JSON.stringify(body),
  });
}

function statusRequest(orderId: string, token: string | null = "token-player"): Request {
  return new Request(
    `http://localhost/api/payments/status?orderId=${encodeURIComponent(orderId)}`,
    {
      method: "GET",
      headers: token === null ? {} : { Authorization: `Bearer ${token}` },
    },
  );
}

function webhookRequest(
  payload: Record<string, unknown>,
  options: {
    secret?: string;
    event?: string;
    rawBody?: string;
    signature?: string;
    signatureHeader?: string;
    eventHeader?: string;
  } = {},
): Request {
  const raw = options.rawBody ?? JSON.stringify(payload);
  const secret = options.secret ?? WEBHOOK_SECRET;
  const event = options.event ?? String(payload.event ?? "order.paid");
  const signature =
    options.signature ?? createHmac("sha256", secret).update(raw, "utf8").digest("hex");
  return new Request("http://localhost/api/payments/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [options.eventHeader ?? "X-Payzapi-Event"]: event,
      [options.signatureHeader ?? "X-Payzapi-Signature"]: signature,
    },
    body: raw,
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function createPendingOrder(
  packId: "pack_100" | "pack_550" = "pack_100",
  token = "token-player",
): Promise<{ orderId: string; providerOrderId: string; exactAmount: number; body: CreateBody }> {
  const response = await handleCreateOrder(createRequest({ packId }, { token }), deps());
  equal(response.status, 201);
  const body = await readJson<CreateBody>(response);
  const providerOrder = providerOrdersByRef.get(body.orderId);
  ok(providerOrder, "fake provider order should exist");
  return {
    orderId: body.orderId,
    providerOrderId: providerOrder.providerOrderId,
    exactAmount: providerOrder.exactAmount,
    body,
  };
}

function markProvider(
  orderId: string,
  status: FakeOrderStatus,
  options: { utr?: string } = {},
): FakeProviderOrder {
  const order = providerOrdersByRef.get(orderId);
  if (!order) throw new Error(`No provider order for ${orderId}`);
  order.status = status;
  if (options.utr) order.utr = options.utr;
  if (status === "PAID") order.paidAt = Math.floor(Date.now() / 1000);
  return order;
}

async function orderRow(orderId: string): Promise<Record<string, unknown> | null> {
  if (!db) throw new Error("test database not ready");
  const rows = await db`select * from public.payment_orders where order_id = ${orderId}`;
  return (rows[0] as Record<string, unknown> | undefined) ?? null;
}

async function coinsOf(userId: string): Promise<number> {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${userId}::uuid
  `;
  return row.coins;
}

async function coinPackTransactions(userId: string): Promise<number> {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ count: string }[]>`
    select count(*)::text as count from public.wallet_transactions
      where user_id = ${userId}::uuid and type = 'coin_pack'
  `;
  return Number(row.count);
}

before(setupDatabase);

beforeEach(async () => {
  if (!db) return;
  failProviderCreate = false;
  failProviderStatus = false;
  await db`delete from public.action_attempts`;
});

after(async () => {
  if (providerServer) {
    await new Promise<void>((resolveClose) => providerServer?.close(() => resolveClose()));
  }
  if (db) await db.end({ timeout: 5 });
  if (admin && dbName) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end({ timeout: 5 });
  }
});

test("create-order requires authentication", { skip }, async () => {
  const response = await handleCreateOrder(
    createRequest({ packId: "pack_100" }, { token: null }),
    deps(),
  );
  equal(response.status, 401);
  const body = await readJson<ErrorBody>(response);
  equal(body.error.code, "UNAUTHORIZED");
  ok(body.error.message.length > 0);
});

test(
  "create-order rejects unknown packs, extra client amounts and malformed bodies",
  { skip },
  async () => {
    const unknownPack = await handleCreateOrder(createRequest({ packId: "pack_999" }), deps());
    equal(unknownPack.status, 400);
    equal((await readJson<ErrorBody>(unknownPack)).error.code, "VALIDATION_ERROR");

    const extraFields = await handleCreateOrder(
      createRequest({ packId: "pack_100", amountInr: 1, coins: 99999 }),
      deps(),
    );
    equal(extraFields.status, 400);
    equal((await readJson<ErrorBody>(extraFields)).error.code, "VALIDATION_ERROR");

    const invalidJson = await handleCreateOrder(
      createRequest(null, { rawBody: "{not-json" }),
      deps(),
    );
    equal(invalidJson.status, 400);
    equal((await readJson<ErrorBody>(invalidJson)).error.code, "INVALID_JSON");

    const badIdempotency = await handleCreateOrder(
      createRequest({ packId: "pack_100" }, { idempotencyKey: "bad key!" }),
      deps(),
    );
    equal(badIdempotency.status, 400);

    const missingProfile = await handleCreateOrder(
      createRequest({ packId: "pack_100" }, { token: "token-noprofile" }),
      deps(),
    );
    equal(missingProfile.status, 409);
    equal((await readJson<ErrorBody>(missingProfile)).error.code, "PROFILE_MISSING");
  },
);

test(
  "create-order uses server-defined pack pricing and persists a PENDING order",
  { skip },
  async () => {
    const before = providerCreateRequests.length;
    const response = await handleCreateOrder(createRequest({ packId: "pack_550" }), deps());
    equal(response.status, 201);
    const body = await readJson<CreateBody>(response);

    ok(body.orderId.startsWith("er_"), "order id is generated");
    equal(body.packId, "pack_550");
    equal(body.coins, COIN_PACKS.pack_550.coins);
    equal(body.amountInr, COIN_PACKS.pack_550.amountInr);
    equal(body.status, "PENDING");
    ok(body.paymentUrl?.startsWith("https://pay.local/pay/"));
    ok(body.upiLink?.startsWith("upi://pay?pa=surajhere%40fam&"));
    equal(body.exactAmountInr, 499.42);

    const row = await orderRow(body.orderId);
    ok(row, "order row exists");
    equal(row.user_id, PLAYER);
    equal(row.pack_id, "pack_550");
    equal(Number(row.coins), 550);
    equal(Number(row.amount_inr), 499);
    equal(row.status, "PENDING");
    equal(row.credited_at, null);
    ok(typeof row.provider_order_id === "string" && row.provider_order_id.startsWith("FG-"));

    equal(providerCreateRequests.length, before + 1);
    const sent = providerCreateRequests.at(-1)!;
    equal(sent.headers["x-api-key"], API_KEY);
    equal(sent.body.amount, 499);
    equal(sent.body.client_order_id, body.orderId);
    equal(sent.body.payment_provider, "fampay");
    equal(sent.body.customer_email, "player@test.dev");
  },
);

test(
  "create-order honours Idempotency-Key without creating a second provider order",
  { skip },
  async () => {
    const before = providerCreateRequests.length;
    const first = await handleCreateOrder(
      createRequest({ packId: "pack_100" }, { idempotencyKey: "idem-key-0001" }),
      deps(),
    );
    equal(first.status, 201);
    const firstBody = await readJson<CreateBody>(first);

    const second = await handleCreateOrder(
      createRequest({ packId: "pack_100" }, { idempotencyKey: "idem-key-0001" }),
      deps(),
    );
    equal(second.status, 200);
    const secondBody = await readJson<CreateBody>(second);

    equal(secondBody.orderId, firstBody.orderId);
    equal(providerCreateRequests.length, before + 1);
    if (!db) throw new Error("test database not ready");
    const [countRow] = await db<{ count: string }[]>`
    select count(*)::text as count from public.payment_orders where idempotency_key = 'idem-key-0001'
  `;
    equal(Number(countRow.count), 1);
  },
);

test("create-order marks the order FAILED when the provider rejects it", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  failProviderCreate = true;
  const response = await handleCreateOrder(createRequest({ packId: "pack_100" }), deps());
  equal(response.status, 502);
  equal((await readJson<ErrorBody>(response)).error.code, "PAYMENT_PROVIDER_ERROR");

  const [row] = await db<{ status: string }[]>`
    select status from public.payment_orders
      where user_id = ${PLAYER}::uuid order by created_at desc limit 1
  `;
  equal(row.status, "FAILED");
});

test("create-order enforces a per-user rate limit", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  await db`
    insert into public.action_attempts (user_id, action)
    select ${RATE_LIMITED_USER}::uuid, 'payment_create_order' from generate_series(1, 20)
  `;
  const response = await handleCreateOrder(
    createRequest({ packId: "pack_100" }, { token: "token-rate" }),
    deps(),
  );
  equal(response.status, 429);
  equal((await readJson<ErrorBody>(response)).error.code, "RATE_LIMITED");
});

test("webhook rejects bad signatures and ignores non-paid events", { skip }, async () => {
  const { orderId, providerOrderId, exactAmount } = await createPendingOrder("pack_550");
  const before = await coinsOf(PLAYER);

  const payload = {
    event: "order.paid",
    order_id: providerOrderId,
    provider: "fampay",
    merchant_id: 1,
    amount: exactAmount,
    utr: "412345678901",
    client_ref: orderId,
  };

  const badSignature = await handleWebhook(
    webhookRequest(payload, { secret: "wrong-secret" }),
    deps(),
  );
  equal(badSignature.status, 401);
  equal((await readJson<ErrorBody>(badSignature)).error.code, "INVALID_SIGNATURE");

  const tampered = await handleWebhook(
    webhookRequest(payload, {
      rawBody: `${JSON.stringify(payload)} `,
      signature: `sha256=${createHmac("sha256", WEBHOOK_SECRET).update(JSON.stringify(payload)).digest("hex")}`,
    }),
    deps(),
  );
  equal(tampered.status, 401);

  const testEvent = await handleWebhook(
    webhookRequest({ ...payload, event: "payment.test", utr: null }, { event: "payment.test" }),
    deps(),
  );
  equal(testEvent.status, 200);
  const testBody = await readJson<WebhookBody>(testEvent);
  equal(testBody.received, true);
  equal(testBody.ignored, true);
  equal(await coinsOf(PLAYER), before);
  equal((await orderRow(orderId))?.status, "PENDING");
});

test(
  "webhook accepts X-FamGateway-Signature and X-FamGateway-Event headers",
  { skip },
  async () => {
    const order = await createPendingOrder("pack_100");
    const coinsBefore = await coinsOf(PLAYER);
    const response = await handleWebhook(
      webhookRequest(
        {
          order_id: order.providerOrderId,
          amount: order.exactAmount,
          utr: "499900011223",
          client_ref: order.orderId,
        },
        {
          signatureHeader: "X-FamGateway-Signature",
          eventHeader: "X-FamGateway-Event",
          event: "order.paid",
        },
      ),
      deps(),
    );
    equal(response.status, 200);
    const body = await readJson<WebhookBody>(response);
    equal(body.credited, true);
    equal(await coinsOf(PLAYER), coinsBefore + 100);
  },
);

test(
  "webhook credits once, replays idempotently and blocks UTR reuse on another order",
  { skip },
  async () => {
    const order = await createPendingOrder("pack_100");
    const coinsBefore = await coinsOf(PLAYER);
    const txBefore = await coinPackTransactions(PLAYER);
    const utr = "412345678901";

    const payload = {
      event: "order.paid",
      order_id: order.providerOrderId,
      provider: "fampay",
      amount: order.exactAmount,
      utr,
      client_ref: order.orderId,
    };

    const credited = await handleWebhook(webhookRequest(payload), deps());
    equal(credited.status, 200);
    const creditedBody = await readJson<WebhookBody>(credited);
    equal(creditedBody.credited, true);
    equal(creditedBody.alreadyCredited, false);
    equal(creditedBody.coins, 100);

    equal(await coinsOf(PLAYER), coinsBefore + 100);
    equal(await coinPackTransactions(PLAYER), txBefore + 1);
    const paidRow = await orderRow(order.orderId);
    equal(paidRow?.status, "PAID");
    equal(paidRow?.utr, utr);
    ok(paidRow?.credited_at, "credited_at is set");

    const replay = await handleWebhook(webhookRequest(payload), deps());
    equal(replay.status, 200);
    const replayBody = await readJson<WebhookBody>(replay);
    equal(replayBody.alreadyCredited, true);
    equal(replayBody.credited, false);
    equal(await coinsOf(PLAYER), coinsBefore + 100);
    equal(await coinPackTransactions(PLAYER), txBefore + 1);

    const wrongProviderRef = await handleWebhook(
      webhookRequest({ ...payload, order_id: "FG-WRONG" }),
      deps(),
    );
    equal(wrongProviderRef.status, 409);
    equal((await readJson<ErrorBody>(wrongProviderRef)).error.code, "ORDER_REFERENCE_MISMATCH");

    const secondOrder = await createPendingOrder("pack_100");
    const reused = await handleWebhook(
      webhookRequest({
        event: "order.paid",
        order_id: secondOrder.providerOrderId,
        amount: secondOrder.exactAmount,
        utr,
        client_ref: secondOrder.orderId,
      }),
      deps(),
    );
    equal(reused.status, 409);
    equal((await readJson<ErrorBody>(reused)).error.code, "PAYMENT_REFERENCE_REUSED");
    equal((await orderRow(secondOrder.orderId))?.status, "PENDING");
    equal(await coinsOf(PLAYER), coinsBefore + 100);
  },
);

test("webhook enforces the paid amount against the order amount", { skip }, async () => {
  const order = await createPendingOrder("pack_100");
  const coinsBefore = await coinsOf(PLAYER);

  const underpaid = await handleWebhook(
    webhookRequest({
      event: "order.paid",
      order_id: order.providerOrderId,
      amount: 98.99,
      utr: "412345678902",
      client_ref: order.orderId,
    }),
    deps(),
  );
  equal(underpaid.status, 400);
  const underpaidBody = await readJson<ErrorBody>(underpaid);
  equal(underpaidBody.error.code, "AMOUNT_MISMATCH");
  equal((await orderRow(order.orderId))?.status, "PENDING");
  equal(await coinsOf(PLAYER), coinsBefore);

  const exact = await handleWebhook(
    webhookRequest({
      event: "order.paid",
      order_id: order.providerOrderId,
      amount: 99,
      utr: "412345678903",
      client_ref: order.orderId,
    }),
    deps(),
  );
  equal(exact.status, 200);
  equal(await coinsOf(PLAYER), coinsBefore + 100);
});

test(
  "webhook returns 404 for unknown orders and 400 when the UTR is missing",
  { skip },
  async () => {
    const unknown = await handleWebhook(
      webhookRequest({
        event: "order.paid",
        order_id: "FG-UNKNOWN-999",
        amount: 99,
        utr: "412345678904",
        client_ref: "er_unknown_order_000000",
      }),
      deps(),
    );
    equal(unknown.status, 404);
    equal((await readJson<ErrorBody>(unknown)).error.code, "ORDER_NOT_FOUND");

    const order = await createPendingOrder("pack_100");
    const missingUtr = await handleWebhook(
      webhookRequest({
        event: "order.paid",
        order_id: order.providerOrderId,
        amount: order.exactAmount,
        utr: "   ",
        client_ref: order.orderId,
      }),
      deps(),
    );
    equal(missingUtr.status, 400);
    equal((await readJson<ErrorBody>(missingUtr)).error.code, "MISSING_UTR");
    equal((await orderRow(order.orderId))?.status, "PENDING");
  },
);

test(
  "status endpoint enforces ownership and checks the provider for the owner",
  { skip },
  async () => {
    const order = await createPendingOrder("pack_550");

    const unsigned = await handlePaymentStatus(statusRequest(order.orderId, null), deps());
    equal(unsigned.status, 401);

    const foreign = await handlePaymentStatus(statusRequest(order.orderId, "token-other"), deps());
    equal(foreign.status, 404);
    equal((await readJson<ErrorBody>(foreign)).error.code, "ORDER_NOT_FOUND");

    const owner = await handlePaymentStatus(statusRequest(order.orderId), deps());
    equal(owner.status, 200);
    const ownerBody = await readJson<StatusBody>(owner);
    equal(ownerBody.status, "PENDING");
    equal(ownerBody.coins, 550);
    ok(ownerBody.paymentUrl, "pending response returns launch data");
  },
);

test("status endpoint credits once when the provider reports PAID", { skip }, async () => {
  const order = await createPendingOrder("pack_550");
  const coinsBefore = await coinsOf(PLAYER);
  const txBefore = await coinPackTransactions(PLAYER);
  markProvider(order.orderId, "PAID", { utr: "UTRSTATUS0001" });

  const first = await handlePaymentStatus(statusRequest(order.orderId), deps());
  equal(first.status, 200);
  const firstBody = await readJson<StatusBody>(first);
  equal(firstBody.status, "PAID");
  equal(firstBody.coins, 550);
  ok(firstBody.creditedAt, "creditedAt is returned after credit");

  equal(await coinsOf(PLAYER), coinsBefore + 550);
  equal(await coinPackTransactions(PLAYER), txBefore + 1);

  const second = await handlePaymentStatus(statusRequest(order.orderId), deps());
  equal(second.status, 200);
  equal((await readJson<StatusBody>(second)).status, "PAID");
  equal(await coinsOf(PLAYER), coinsBefore + 550);
  equal(await coinPackTransactions(PLAYER), txBefore + 1);
});

test("status endpoint marks EXPIRED orders and tolerates provider outages", { skip }, async () => {
  const expiredOrder = await createPendingOrder("pack_100");
  markProvider(expiredOrder.orderId, "EXPIRED");
  const expired = await handlePaymentStatus(statusRequest(expiredOrder.orderId), deps());
  equal(expired.status, 200);
  equal((await readJson<StatusBody>(expired)).status, "EXPIRED");
  equal((await orderRow(expiredOrder.orderId))?.status, "EXPIRED");

  const pendingOrder = await createPendingOrder("pack_100");
  failProviderStatus = true;
  const duringOutage = await handlePaymentStatus(statusRequest(pendingOrder.orderId), deps());
  equal(duringOutage.status, 200);
  equal((await readJson<StatusBody>(duringOutage)).status, "PENDING");
});

test("concurrent webhook and status checks credit exactly once", { skip }, async () => {
  const order = await createPendingOrder("pack_100");
  const coinsBefore = await coinsOf(PLAYER);
  const txBefore = await coinPackTransactions(PLAYER);
  const utr = "UTRCONCURRENT01";
  markProvider(order.orderId, "PAID", { utr });

  const responses = await Promise.all([
    handlePaymentStatus(statusRequest(order.orderId), deps()),
    handlePaymentStatus(statusRequest(order.orderId), deps()),
    handleWebhook(
      webhookRequest({
        event: "order.paid",
        order_id: order.providerOrderId,
        amount: order.exactAmount,
        utr,
        client_ref: order.orderId,
      }),
      deps(),
    ),
  ]);
  for (const response of responses) {
    equal(response.status, 200);
  }

  equal(await coinsOf(PLAYER), coinsBefore + 100);
  equal(await coinPackTransactions(PLAYER), txBefore + 1);
  equal((await orderRow(order.orderId))?.status, "PAID");
});
