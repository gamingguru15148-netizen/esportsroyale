import { after, before, test } from "node:test";
import { equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const PLAYER_A = "00000000-0000-4000-8000-000000000011";
const PLAYER_B = "00000000-0000-4000-8000-000000000012";

function replaceDatabase(url: string, name: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

let dbName = "";
let admin: ReturnType<typeof postgres> | null = null;
let db: ReturnType<typeof postgres> | null = null;
const skip = !databaseUrl;

async function setupDatabase() {
  if (!databaseUrl) return;
  dbName = `spacepay_test_${process.pid}_${Date.now()}`;
  admin = postgres(replaceDatabase(databaseUrl, "postgres"), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  db = postgres(replaceDatabase(databaseUrl, dbName), { max: 4, onnotice: () => {} });

  await db.unsafe(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;
    grant usage on schema public to anon, authenticated, service_role;

    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      username text,
      has_deposited boolean not null default false
    );
    create table public.app_settings (
      id integer primary key,
      rupees_per_coin numeric not null default 1,
      min_deposit integer not null default 10
    );
    insert into public.app_settings (id, rupees_per_coin, min_deposit) values (1, 2, 10);

    create table public.deposits (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      amount integer not null,
      utr text not null,
      status text not null default 'pending',
      created_at timestamptz not null default now(),
      reviewed_at timestamptz
    );
    create table public.wallet_transactions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      amount bigint not null,
      type text not null,
      description text
    );
    create table public.admin_audit_log (
      id uuid primary key default gen_random_uuid(),
      admin_id uuid not null references auth.users(id),
      action text not null,
      target_type text not null,
      target_id text not null,
      details jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );

    create function public.add_coins(_user_id uuid, _amount integer, _type text, _description text)
    returns integer language plpgsql security definer as $$
    declare new_balance integer;
    begin
      insert into public.wallet_transactions (user_id, amount, type, description)
      values (_user_id, _amount, _type, _description);
      select coalesce(sum(amount), 0)::integer into new_balance from public.wallet_transactions where user_id = _user_id;
      return new_balance;
    end; $$;

    create function public.process_referral_on_deposit(_user_id uuid, _coins integer)
    returns text language sql as $$ select 'none'::text $$;
  `);

  await db.unsafe(
    readFileSync(resolve("supabase/migrations/20261231120000_spacepay_payments.sql"), "utf8"),
  );
  await db.unsafe(
    readFileSync(resolve("supabase/migrations/20261231130000_spacepay_upi_inr.sql"), "utf8"),
  );

  await db`
    insert into auth.users (id) values (${PLAYER_A}::uuid), (${PLAYER_B}::uuid)
  `;
  await db`
    insert into public.profiles (id, username) values (${PLAYER_A}::uuid, 'alpha'), (${PLAYER_B}::uuid, 'bravo')
  `;
}

before(setupDatabase);

after(async () => {
  if (db) await db.end({ timeout: 5 });
  if (admin && dbName) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end({ timeout: 5 });
  }
});

async function insertSpacePayDeposit(amount: number, paise: number, paymentId: string | null) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ id: string }[]>`
    insert into public.deposits (user_id, amount, utr, method, spacepay_amount_paise, spacepay_payment_id)
    values (${PLAYER_A}::uuid, ${amount}, null, 'spacepay', ${paise}, ${paymentId})
    returning id
  `;
  return row.id;
}

async function confirm(depositId: string, paymentId: string, paidPaise: number | null) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<
    { res: { ok: boolean; error?: string; status?: string; coins?: number; already?: boolean } }[]
  >`
    select public.confirm_spacepay_deposit(${depositId}::uuid, ${paymentId}, ${paidPaise}::integer) as res
  `;
  return row.res;
}

test("migration moves deposits to INR paise and enforces minimums", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const columns = await db<{ column_name: string }[]>`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'deposits'
  `;
  const names = columns.map((c) => c.column_name);
  ok(names.includes("spacepay_amount_paise"), "deposits tracks spacepay paise");
  equal(names.includes("spacepay_amount_cents"), false, "old USD cents column is dropped");

  let rejected = false;
  try {
    await db`
      insert into public.deposits (user_id, amount, utr) values (${PLAYER_A}::uuid, 100, null)
    `;
  } catch {
    rejected = true;
  }
  equal(rejected, true, "UPI deposit still requires UTR");

  for (const paise of [null, 99]) {
    let failed = false;
    try {
      await db`
        insert into public.deposits (user_id, amount, utr, method, spacepay_amount_paise)
        values (${PLAYER_A}::uuid, 100, null, 'spacepay', ${paise})
      `;
    } catch {
      failed = true;
    }
    equal(failed, true, `SpacePay deposit with ${paise} paise should be rejected`);
  }

  const [minOk] = await db<{ id: string }[]>`
    insert into public.deposits (user_id, amount, utr, method, spacepay_amount_paise)
    values (${PLAYER_A}::uuid, 1, null, 'spacepay', 100)
    returning id
  `;
  ok(minOk.id, "₹1 SpacePay deposit is accepted");
});

test(
  "confirming a SpacePay deposit credits coins once and records an audit row",
  { skip },
  async () => {
    const depositId = await insertSpacePayDeposit(400, 40000, "pay_ok");
    if (!db) throw new Error("test database not ready");

    const wrongPayment = await confirm(depositId, "pay_other", 40000);
    equal(wrongPayment.ok, false);

    const underpaid = await confirm(depositId, "pay_ok", 39999);
    equal(underpaid.ok, false);

    const first = await confirm(depositId, "pay_ok", 40000);
    equal(first.ok, true);
    equal(first.status, "approved");
    equal(first.coins, 200);

    const again = await confirm(depositId, "pay_ok", 40000);
    equal(again.ok, true);
    equal(again.already, true);
    equal(again.coins, 0);

    const [deposit] = await db<{ status: string; amount: number }[]>`
    select status, amount from public.deposits where id = ${depositId}::uuid
  `;
    equal(deposit.status, "approved");

    const [profile] = await db<{ has_deposited: boolean }[]>`
    select has_deposited from public.profiles where id = ${PLAYER_A}::uuid
  `;
    equal(profile.has_deposited, true);

    const txns = await db<{ amount: bigint; type: string }[]>`
    select amount, type from public.wallet_transactions where user_id = ${PLAYER_A}::uuid
  `;
    equal(txns.length, 1);
    equal(Number(txns[0].amount), 200);
    equal(txns[0].type, "deposit");

    const audit = await db<
      {
        admin_id: string | null;
        action: string;
        details: { gateway: string; payment_id: string };
      }[]
    >`
    select admin_id, action, details from public.admin_audit_log where target_id = ${depositId}
  `;
    equal(audit.length, 1);
    equal(audit[0].admin_id, null);
    equal(audit[0].action, "deposit_approved");
    equal(audit[0].details.gateway, "spacepay");
    equal(audit[0].details.payment_id, "pay_ok");
  },
);

test("failed SpacePay payments mark the deposit rejected without crediting", { skip }, async () => {
  const depositId = await insertSpacePayDeposit(400, 40000, "pay_fail");
  if (!db) throw new Error("test database not ready");

  const [failed] = await db<{ res: { ok: boolean; status?: string } }[]>`
    select public.fail_spacepay_deposit(${depositId}::uuid, 'pay_fail', 'TXN_FAILURE') as res
  `;
  equal(failed.res.ok, true);
  equal(failed.res.status, "rejected");

  const late = await confirm(depositId, "pay_fail", 40000);
  equal(late.ok, true);
  equal(late.already, true);
  equal(late.coins, 0);

  const txns = await db`select * from public.wallet_transactions where user_id = ${PLAYER_B}::uuid`;
  equal(txns.length, 0);

  const [badStatus] = await db<{ res: { ok: boolean } }[]>`
    select public.fail_spacepay_deposit(${depositId}::uuid, 'pay_fail', 'completed') as res
  `;
  equal(badStatus.res.ok, false);
});

test("RPCs reject UPI deposits and are not executable by signed-in users", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const [upi] = await db<{ id: string }[]>`
    insert into public.deposits (user_id, amount, utr, method) values (${PLAYER_A}::uuid, 100, '123456789012', 'upi')
    returning id
  `;
  const result = await confirm(upi.id, "pay_x", 40000);
  equal(result.ok, false);

  let denied = false;
  try {
    await db.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select public.confirm_spacepay_deposit(${upi.id}::uuid, 'pay_x', 40000)`;
    });
  } catch {
    denied = true;
  }
  equal(denied, true);
  ok(db);
});
