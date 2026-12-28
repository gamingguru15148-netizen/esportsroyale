import { after, before, test } from "node:test";
import { equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const PLAYER_A = "00000000-0000-4000-8000-000000000021";
const PLAYER_B = "00000000-0000-4000-8000-000000000022";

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
  dbName = `withdraw_test_${process.pid}_${Date.now()}`;
  admin = postgres(replaceDatabase(databaseUrl, "postgres"), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  db = postgres(replaceDatabase(databaseUrl, dbName), { max: 4, onnotice: () => {} });

  await db.unsafe(`
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create table public.profiles (
      id uuid primary key,
      banned boolean not null default false,
      coins integer not null default 0
    );
    create table public.app_settings (
      id integer primary key,
      min_withdraw integer not null default 30
    );
    insert into public.app_settings (id, min_withdraw) values (1, 30);

    create table public.withdrawals (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      amount integer not null,
      upi_id text not null,
      status text not null default 'pending',
      created_at timestamptz not null default now()
    );
    create table public.wallet_transactions (
      id bigserial primary key,
      user_id uuid not null,
      amount integer not null,
      type text not null
    );

    create function public.add_coins(_user_id uuid, _amount integer, _type text, _description text default '')
    returns void language sql as $$
      update public.profiles set coins = coins + _amount where id = _user_id;
      insert into public.wallet_transactions (user_id, amount, type) values (_user_id, _amount, _type);
    $$;
  `);

  await db.unsafe(
    readFileSync(resolve("drizzle/migrations/0026_withdraw_winnings_only.sql"), "utf8"),
  );

  await db`
    insert into public.profiles (id, coins)
    values (${PLAYER_A}::uuid, 600), (${PLAYER_B}::uuid, 350)
  `;
  await db`
    insert into public.wallet_transactions (user_id, amount, type) values
    (${PLAYER_A}::uuid, 500, 'deposit'),
    (${PLAYER_A}::uuid, 100, 'prize'),
    (${PLAYER_B}::uuid, 300, 'prize'),
    (${PLAYER_B}::uuid, -100, 'withdraw_hold'),
    (${PLAYER_B}::uuid, 100, 'withdraw_refund'),
    (${PLAYER_B}::uuid, 50, 'challenge_prize')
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

async function requestWithdrawal(userId: string, amount: number, upi: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ res: { ok: boolean; error?: string } }[]>`
    select public.request_withdrawal_atomic(${userId}::uuid, ${amount}::integer, ${upi}) as res
  `;
  return row.res;
}

async function winningsBalance(userId: string) {
  if (!db) throw new Error("test database not ready");
  const rows = await db.begin(async (tx) => {
    await tx`select set_config('request.jwt.claim.sub', ${userId}, false)`;
    return tx<{ balance: number }[]>`select public.my_winnings_balance() as balance`;
  });
  return rows[0].balance;
}

test("player can withdraw exactly their winnings", { skip }, async () => {
  const res = await requestWithdrawal(PLAYER_A, 100, "alpha@upi");
  equal(res.ok, true);
  if (!db) throw new Error("test database not ready");

  const [withdrawal] = await db<{ amount: number; status: string }[]>`
    select amount, status from public.withdrawals where user_id = ${PLAYER_A}::uuid
  `;
  equal(withdrawal.amount, 100);
  equal(withdrawal.status, "pending");

  const [hold] = await db<{ amount: number; type: string }[]>`
    select amount, type from public.wallet_transactions
    where user_id = ${PLAYER_A}::uuid and type = 'withdraw_hold'
  `;
  equal(Number(hold.amount), -100);

  const [profile] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${PLAYER_A}::uuid
  `;
  equal(profile.coins, 500);
});

test("deposited coins cannot be withdrawn once winnings are used", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  await db`update public.withdrawals set status = 'approved' where user_id = ${PLAYER_A}::uuid`;

  const res = await requestWithdrawal(PLAYER_A, 50, "alpha@upi");
  equal(res.ok, false);
  ok(res.error?.includes("only withdraw your winnings"), `unexpected error: ${res.error}`);

  const extra = await db<{ id: number }[]>`
    select id from public.withdrawals where user_id = ${PLAYER_A}::uuid and status = 'pending'
  `;
  equal(extra.length, 0);
});

test("minimum withdrawal is still enforced", { skip }, async () => {
  const res = await requestWithdrawal(PLAYER_B, 10, "bravo@upi");
  equal(res.ok, false);
  ok(res.error?.includes("Minimum withdrawal is 30"), `unexpected error: ${res.error}`);
});

test(
  "my_winnings_balance counts prizes, refunds and holds, per signed-in user",
  { skip },
  async () => {
    equal(await winningsBalance(PLAYER_A), 0);
    equal(await winningsBalance(PLAYER_B), 350);

    if (!db) throw new Error("test database not ready");
    let denied = false;
    try {
      await db.begin(async (tx) => {
        await tx`set local role anon`;
        await tx`select public.my_winnings_balance()`;
      });
    } catch {
      denied = true;
    }
    equal(denied, true, "my_winnings_balance is closed to anon");
  },
);
