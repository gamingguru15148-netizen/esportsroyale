import { after, before, test } from "node:test";
import { equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const PLAYER = "00000000-0000-4000-8000-000000000031";

function replaceDatabase(url: string, name: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

let dbName = "";
let admin: ReturnType<typeof postgres> | null = null;
let db: ReturnType<typeof postgres> | null = null;
const skip = !databaseUrl;

const migration = readFileSync(resolve("drizzle/migrations/0029_deposit_screenshots.sql"), "utf8");

before(async () => {
  if (!databaseUrl) return;
  dbName = `deposit_screenshot_test_${process.pid}_${Date.now()}`;
  admin = postgres(replaceDatabase(databaseUrl, "postgres"), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  db = postgres(replaceDatabase(databaseUrl, dbName), { max: 4, onnotice: () => {} });

  await db.unsafe(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then
        create role authenticated;
      end if;
    end $$;

    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function public.has_role(_user_id uuid, _role text) returns boolean language sql stable as $$
      select false
    $$;

    create table public.deposits (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      amount integer not null,
      utr text,
      method text not null default 'upi',
      status text not null default 'pending',
      spacepay_amount_paise integer,
      created_at timestamptz not null default now()
    );

    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text,
      name text
    );
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
    $$;
    create function storage.extension(name text) returns text language sql immutable as $$
      select lower(split_part(name, '.', 2))
    $$;
  `);

  await db.unsafe(migration);
});

after(async () => {
  if (db) await db.end({ timeout: 5 });
  if (admin && dbName) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end({ timeout: 5 });
  }
});

test(
  "migration creates screenshot column, private bucket and four storage policies",
  { skip },
  async () => {
    if (!db) throw new Error("test database not ready");
    const [col] = await db`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'deposits' and column_name = 'screenshot_path'
  `;
    ok(col, "screenshot_path column exists");

    const [bucket] = await db<{ public: boolean; file_size_limit: string }[]>`
    select public, file_size_limit from storage.buckets where id = 'deposit-screenshots'
  `;
    equal(bucket.public, false);
    equal(Number(bucket.file_size_limit), 5 * 1024 * 1024);

    const [count] = await db<{ n: number }[]>`
    select count(*)::int as n from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname like 'deposit screenshots%'
  `;
    equal(count.n, 4);
  },
);

test("manual UPI deposits require a screenshot or legacy UTR", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  await db`
    insert into public.deposits (user_id, amount, screenshot_path)
    values (${PLAYER}::uuid, 50, ${`${PLAYER}/1.png`})
  `;
  await db`
    insert into public.deposits (user_id, amount, utr)
    values (${PLAYER}::uuid, 30, '123456789012')
  `;
  let failed = false;
  try {
    await db`insert into public.deposits (user_id, amount) values (${PLAYER}::uuid, 10)`;
  } catch {
    failed = true;
  }
  ok(failed, "UPI deposit without screenshot or UTR is rejected");
});

test("spacepay deposits still require at least 100 paise", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  await db`
    insert into public.deposits (user_id, amount, method, spacepay_amount_paise)
    values (${PLAYER}::uuid, 10, 'spacepay', 100)
  `;
  let failed = false;
  try {
    await db`
      insert into public.deposits (user_id, amount, method, spacepay_amount_paise)
      values (${PLAYER}::uuid, 10, 'spacepay', 50)
    `;
  } catch {
    failed = true;
  }
  ok(failed, "spacepay deposit under 100 paise is rejected");
});

test("migration can be rerun safely", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  await db.unsafe(migration);
  const [count] = await db<{ n: number }[]>`
    select count(*)::int as n from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname like 'deposit screenshots%'
  `;
  equal(count.n, 4);
});
