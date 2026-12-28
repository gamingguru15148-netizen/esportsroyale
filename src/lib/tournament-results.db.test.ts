import { after, before, test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const skip = !databaseUrl;

let admin: ReturnType<typeof postgres> | null = null;
let db: ReturnType<typeof postgres> | null = null;
let dbName = "";

function replaceDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

async function setupDatabase() {
  if (!databaseUrl) return;
  dbName = `tournament_results_test_${process.pid}_${Date.now()}`;
  admin = postgres(replaceDatabase(databaseUrl, "postgres"), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  db = postgres(replaceDatabase(databaseUrl, dbName), { max: 4, onnotice: () => {} });

  await db.unsafe(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;

    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid());

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      username text not null unique,
      email text not null,
      coins integer not null default 0,
      banned boolean not null default false,
      has_deposited boolean not null default false,
      created_at timestamptz not null default now()
    );

    create table public.wallet_transactions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      type text not null,
      amount integer not null,
      description text,
      created_at timestamptz not null default now()
    );

    create table public.user_roles (
      user_id uuid not null references auth.users(id) on delete cascade,
      role text not null,
      primary key (user_id, role)
    );

    create or replace function public.has_role(_user_id uuid, _role text)
    returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.user_roles where user_id = _user_id and role = _role);
    $$;

    create or replace function public.add_coins(
      _user_id uuid, _amount integer, _type text, _description text
    ) returns integer language plpgsql security definer set search_path = public as $$
    declare new_balance integer;
    begin
      update public.profiles set coins = coins + _amount where id = _user_id returning coins into new_balance;
      if new_balance is null then raise exception 'Profile not found'; end if;
      if new_balance < 0 then raise exception 'Insufficient balance'; end if;
      insert into public.wallet_transactions (user_id, type, amount, description)
        values (_user_id, _type, _amount, _description);
      return new_balance;
    end; $$;

    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      title text not null,
      body text not null,
      kind text,
      dedupe_key text unique,
      created_at timestamptz not null default now()
    );

    create or replace function public.notify(
      _user_id uuid, _title text, _body text, _kind text, _dedupe_key text
    ) returns void language sql security definer set search_path = public as $$
      insert into public.notifications (user_id, title, body, kind, dedupe_key)
      values (_user_id, _title, _body, _kind, _dedupe_key)
      on conflict (dedupe_key) do nothing;
    $$;

    create table public.tournaments (
      id uuid primary key default gen_random_uuid(),
      title text not null,
      team_mode text not null default 'solo',
      match_type text not null default 'per_kill',
      per_kill integer not null default 0,
      survival_payouts jsonb not null default '[]'::jsonb,
      custom_description text,
      status text not null default 'upcoming',
      start_time timestamptz not null default now(),
      prizes_paid_at timestamptz,
      total_slots integer not null default 20,
      entry_fee integer not null default 0
    );

    create table public.tournament_entries (
      id uuid primary key default gen_random_uuid(),
      tournament_id uuid not null references public.tournaments(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      ingame_name text not null,
      game_uid text,
      placement integer,
      kills integer not null default 0,
      coins_won integer not null default 0,
      result_recorded boolean not null default false,
      joined_at timestamptz not null default now()
    );

    create table public.result_submissions (
      id uuid primary key default gen_random_uuid(),
      tournament_id uuid not null references public.tournaments(id) on delete cascade,
      status text not null default 'pending'
    );

    create table public.admin_audit_log (
      id uuid primary key default gen_random_uuid(),
      admin_id uuid not null,
      action text not null,
      target_type text,
      target_id text,
      details jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );

    create table public.app_settings (
      id integer primary key default 1,
      rupees_per_coin numeric not null default 1
    );
    insert into public.app_settings (id, rupees_per_coin) values (1, 1);

    create table public.deposits (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      amount integer not null,
      utr text not null,
      status text not null default 'pending',
      created_at timestamptz not null default now(),
      reviewed_at timestamptz
    );

    create table public.withdrawals (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      amount integer not null,
      upi_id text not null,
      status text not null default 'pending',
      created_at timestamptz not null default now(),
      reviewed_at timestamptz
    );

    create table public.tasks (
      id uuid primary key default gen_random_uuid(),
      title text not null,
      reward_coins integer not null default 0
    );

    create table public.task_submissions (
      id uuid primary key default gen_random_uuid(),
      task_id uuid not null references public.tasks(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      proof text,
      status text not null default 'pending',
      created_at timestamptz not null default now(),
      reviewed_at timestamptz
    );

    create or replace function public.process_referral_on_deposit(
      _user_id uuid, _amount integer
    ) returns text language sql security definer set search_path = public as $$
      select 'none'::text;
    $$;
  `);

  await db.unsafe(
    readFileSync(resolve("supabase/migrations/20261222180000_tournament_results.sql"), "utf8"),
  );
  await db.unsafe(
    readFileSync(resolve("supabase/migrations/20261222190000_admin_review_atomic.sql"), "utf8"),
  );
}

async function createUser(username: string, isAdmin = false) {
  if (!db) throw new Error("test database not ready");
  const [user] = await db<{ id: string }[]>`insert into auth.users default values returning id`;
  await db`
    insert into public.profiles (id, username, email, coins)
    values (${user.id}::uuid, ${username}, ${`${username}@test.local`}, 0)
  `;
  if (isAdmin) {
    await db`insert into public.user_roles (user_id, role) values (${user.id}::uuid, 'admin')`;
  }
  return user.id;
}

async function createTournament(
  matchType: string,
  opts: { perKill?: number; payouts?: Array<{ rank: number; prize: number }>; userIds: string[] },
) {
  if (!db) throw new Error("test database not ready");
  const [tournament] = await db<{ id: string }[]>`
    insert into public.tournaments (title, match_type, per_kill, survival_payouts)
    values (${`${matchType} cup`}, ${matchType}, ${opts.perKill ?? 0}, ${db.json(opts.payouts ?? [])})
    returning id
  `;
  const entries: string[] = [];
  for (const [index, userId] of opts.userIds.entries()) {
    const [entry] = await db<{ id: string }[]>`
      insert into public.tournament_entries (tournament_id, user_id, ingame_name)
      values (${tournament.id}::uuid, ${userId}::uuid, ${`Player ${index + 1}`})
      returning id
    `;
    entries.push(entry.id);
  }
  return { tournamentId: tournament.id, entries };
}

async function saveResults(
  tournamentId: string,
  adminId: string,
  results: Array<{ entryId: string; kills: number; booyah: boolean }>,
  key: string,
) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ r: Record<string, unknown> }[]>`
    select public.save_tournament_results_atomic(
      ${tournamentId}::uuid, ${adminId}::uuid, ${db.json(results)}, ${key}::uuid
    ) as r
  `;
  return row.r;
}

async function publishPrizes(tournamentId: string, adminId: string, key: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ r: Record<string, unknown> }[]>`
    select public.publish_tournament_prizes_atomic(
      ${tournamentId}::uuid, ${adminId}::uuid, ${key}::uuid
    ) as r
  `;
  return row.r;
}

async function stats(userId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<
    { total_points: number; total_wins: number; total_kills: number; total_booyahs: number }[]
  >`select total_points, total_wins, total_kills, total_booyahs from public.player_stats where user_id = ${userId}::uuid`;
  return row;
}

async function entry(entryId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<
    {
      kills: number;
      booyah: boolean;
      points: number;
      coins_won: number;
      result_version: number;
      prize_paid_at: string | null;
      placement: number | null;
    }[]
  >`select kills, booyah, points, coins_won, result_version, prize_paid_at, placement
    from public.tournament_entries where id = ${entryId}::uuid`;
  return row;
}

before(async () => {
  if (!skip) await setupDatabase();
});

after(async () => {
  if (db) await db.end();
  if (admin) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  }
});

test(
  "results save updates leaderboard, validates access, audits and is idempotent",
  { skip },
  async () => {
    const adminId = await createUser("admin_results", true);
    const playerA = await createUser("player_a");
    const playerB = await createUser("player_b");
    const { tournamentId, entries } = await createTournament("per_kill", {
      perKill: 10,
      userIds: [playerA, playerB],
    });

    const denied = await saveResults(
      tournamentId,
      playerA,
      [
        { entryId: entries[0], kills: 1, booyah: false },
        { entryId: entries[1], kills: 1, booyah: false },
      ],
      "11111111-1111-4111-8111-111111111111",
    );
    equal(denied.ok, false);

    const key = "22222222-2222-4222-8222-222222222222";
    const saved = await saveResults(
      tournamentId,
      adminId,
      [
        { entryId: entries[0], kills: 3, booyah: true },
        { entryId: entries[1], kills: 1, booyah: false },
      ],
      key,
    );
    equal(saved.ok, true, JSON.stringify(saved));
    equal(saved.saved, 2);

    deepEqual(await stats(playerA), {
      total_points: 13,
      total_wins: 1,
      total_kills: 3,
      total_booyahs: 1,
    });
    deepEqual(await stats(playerB), {
      total_points: 1,
      total_wins: 0,
      total_kills: 1,
      total_booyahs: 0,
    });
    equal((await entry(entries[0])).coins_won, 30);

    const duplicate = await saveResults(
      tournamentId,
      adminId,
      [
        { entryId: entries[0], kills: 3, booyah: true },
        { entryId: entries[1], kills: 1, booyah: false },
      ],
      key,
    );
    equal(duplicate.duplicate, true);
    deepEqual(await stats(playerA), {
      total_points: 13,
      total_wins: 1,
      total_kills: 3,
      total_booyahs: 1,
    });

    if (!db) throw new Error("test database not ready");
    const [{ count }] = await db<{ count: number }[]>`
    select count(*)::int as count from public.admin_audit_log
    where target_id = ${tournamentId} and action = 'tournament_results_saved'
  `;
    equal(count, 1);
  },
);

test(
  "corrections update stats without double payouts and payout is idempotent",
  { skip },
  async () => {
    const adminId = await createUser("admin_payout", true);
    const playerA = await createUser("payout_a");
    const playerB = await createUser("payout_b");
    const { tournamentId, entries } = await createTournament("per_kill", {
      perKill: 10,
      userIds: [playerA, playerB],
    });

    await saveResults(
      tournamentId,
      adminId,
      [
        { entryId: entries[0], kills: 3, booyah: true },
        { entryId: entries[1], kills: 1, booyah: false },
      ],
      "33333333-3333-4333-8333-333333333333",
    );

    const corrected = await saveResults(
      tournamentId,
      adminId,
      [
        { entryId: entries[0], kills: 2, booyah: true },
        { entryId: entries[1], kills: 1, booyah: false },
      ],
      "44444444-4444-4444-8444-444444444444",
    );
    equal(corrected.corrected, true);
    deepEqual(await stats(playerA), {
      total_points: 12,
      total_wins: 1,
      total_kills: 2,
      total_booyahs: 1,
    });
    equal((await entry(entries[0])).coins_won, 20);

    const payoutKey = "55555555-5555-4555-8555-555555555555";
    const paid = await publishPrizes(tournamentId, adminId, payoutKey);
    equal(paid.ok, true);
    equal(paid.total, 30);
    equal(paid.winners, 2);

    if (!db) throw new Error("test database not ready");
    const [{ coins: coinsA }] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${playerA}::uuid`;
    equal(coinsA, 20);

    const retry = await publishPrizes(tournamentId, adminId, payoutKey);
    equal(retry.duplicate, true);
    const newKeyRetry = await publishPrizes(
      tournamentId,
      adminId,
      "66666666-6666-4666-8666-666666666666",
    );
    equal(newKeyRetry.ok, true);
    equal(newKeyRetry.duplicate, true);

    const afterPayout = await saveResults(
      tournamentId,
      adminId,
      [
        { entryId: entries[0], kills: 4, booyah: false },
        { entryId: entries[1], kills: 1, booyah: false },
      ],
      "77777777-7777-4777-8777-777777777777",
    );
    equal(afterPayout.ok, true);
    equal(afterPayout.prizes_locked, true);
    deepEqual(await stats(playerA), {
      total_points: 4,
      total_wins: 0,
      total_kills: 4,
      total_booyahs: 0,
    });
    const lockedEntry = await entry(entries[0]);
    equal(lockedEntry.coins_won, 20);
    ok(lockedEntry.prize_paid_at);

    const [{ coins: coinsAAfter }] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${playerA}::uuid`;
    equal(coinsAAfter, 20);
    const [{ count: payoutCount }] = await db<{ count: number }[]>`
    select count(*)::int as count from public.tournament_prize_payouts where tournament_id = ${tournamentId}`;
    equal(payoutCount, 2);
    const [{ count: auditCount }] = await db<{ count: number }[]>`
    select count(*)::int as count from public.admin_audit_log
    where target_id = ${tournamentId} and action = 'tournament_results_corrected'`;
    equal(auditCount, 2);
  },
);

test(
  "legacy result rows with no saved timestamp are finalized by same-value save",
  { skip },
  async () => {
    const adminId = await createUser("admin_legacy", true);
    const player = await createUser("legacy_player");
    const { tournamentId, entries } = await createTournament("custom", { userIds: [player] });
    if (!db) throw new Error("test database not ready");
    await db`
    update public.tournament_entries
    set kills = 0, booyah = false, result_recorded = true, result_saved_at = null
    where id = ${entries[0]}::uuid
  `;

    const saved = await saveResults(
      tournamentId,
      adminId,
      [{ entryId: entries[0], kills: 0, booyah: false }],
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    equal(saved.ok, true, JSON.stringify(saved));
    ok((await entry(entries[0])).result_version >= 1);
    const [{ savedAt }] = await db<{ savedAt: string | null }[]>`
    select result_saved_at as "savedAt" from public.tournament_entries where id = ${entries[0]}::uuid
  `;
    ok(savedAt);
    const paid = await publishPrizes(tournamentId, adminId, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    equal(paid.ok, true, JSON.stringify(paid));
  },
);

test(
  "admin reviews are atomic, authorized, audited and cannot double-credit",
  { skip },
  async () => {
    const adminId = await createUser("admin_review", true);
    const player = await createUser("review_player");
    if (!db) throw new Error("test database not ready");

    const [deposit] = await db<{ id: string }[]>`
    insert into public.deposits (user_id, amount, utr)
    values (${player}::uuid, 100, 'UTR-REVIEW-1') returning id
  `;
    const denied = await db<{ r: Record<string, unknown> }[]>`
    select public.review_deposit_atomic(${deposit.id}::uuid, ${player}::uuid, true) as r
  `;
    equal(denied[0].r.ok, false);

    const approved = await db<{ r: Record<string, unknown> }[]>`
    select public.review_deposit_atomic(${deposit.id}::uuid, ${adminId}::uuid, true) as r
  `;
    equal(approved[0].r.ok, true, JSON.stringify(approved[0].r));
    equal(approved[0].r.coins, 100);
    const again = await db<{ r: Record<string, unknown> }[]>`
    select public.review_deposit_atomic(${deposit.id}::uuid, ${adminId}::uuid, true) as r
  `;
    equal(again[0].r.ok, false);
    const [{ coins }] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${player}::uuid`;
    equal(coins, 100);

    const [withdrawal] = await db<{ id: string }[]>`
    insert into public.withdrawals (user_id, amount, upi_id)
    values (${player}::uuid, 40, 'review@upi') returning id
  `;
    await db`
    update public.profiles set coins = coins - 40 where id = ${player}::uuid
  `;
    const rejected = await db<{ r: Record<string, unknown> }[]>`
    select public.review_withdrawal_atomic(${withdrawal.id}::uuid, ${adminId}::uuid, false) as r
  `;
    equal(rejected[0].r.ok, true, JSON.stringify(rejected[0].r));
    const rejectAgain = await db<{ r: Record<string, unknown> }[]>`
    select public.review_withdrawal_atomic(${withdrawal.id}::uuid, ${adminId}::uuid, false) as r
  `;
    equal(rejectAgain[0].r.ok, false);
    const [{ coins: coinsAfterRefund }] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${player}::uuid`;
    equal(coinsAfterRefund, 100);

    const [task] = await db<{ id: string }[]>`
    insert into public.tasks (title, reward_coins) values ('Review task', 15) returning id
  `;
    const [submission] = await db<{ id: string }[]>`
    insert into public.task_submissions (task_id, user_id) values (${task.id}::uuid, ${player}::uuid) returning id
  `;
    const taskApproved = await db<{ r: Record<string, unknown> }[]>`
    select public.review_task_submission_atomic(${submission.id}::uuid, ${adminId}::uuid, true) as r
  `;
    equal(taskApproved[0].r.ok, true, JSON.stringify(taskApproved[0].r));
    const taskAgain = await db<{ r: Record<string, unknown> }[]>`
    select public.review_task_submission_atomic(${submission.id}::uuid, ${adminId}::uuid, true) as r
  `;
    equal(taskAgain[0].r.ok, false);
    const [{ coins: finalCoins }] = await db<{ coins: number }[]>`
    select coins from public.profiles where id = ${player}::uuid`;
    equal(finalCoins, 115);
  },
);

test("survival ranks pay configured top places from server-computed order", { skip }, async () => {
  const adminId = await createUser("admin_survival", true);
  const playerA = await createUser("survival_a");
  const playerB = await createUser("survival_b");
  const { tournamentId, entries } = await createTournament("survival", {
    payouts: [
      { rank: 1, prize: 500 },
      { rank: 2, prize: 250 },
    ],
    userIds: [playerA, playerB],
  });

  await saveResults(
    tournamentId,
    adminId,
    [
      { entryId: entries[0], kills: 1, booyah: false },
      { entryId: entries[1], kills: 0, booyah: true },
    ],
    "88888888-8888-4888-8888-888888888888",
  );
  const first = await entry(entries[1]);
  const second = await entry(entries[0]);
  equal(first.placement, 1);
  equal(first.coins_won, 500);
  equal(second.placement, 2);
  equal(second.coins_won, 250);

  const paid = await publishPrizes(tournamentId, adminId, "99999999-9999-4999-8999-999999999999");
  equal(paid.ok, true);
  equal(paid.total, 750);
});
