import { after, before, test } from "node:test";
import { equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const PLAYER = "00000000-0000-4000-8000-000000000031";
const ADMIN_ID = "00000000-0000-4000-8000-000000000032";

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
  dbName = `topup_offers_test_${process.pid}_${Date.now()}`;
  admin = postgres(replaceDatabase(databaseUrl, "postgres"), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  db = postgres(replaceDatabase(databaseUrl, dbName), { max: 4, onnotice: () => {} });

  await db.unsafe(`
    create schema auth;
    create table public.profiles (
      id uuid primary key,
      banned boolean not null default false,
      coins integer not null default 0,
      has_deposited boolean not null default false
    );
    create table public.app_settings (
      id integer primary key,
      rupees_per_coin numeric not null default 1
    );
    insert into public.app_settings (id, rupees_per_coin) values (1, 1);
    create table public.deposits (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      amount integer not null,
      utr text,
      method text not null default 'upi',
      status text not null default 'pending',
      reviewed_at timestamptz,
      created_at timestamptz not null default now(),
      spacepay_amount_paise integer,
      spacepay_payment_id text
    );
    create table public.wallet_transactions (
      id bigserial primary key,
      user_id uuid not null,
      amount integer not null,
      type text not null,
      description text not null default ''
    );
    create table public.admin_audit_log (
      id bigserial primary key,
      admin_id uuid,
      action text not null,
      target_type text,
      target_id text,
      details jsonb
    );
    create function public.has_role(_user_id uuid, _role text) returns boolean language sql stable as $$
      select _role = 'admin' and _user_id = '${ADMIN_ID}'::uuid
    $$;
    create function public.process_referral_on_deposit(_user_id uuid, _amount integer) returns text language sql as $$
      select 'none'
    $$;
    create function public.add_coins(_user_id uuid, _amount integer, _type text, _description text default '')
    returns void language sql as $$
      update public.profiles set coins = coins + _amount where id = _user_id;
      insert into public.wallet_transactions (user_id, amount, type, description)
      values (_user_id, _amount, _type, _description);
    $$;
    insert into public.profiles (id, coins) values ('${PLAYER}'::uuid, 0);
  `);

  await db.unsafe(readFileSync(resolve("drizzle/migrations/0027_topup_offers.sql"), "utf8"));
}

before(setupDatabase);

after(async () => {
  if (db) await db.end({ timeout: 5 });
  if (admin && dbName) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end({ timeout: 5 });
  }
});

test("only active offers are visible to regular users", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const [activeOffer] = await db<{ id: string }[]>`
    insert into public.topup_offers (topup_amount, bonus_coins, active)
    values (50, 5, true) returning id
  `;
  await db`
    insert into public.topup_offers (topup_amount, bonus_coins, active)
    values (100, 20, false)
  `;

  const rows = await db.begin(async (tx) => {
    await tx`set local role anon`;
    return tx<{ topup_amount: number; bonus_coins: number }[]>`
      select topup_amount, bonus_coins from public.topup_offers order by topup_amount
    `;
  });
  equal(rows.length, 1);
  equal(rows[0].topup_amount, 50);
  equal(rows[0].bonus_coins, 5);
  ok(activeOffer.id, "offer id should be returned");
});

test("approved deposit with an applied offer credits base coins plus bonus", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const [offer] = await db<{ id: string }[]>`
    select id from public.topup_offers where active = true limit 1
  `;
  const [deposit] = await db<{ id: string }[]>`
    insert into public.deposits (user_id, amount, utr, method, topup_offer_id, bonus_coins)
    values (${PLAYER}::uuid, 50, 'UTR-OFFER-1', 'upi', ${offer.id}::uuid, 5)
    returning id
  `;

  const [result] = await db<{ res: { ok: boolean; coins?: number; bonus?: number } }[]>`
    select public.review_deposit_atomic(${deposit.id}::uuid, ${ADMIN_ID}::uuid, true) as res
  `;
  equal(result.res.ok, true);
  equal(result.res.coins, 55);
  equal(result.res.bonus, 5);

  const [profile] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${PLAYER}::uuid
  `;
  equal(profile.coins, 55);

  const txns = await db<{ amount: number; type: string }[]>`
    select amount, type from public.wallet_transactions
    where user_id = ${PLAYER}::uuid order by id
  `;
  equal(txns.length, 2);
  equal(txns[0].amount, 50);
  equal(txns[0].type, "deposit");
  equal(txns[1].amount, 5);
  equal(txns[1].type, "deposit_bonus");
});

test("SpacePay confirmation credits the offer bonus once", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const [offer] = await db<{ id: string }[]>`
    select id from public.topup_offers where active = true limit 1
  `;
  const [deposit] = await db<{ id: string }[]>`
    insert into public.deposits (user_id, amount, method, spacepay_amount_paise, topup_offer_id, bonus_coins)
    values (${PLAYER}::uuid, 100, 'spacepay', 10000, ${offer.id}::uuid, 20)
    returning id
  `;

  const [result] = await db<{ res: { ok: boolean; coins?: number; bonus?: number } }[]>`
    select public.confirm_spacepay_deposit(${deposit.id}::uuid, 'PAY-OFFER-1', 10000) as res
  `;
  equal(result.res.ok, true);
  equal(result.res.coins, 120);
  equal(result.res.bonus, 20);

  const [again] = await db<{ res: { ok: boolean; already?: boolean } }[]>`
    select public.confirm_spacepay_deposit(${deposit.id}::uuid, 'PAY-OFFER-1', 10000) as res
  `;
  equal(again.res.ok, true);
  equal(again.res.already, true);

  const [profile] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${PLAYER}::uuid
  `;
  equal(profile.coins, 175);
});

test("a rejected deposit never credits the offer bonus", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const [offer] = await db<{ id: string }[]>`
    select id from public.topup_offers where active = true limit 1
  `;
  const [deposit] = await db<{ id: string }[]>`
    insert into public.deposits (user_id, amount, utr, method, topup_offer_id, bonus_coins)
    values (${PLAYER}::uuid, 50, 'UTR-OFFER-2', 'upi', ${offer.id}::uuid, 5)
    returning id
  `;

  const [result] = await db<{ res: { ok: boolean } }[]>`
    select public.review_deposit_atomic(${deposit.id}::uuid, ${ADMIN_ID}::uuid, false) as res
  `;
  equal(result.res.ok, true);

  const [profile] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${PLAYER}::uuid
  `;
  equal(profile.coins, 175);
});
