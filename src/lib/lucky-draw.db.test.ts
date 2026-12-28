import { after, before, test } from "node:test";
import { equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const ADMIN = "00000000-0000-4000-8000-000000000031";
const PLAYER_A = "00000000-0000-4000-8000-000000000032";
const PLAYER_B = "00000000-0000-4000-8000-000000000033";
const PLAYER_C = "00000000-0000-4000-8000-000000000034";

function replaceDatabase(url: string, name: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

let dbName = "";
let admin: ReturnType<typeof postgres> | null = null;
let db: ReturnType<typeof postgres> | null = null;
const skip = !databaseUrl;

type RpcResult = {
  ok: boolean;
  error?: string;
  id?: string;
  winners?: number;
  coins?: number;
  entry_id?: string;
  fee?: number;
};

const PRIZES = [
  { name: "500 Royal Coins", description: "Credited to the winner's wallet", quantity: 1 },
  { name: "100 Royal Coins", description: "", quantity: 2 },
];

async function setupDatabase() {
  if (!databaseUrl) return;
  dbName = `lucky_draw_test_${process.pid}_${Date.now()}`;
  admin = postgres(replaceDatabase(databaseUrl, "postgres"), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  db = postgres(replaceDatabase(databaseUrl, dbName), { max: 4, onnotice: () => {} });

  await db.unsafe(`
    do $$ begin
      begin create role anon nologin; exception when duplicate_object then null; end;
      begin create role authenticated nologin; exception when duplicate_object then null; end;
      begin create role service_role nologin; exception when duplicate_object then null; end;
    end $$;

    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table auth.users (id uuid primary key);

    create type public.app_role as enum ('admin', 'user');
    create table public.admin_users (user_id uuid primary key references auth.users(id));
    create function public.has_role(_user_id uuid, _role public.app_role)
    returns boolean language sql stable security definer as $$
      select exists (select 1 from public.admin_users where user_id = _user_id) and _role = 'admin'
    $$;

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      coins integer not null default 0,
      banned boolean not null default false
    );
    create table public.wallet_transactions (
      id bigserial primary key,
      user_id uuid not null,
      amount integer not null,
      type text not null,
      description text
    );
    create function public.add_coins(_user_id uuid, _amount integer, _type text, _description text default '')
    returns void language plpgsql as $$
    begin
      update public.profiles set coins = coins + _amount where id = _user_id;
      if not found then raise exception 'Profile not found'; end if;
      insert into public.wallet_transactions (user_id, amount, type, description)
      values (_user_id, _amount, _type, _description);
    end $$;

    create table public.admin_audit_log (
      id bigserial primary key,
      admin_id uuid not null,
      action text not null,
      target_type text not null,
      target_id text not null,
      details jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
  `);

  await db.unsafe(readFileSync(resolve("drizzle/migrations/0028_lucky_draws.sql"), "utf8"));

  await db`
    insert into auth.users (id)
    values (${ADMIN}::uuid), (${PLAYER_A}::uuid), (${PLAYER_B}::uuid), (${PLAYER_C}::uuid)
  `;
  await db`insert into public.admin_users (user_id) values (${ADMIN}::uuid)`;
  await db`
    insert into public.profiles (id, coins)
    values
      (${ADMIN}::uuid, 0),
      (${PLAYER_A}::uuid, 1000),
      (${PLAYER_B}::uuid, 500),
      (${PLAYER_C}::uuid, 20)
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

async function saveDraw(
  adminId: string,
  title: string,
  fee: number,
  slots: number,
  prizes: postgres.JSONValue = PRIZES,
  drawId: string | null = null,
) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ res: RpcResult }[]>`
    select public.save_lucky_draw_atomic(
      ${adminId}::uuid, ${drawId}::uuid, ${title}::text, 'Test draw description'::text,
      ${fee}::integer, ${slots}::integer, ${db.json(prizes)}::jsonb
    ) as res
  `;
  return row.res;
}

async function joinDraw(userId: string, drawId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ res: RpcResult }[]>`
    select public.join_lucky_draw_atomic(${userId}::uuid, ${drawId}::uuid) as res
  `;
  return row.res;
}

async function setStatus(drawId: string, status: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ res: RpcResult }[]>`
    select public.set_lucky_draw_status_atomic(${ADMIN}::uuid, ${drawId}::uuid, ${status}::text) as res
  `;
  return row.res;
}

async function publishResults(drawId: string, videoUrl: string, winners: postgres.JSONValue) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ res: RpcResult }[]>`
    select public.publish_lucky_draw_results_atomic(
      ${ADMIN}::uuid, ${drawId}::uuid, ${videoUrl}::text, ${db.json(winners)}::jsonb
    ) as res
  `;
  return row.res;
}

async function deleteDraw(drawId: string, adminId = ADMIN) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ res: RpcResult }[]>`
    select public.delete_lucky_draw_atomic(${adminId}::uuid, ${drawId}::uuid) as res
  `;
  return row.res;
}

async function coinsOf(userId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${userId}::uuid
  `;
  return row.coins;
}

test(
  "admin creates a draw with custom fee, slots and prizes; bad input is rejected",
  { skip },
  async () => {
    const saved = await saveDraw(ADMIN, "Friday Coin Drop", 50, 50, PRIZES);
    equal(saved.ok, true);
    ok(saved.id);
    if (!db) throw new Error("test database not ready");

    const [draw] = await db`
    select title, entry_fee, total_slots, status from public.lucky_draws where id = ${saved.id!}::uuid
  `;
    equal(draw.title, "Friday Coin Drop");
    equal(draw.entry_fee, 50);
    equal(draw.total_slots, 50);
    equal(draw.status, "open");

    const prizes = await db`
    select name, quantity, position from public.lucky_draw_prizes
    where draw_id = ${saved.id!}::uuid order by position
  `;
    equal(prizes.length, 2);
    equal(prizes[0].name, "500 Royal Coins");
    equal(prizes[0].quantity, 1);
    equal(prizes[1].name, "100 Royal Coins");
    equal(prizes[1].quantity, 2);

    const notAdmin = await saveDraw(PLAYER_A, "Not allowed", 10, 10);
    equal(notAdmin.ok, false);
    ok(notAdmin.error?.includes("Only admins"));

    const noPrizes = await saveDraw(ADMIN, "No prizes", 10, 10, []);
    equal(noPrizes.ok, false);
    ok(noPrizes.error?.includes("between 1 and 20 prizes"));

    const badFee = await saveDraw(ADMIN, "Bad fee", 100001, 10);
    equal(badFee.ok, false);
    ok(badFee.error?.includes("Entry fee"));

    const badSlots = await saveDraw(ADMIN, "Bad slots", 10, 0);
    equal(badSlots.ok, false);
    ok(badSlots.error?.includes("Slots"));

    const updated = await saveDraw(
      ADMIN,
      "Friday Coin Drop — edited",
      30,
      40,
      [PRIZES[0]],
      saved.id,
    );
    equal(updated.ok, true);
    if (!db) throw new Error("test database not ready");
    const remaining = await db`
    select name from public.lucky_draw_prizes where draw_id = ${saved.id!}::uuid
  `;
    equal(remaining.length, 1);
    equal(remaining[0].name, "500 Royal Coins");
  },
);

test(
  "joining debits coins once, blocks duplicates and full draws, and skips failed charges",
  { skip },
  async () => {
    const draw = await saveDraw(ADMIN, "Two Seat Slots", 50, 2);
    const drawId = draw.id!;
    if (!db) throw new Error("test database not ready");

    const first = await joinDraw(PLAYER_A, drawId);
    equal(first.ok, true);
    equal(first.fee, 50);
    equal(first.coins, 950);
    equal(await coinsOf(PLAYER_A), 950);
    const [tx] = await db`
    select amount, type, description from public.wallet_transactions
    where user_id = ${PLAYER_A}::uuid and type = 'lucky_draw_entry'
  `;
    equal(tx.amount, -50);
    ok(tx.description.includes("Two Seat Slots"));

    const duplicate = await joinDraw(PLAYER_A, drawId);
    equal(duplicate.ok, false);
    ok(duplicate.error?.includes("already joined"));
    equal(await coinsOf(PLAYER_A), 950);
    const [{ count }] = await db`
    select count(*)::int as count from public.lucky_draw_entries where draw_id = ${drawId}::uuid
  `;
    equal(count, 1);

    const second = await joinDraw(PLAYER_B, drawId);
    equal(second.ok, true);
    equal(second.coins, 450);

    const full = await joinDraw(PLAYER_C, drawId);
    equal(full.ok, false);
    ok(full.error?.includes("full"));
    equal(await coinsOf(PLAYER_C), 20);

    const expensive = await saveDraw(ADMIN, "Too Pricey", 50, 5);
    const broke = await joinDraw(PLAYER_C, expensive.id!);
    equal(broke.ok, false);
    ok(broke.error?.includes("Not enough Royal Coins"));
    equal(await coinsOf(PLAYER_C), 20);
    const [{ count: failedEntries }] = await db`
    select count(*)::int as count from public.lucky_draw_entries where draw_id = ${expensive.id!}::uuid
  `;
    equal(failedEntries, 0);

    const free = await saveDraw(ADMIN, "Free Community Draw", 0, 3);
    const freeJoin = await joinDraw(PLAYER_C, free.id!);
    equal(freeJoin.ok, true);
    equal(freeJoin.fee, 0);
    equal(await coinsOf(PLAYER_C), 20);
  },
);

test(
  "closing entries and publishing results validates video, winners and prize limits",
  { skip },
  async () => {
    const draw = await saveDraw(ADMIN, "Result Night", 10, 5, [
      { name: "Golden Crate", description: "", quantity: 1 },
      { name: "Silver Crate", description: "", quantity: 2 },
    ]);
    const drawId = draw.id!;
    if (!db) throw new Error("test database not ready");

    const a = await joinDraw(PLAYER_A, drawId);
    const b = await joinDraw(PLAYER_B, drawId);
    const c = await joinDraw(PLAYER_C, drawId);
    equal(a.ok && b.ok && c.ok, true);

    const prices = await db`
    select id, name, quantity from public.lucky_draw_prizes
    where draw_id = ${drawId}::uuid order by position
  `;
    const golden = prices[0];
    const silver = prices[1];

    const beforeClose = await publishResults(drawId, "https://youtu.be/dQw4w9WgXcQ", [
      { entry_id: a.entry_id!, prize_id: golden.id },
    ]);
    equal(beforeClose.ok, false);
    ok(beforeClose.error?.includes("Close entries"));

    const closed = await setStatus(drawId, "closed");
    equal(closed.ok, true);
    const rejectedJoin = await joinDraw(
      PLAYER_A,
      (await saveDraw(ADMIN, "Closed Draw", 10, 5)).id!,
    );
    equal(rejectedJoin.ok, true, "control draw stays open for joins");

    const badVideo = await publishResults(drawId, "not-a-video", [
      { entry_id: a.entry_id!, prize_id: silver.id },
    ]);
    equal(badVideo.ok, false);
    ok(badVideo.error?.includes("video link"));

    const duplicateEntry = await publishResults(drawId, "https://youtu.be/dQw4w9WgXcQ", [
      { entry_id: a.entry_id!, prize_id: silver.id },
      { entry_id: a.entry_id!, prize_id: golden.id },
    ]);
    equal(duplicateEntry.ok, false);
    ok(duplicateEntry.error?.includes("cannot win twice"));

    const overLimit = await publishResults(drawId, "https://youtu.be/dQw4w9WgXcQ", [
      { entry_id: a.entry_id!, prize_id: golden.id },
      { entry_id: b.entry_id!, prize_id: golden.id },
    ]);
    equal(overLimit.ok, false);
    ok(overLimit.error?.includes("Golden Crate"));

    const badPrize = await publishResults(drawId, "https://youtu.be/dQw4w9WgXcQ", [
      { entry_id: a.entry_id!, prize_id: "00000000-0000-4000-8000-000000000999" },
    ]);
    equal(badPrize.ok, false);
    ok(badPrize.error?.includes("prize"));

    const notEntered = await publishResults(drawId, "https://youtu.be/dQw4w9WgXcQ", [
      { entry_id: "00000000-0000-4000-8000-000000000999", prize_id: golden.id },
    ]);
    equal(notEntered.ok, false);
    ok(notEntered.error?.includes("not entered"));

    const published = await publishResults(drawId, "https://www.youtube.com/shorts/abc123XYZ_-", [
      { entry_id: a.entry_id!, prize_id: golden.id },
      { entry_id: b.entry_id!, prize_id: silver.id },
    ]);
    equal(published.ok, true);
    equal(published.winners, 2);

    const [completed] = await db`
    select status, result_video_url from public.lucky_draws where id = ${drawId}::uuid
  `;
    equal(completed.status, "completed");
    equal(completed.result_video_url, "https://www.youtube.com/shorts/abc123XYZ_-");
    const winners = await db`
    select rank, user_id, prize_name from public.lucky_draw_winners
    where draw_id = ${drawId}::uuid order by rank
  `;
    equal(winners.length, 2);
    equal(winners[0].rank, 1);
    equal(winners[0].user_id, PLAYER_A);
    equal(winners[0].prize_name, "Golden Crate");
    equal(winners[1].rank, 2);
    equal(winners[1].user_id, PLAYER_B);
    equal(winners[1].prize_name, "Silver Crate");

    const republished = await publishResults(drawId, "https://cdn.example.com/reveal.mp4", [
      { entry_id: c.entry_id!, prize_id: golden.id },
    ]);
    equal(republished.ok, true);
    const replaced = await db`
    select rank, user_id, prize_name from public.lucky_draw_winners
    where draw_id = ${drawId}::uuid order by rank
  `;
    equal(replaced.length, 1);
    equal(replaced[0].user_id, PLAYER_C);
    equal(replaced[0].prize_name, "Golden Crate");

    const editAfterComplete = await saveDraw(ADMIN, "Changed", 10, 5, PRIZES, drawId);
    equal(editAfterComplete.ok, false);
    ok(editAfterComplete.error?.includes("Results are already published"));

    const reopen = await setStatus(drawId, "open");
    equal(reopen.ok, false);
    ok(reopen.error?.includes("Results are already published"));

    const joinCompleted = await joinDraw(PLAYER_A, drawId);
    equal(joinCompleted.ok, false);
    ok(joinCompleted.error?.includes("already announced results"));
    equal(await coinsOf(PLAYER_C), 10);
  },
);

test(
  "draws with entries cannot be deleted, empty draws can, and RLS limits entry reads",
  { skip },
  async () => {
    const empty = await saveDraw(ADMIN, "Empty Draw", 10, 5);
    const removed = await deleteDraw(empty.id!);
    equal(removed.ok, true);
    if (!db) throw new Error("test database not ready");
    const gone = await db`select id from public.lucky_draws where id = ${empty.id!}::uuid`;
    equal(gone.length, 0);

    const played = await saveDraw(ADMIN, "Played Draw", 10, 5);
    const drawId = played.id!;
    await joinDraw(PLAYER_A, drawId);
    await joinDraw(PLAYER_B, drawId);

    const blocked = await deleteDraw(drawId);
    equal(blocked.ok, false);
    ok(blocked.error?.includes("already has entries"));

    const nonAdminDelete = await deleteDraw(drawId, PLAYER_A);
    equal(nonAdminDelete.ok, false);

    const visibleToB = await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claim.sub', ${PLAYER_B}, true)`;
      await tx`set local role authenticated`;
      return tx<{ user_id: string }[]>`
      select user_id from public.lucky_draw_entries where draw_id = ${drawId}::uuid
    `;
    });
    equal(visibleToB.length, 1);
    equal(visibleToB[0].user_id, PLAYER_B);

    let anonDenied = false;
    try {
      await db.begin(async (tx) => {
        await tx`set local role anon`;
        await tx`select id from public.lucky_draws limit 1`;
      });
    } catch {
      anonDenied = true;
    }
    equal(anonDenied, true, "anonymous users cannot read lucky draws");
  },
);
