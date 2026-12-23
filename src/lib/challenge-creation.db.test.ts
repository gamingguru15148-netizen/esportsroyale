import { after, before, test } from "node:test";
import { equal, ok } from "node:assert/strict";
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
  dbName = `challenge_test_${process.pid}_${Date.now()}`;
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
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      username text not null unique,
      email text not null,
      coins integer not null default 0,
      banned boolean not null default false,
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
  `);

  for (const file of [
    "20261222140000_challenges.sql",
    "20261222150000_challenge_creation_atomic.sql",
    "20261222160000_challenge_join_result_atomic.sql",
    "20261223100000_challenge_room_details.sql",
  ]) {
    await db.unsafe(readFileSync(resolve("supabase/migrations", file), "utf8"));
  }
}

async function createPlayer(coins: number, banned = false) {
  if (!db) throw new Error("test database not ready");
  const [user] = await db<{ id: string }[]>`insert into auth.users default values returning id`;
  await db`
    insert into public.profiles (id, username, email, coins, banned)
    values (${user.id}::uuid, ${`player_${user.id.slice(0, 8)}`}, ${`${user.id}@test.local`}, ${coins}, ${banned})
  `;
  return user.id;
}

type RpcResult = {
  ok: boolean;
  error?: string;
  duplicate?: boolean;
  coin_balance?: number;
  total_entry_fees?: number;
  commission?: number;
  challenge?: {
    id: string;
    creator_id: string;
    mode: string;
    format: string;
    headshot_only: boolean;
    entry_fee: number;
    prize: number;
    status: string;
    created_at: string;
  };
};

async function createChallengeRpc(params: {
  userId: string;
  mode?: string;
  format?: string;
  headshotOnly?: boolean;
  entryFee?: number;
  idempotencyKey?: string;
}): Promise<RpcResult> {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ result: RpcResult }[]>`
    select public.create_challenge_atomic(
      ${params.userId}::uuid,
      ${params.mode ?? "cs"},
      ${params.format ?? "1v1"},
      ${params.headshotOnly ?? true},
      ${params.entryFee ?? 10}::integer,
      ${params.idempotencyKey ?? crypto.randomUUID()}::uuid
    ) as result
  `;
  return row.result;
}

before(async () => {
  await setupDatabase();
});

after(async () => {
  if (db) await db.end();
  if (admin && dbName) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  }
});

test(
  "creates a 1v1 challenge, deducts creator fee and logs the audit trail",
  { skip },
  async () => {
    const userId = await createPlayer(100);
    const key = crypto.randomUUID();
    const result = await createChallengeRpc({
      userId,
      format: "1v1",
      entryFee: 10,
      idempotencyKey: key,
    });

    equal(result.ok, true, result.error);
    equal(result.duplicate, false);
    equal(result.total_entry_fees, 20);
    equal(result.commission, 2);
    equal(result.coin_balance, 90);
    ok(result.challenge);
    equal(result.challenge.creator_id, userId);
    equal(result.challenge.mode, "cs");
    equal(result.challenge.format, "1v1");
    equal(result.challenge.headshot_only, true);
    equal(result.challenge.entry_fee, 10);
    equal(result.challenge.prize, 18);
    equal(result.challenge.status, "open");

    const [profile] = await db!<
      { coins: number }[]
    >`select coins from public.profiles where id = ${userId}::uuid`;
    equal(profile.coins, 90);

    const ledger =
      await db!`select type, amount from public.wallet_transactions where user_id = ${userId}::uuid`;
    equal(ledger.length, 1);
    equal(ledger[0].type, "challenge_entry");
    equal(ledger[0].amount, -10);

    const audits = await db!<{ action: string; details: Record<string, unknown> }[]>`
    select action, details from public.challenge_audit_log where challenge_id = ${result.challenge.id}::uuid
  `;
    equal(audits.length, 1);
    equal(audits[0].action, "challenge_created");
    equal(audits[0].details.entry_fee, 10);
    equal(audits[0].details.total_entry_fees, 20);
    equal(audits[0].details.commission, 2);
    equal(audits[0].details.prize, 18);
    equal(audits[0].details.coins_before, 100);
    equal(audits[0].details.coins_after, 90);

    const open =
      await db!`select id from public.challenges where status = 'open' and id = ${result.challenge.id}::uuid`;
    equal(open.length, 1);
  },
);

test(
  "creates a 2v2 challenge with 36 Royal Coins prize for a 10 Royal Coins fee",
  { skip },
  async () => {
    const userId = await createPlayer(50);
    const result = await createChallengeRpc({
      userId,
      format: "2v2",
      entryFee: 10,
      headshotOnly: false,
    });

    equal(result.ok, true);
    equal(result.total_entry_fees, 40);
    equal(result.commission, 4);
    equal(result.challenge?.prize, 36);
    equal(result.challenge?.headshot_only, false);
    equal(result.coin_balance, 40);
  },
);

test(
  "replays the same idempotency key without a duplicate challenge or deduction",
  { skip },
  async () => {
    const userId = await createPlayer(100);
    const key = crypto.randomUUID();
    const first = await createChallengeRpc({
      userId,
      format: "1v1",
      entryFee: 10,
      idempotencyKey: key,
    });
    const second = await createChallengeRpc({
      userId,
      format: "2v2",
      entryFee: 25,
      idempotencyKey: key,
    });

    equal(first.ok, true);
    equal(first.duplicate, false);
    equal(second.ok, true);
    equal(second.duplicate, true);
    equal(second.challenge?.id, first.challenge?.id);
    equal(second.challenge?.prize, 18);

    const challenges =
      await db!`select id from public.challenges where creator_id = ${userId}::uuid`;
    equal(challenges.length, 1);
    const ledger =
      await db!`select amount from public.wallet_transactions where user_id = ${userId}::uuid`;
    equal(ledger.length, 1);
    const audits =
      await db!`select id from public.challenge_audit_log where user_id = ${userId}::uuid`;
    equal(audits.length, 1);
    const [profile] = await db!<
      { coins: number }[]
    >`select coins from public.profiles where id = ${userId}::uuid`;
    equal(profile.coins, 90);
  },
);

test(
  "serializes concurrent duplicate requests to one challenge and one deduction",
  { skip },
  async () => {
    const userId = await createPlayer(100);
    const key = crypto.randomUUID();
    const [a, b] = await Promise.all([
      createChallengeRpc({ userId, format: "1v1", entryFee: 10, idempotencyKey: key }),
      createChallengeRpc({ userId, format: "1v1", entryFee: 10, idempotencyKey: key }),
    ]);

    equal(a.ok && b.ok, true);
    equal(a.challenge?.id, b.challenge?.id);
    equal([a.duplicate, b.duplicate].filter(Boolean).length, 1);

    const ledger =
      await db!`select amount from public.wallet_transactions where user_id = ${userId}::uuid`;
    equal(ledger.length, 1);
    const [profile] = await db!<
      { coins: number }[]
    >`select coins from public.profiles where id = ${userId}::uuid`;
    equal(profile.coins, 90);
  },
);

test("refuses creation when the creator cannot cover the entry fee", { skip }, async () => {
  const userId = await createPlayer(4);
  const result = await createChallengeRpc({ userId, entryFee: 5 });

  equal(result.ok, false);
  ok(result.error?.includes("Not enough Royal Coins"));
  const challenges = await db!`select id from public.challenges where creator_id = ${userId}::uuid`;
  equal(challenges.length, 0);
  const ledger =
    await db!`select id from public.wallet_transactions where user_id = ${userId}::uuid`;
  equal(ledger.length, 0);
  const [profile] = await db!<
    { coins: number }[]
  >`select coins from public.profiles where id = ${userId}::uuid`;
  equal(profile.coins, 4);
});

test("validates mode, format, fee range and banned accounts on the server", { skip }, async () => {
  const userId = await createPlayer(100);
  const bannedId = await createPlayer(100, true);

  equal((await createChallengeRpc({ userId, mode: "br" })).ok, false);
  equal((await createChallengeRpc({ userId, format: "3v3" })).ok, false);
  equal((await createChallengeRpc({ userId, entryFee: 4 })).ok, false);
  equal((await createChallengeRpc({ userId, entryFee: 100001 })).ok, false);
  equal((await createChallengeRpc({ userId: bannedId })).ok, false);

  const challenges =
    await db!`select id from public.challenges where creator_id = any(${[userId, bannedId]}::uuid[])`;
  equal(challenges.length, 0);
});

test("floors fractional prize and rejects forged prize writes", { skip }, async () => {
  const userId = await createPlayer(100);
  const result = await createChallengeRpc({ userId, format: "1v1", entryFee: 6 });
  equal(result.ok, true);
  equal(result.challenge?.prize, 10);
  equal(result.commission, 2);

  let rejected = false;
  try {
    await db!`insert into public.challenges (creator_id, mode, format, headshot_only, entry_fee, prize)
      values (${userId}::uuid, 'cs', '1v1', true, 10, 20)`;
  } catch {
    rejected = true;
  }
  equal(rejected, true);
});

type JoinResult = {
  ok: boolean;
  error?: string;
  duplicate?: boolean;
  coin_balance?: number;
  participant_count?: number;
  prize?: number;
  status?: string;
};

type CompleteResult = {
  ok: boolean;
  error?: string;
  duplicate?: boolean;
  total_paid?: number;
  payouts?: Array<{ user_id: string; amount: number }>;
};

type CancelResult = {
  ok: boolean;
  error?: string;
  duplicate?: boolean;
  refunded_count?: number;
  refunded_total?: number;
};

async function joinChallengeRpc(params: {
  userId: string;
  challengeId: string;
  idempotencyKey?: string;
}): Promise<JoinResult> {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ result: JoinResult }[]>`
    select public.join_challenge_atomic(
      ${params.userId}::uuid,
      ${params.challengeId}::uuid,
      ${params.idempotencyKey ?? crypto.randomUUID()}::uuid
    ) as result
  `;
  return row.result;
}

async function completeChallengeRpc(params: {
  challengeId: string;
  adminId: string;
  winnerIds: string[];
  idempotencyKey?: string;
}): Promise<CompleteResult> {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ result: CompleteResult }[]>`
    select public.complete_challenge_atomic(
      ${params.challengeId}::uuid,
      ${params.adminId}::uuid,
      ${params.winnerIds}::uuid[],
      ${params.idempotencyKey ?? crypto.randomUUID()}::uuid
    ) as result
  `;
  return row.result;
}

async function cancelChallengeRpc(params: {
  challengeId: string;
  actorId: string;
  idempotencyKey?: string;
  reason?: string | null;
}): Promise<CancelResult> {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ result: CancelResult }[]>`
    select public.cancel_challenge_atomic(
      ${params.challengeId}::uuid,
      ${params.actorId}::uuid,
      ${params.idempotencyKey ?? crypto.randomUUID()}::uuid,
      ${params.reason ?? null}::text
    ) as result
  `;
  return row.result;
}

type SaveRoomResult = {
  ok: boolean;
  error?: string;
  challenge_id?: string;
  room_id?: string;
  room_password?: string;
  updated_at?: string;
};

async function saveChallengeRoomRpc(params: {
  challengeId: string;
  adminId: string;
  roomId: string;
  roomPassword: string;
}): Promise<SaveRoomResult> {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ result: SaveRoomResult }[]>`
    select public.save_challenge_room(
      ${params.challengeId}::uuid,
      ${params.adminId}::uuid,
      ${params.roomId}::text,
      ${params.roomPassword}::text
    ) as result
  `;
  return row.result;
}

async function makeAdmin() {
  const adminId = await createPlayer(0);
  await db!`insert into public.user_roles (user_id, role) values (${adminId}::uuid, 'admin')`;
  return adminId;
}

async function coinsOf(userId: string) {
  const [profile] = await db!<
    { coins: number }[]
  >`select coins from public.profiles where id = ${userId}::uuid`;
  return profile.coins;
}

test(
  "creator is enrolled as a paid participant and a joiner fills a 1v1 challenge",
  { skip },
  async () => {
    const creatorId = await createPlayer(100);
    const joinerId = await createPlayer(50);
    const created = await createChallengeRpc({ userId: creatorId, format: "1v1", entryFee: 10 });
    const challengeId = created.challenge!.id;

    const participantsBefore = await db!`
    select user_id, entry_fee_paid from public.challenge_participants
    where challenge_id = ${challengeId}::uuid
  `;
    equal(participantsBefore.length, 1);
    equal(participantsBefore[0].user_id, creatorId);
    equal(participantsBefore[0].entry_fee_paid, 10);

    const joined = await joinChallengeRpc({ userId: joinerId, challengeId });
    equal(joined.ok, true, joined.error);
    equal(joined.duplicate, false);
    equal(joined.participant_count, 2);
    equal(joined.prize, 18);
    equal(joined.status, "accepted");
    equal(joined.coin_balance, 40);
    equal(await coinsOf(creatorId), 90);
    equal(await coinsOf(joinerId), 40);

    const [challenge] = await db!<{ status: string; prize: number }[]>`
    select status, prize from public.challenges where id = ${challengeId}::uuid
  `;
    equal(challenge.status, "accepted");
    equal(challenge.prize, 18);

    const ledger =
      await db!`select amount from public.wallet_transactions where user_id = ${joinerId}::uuid`;
    equal(ledger.length, 1);
    equal(ledger[0].amount, -10);

    const audits = await db!<{ action: string; details: Record<string, unknown> }[]>`
    select action, details from public.challenge_audit_log
    where challenge_id = ${challengeId}::uuid and user_id = ${joinerId}::uuid
  `;
    equal(audits.length, 1);
    equal(audits[0].action, "challenge_joined");
    equal(audits[0].details.entry_fee, 10);
    equal(audits[0].details.prize, 18);
    equal(audits[0].details.participant_count, 2);
  },
);

test(
  "prevents creator re-joining and duplicate participation with a new key",
  { skip },
  async () => {
    const creatorId = await createPlayer(100);
    const joinerId = await createPlayer(100);
    const created = await createChallengeRpc({ userId: creatorId, format: "2v2", entryFee: 10 });
    const challengeId = created.challenge!.id;

    const creatorJoin = await joinChallengeRpc({ userId: creatorId, challengeId });
    equal(creatorJoin.ok, false);
    ok(creatorJoin.error?.includes("created this challenge"));

    equal((await joinChallengeRpc({ userId: joinerId, challengeId })).ok, true);
    const duplicateParticipant = await joinChallengeRpc({
      userId: joinerId,
      challengeId,
      idempotencyKey: crypto.randomUUID(),
    });
    equal(duplicateParticipant.ok, false);
    ok(duplicateParticipant.error?.includes("already joined"));
    equal(await coinsOf(joinerId), 90);
    const ledger =
      await db!`select id from public.wallet_transactions where user_id = ${joinerId}::uuid`;
    equal(ledger.length, 1);
  },
);

test(
  "idempotent join retry charges once and returns the existing participation",
  { skip },
  async () => {
    const creatorId = await createPlayer(100);
    const joinerId = await createPlayer(100);
    const created = await createChallengeRpc({ userId: creatorId, format: "1v1", entryFee: 10 });
    const challengeId = created.challenge!.id;
    const key = crypto.randomUUID();

    const first = await joinChallengeRpc({ userId: joinerId, challengeId, idempotencyKey: key });
    const second = await joinChallengeRpc({ userId: joinerId, challengeId, idempotencyKey: key });
    equal(first.ok, true, first.error);
    equal(first.duplicate, false);
    equal(second.ok, true, second.error);
    equal(second.duplicate, true);
    equal(second.participant_count, 2);
    equal(await coinsOf(joinerId), 90);
    const ledger =
      await db!`select id from public.wallet_transactions where user_id = ${joinerId}::uuid`;
    equal(ledger.length, 1);
  },
);

test("concurrent joins cannot overfill a challenge or charge the loser", { skip }, async () => {
  const creatorId = await createPlayer(100);
  const joinerA = await createPlayer(100);
  const joinerB = await createPlayer(100);
  const created = await createChallengeRpc({ userId: creatorId, format: "1v1", entryFee: 10 });
  const challengeId = created.challenge!.id;

  const results = await Promise.all([
    joinChallengeRpc({ userId: joinerA, challengeId }),
    joinChallengeRpc({ userId: joinerB, challengeId }),
  ]);
  const successes = results.filter((result) => result.ok);
  const failures = results.filter((result) => !result.ok);
  equal(successes.length, 1);
  equal(failures.length, 1);
  ok(failures[0].error?.includes("full"));

  const participants = await db!`
    select user_id from public.challenge_participants where challenge_id = ${challengeId}::uuid
  `;
  equal(participants.length, 2);
  const balances = [await coinsOf(joinerA), await coinsOf(joinerB)].sort((a, b) => a - b);
  equal(balances[0], 90);
  equal(balances[1], 100);
});

test("join refuses players who cannot cover the entry fee", { skip }, async () => {
  const creatorId = await createPlayer(100);
  const joinerId = await createPlayer(4);
  const created = await createChallengeRpc({ userId: creatorId, format: "1v1", entryFee: 5 });
  const challengeId = created.challenge!.id;

  const result = await joinChallengeRpc({ userId: joinerId, challengeId });
  equal(result.ok, false);
  ok(result.error?.includes("Not enough Royal Coins"));
  const rows = await db!`
    select id from public.challenge_participants
    where challenge_id = ${challengeId}::uuid and user_id = ${joinerId}::uuid
  `;
  equal(rows.length, 0);
  const ledger =
    await db!`select id from public.wallet_transactions where user_id = ${joinerId}::uuid`;
  equal(ledger.length, 0);
  equal(await coinsOf(joinerId), 4);
});

test(
  "admin completes a 1v1 challenge, pays the prize once and records audit rows",
  { skip },
  async () => {
    const creatorId = await createPlayer(100);
    const joinerId = await createPlayer(50);
    const adminId = await makeAdmin();
    const created = await createChallengeRpc({ userId: creatorId, format: "1v1", entryFee: 10 });
    const challengeId = created.challenge!.id;
    equal((await joinChallengeRpc({ userId: joinerId, challengeId })).ok, true);

    const nonAdmin = await completeChallengeRpc({
      challengeId,
      adminId: creatorId,
      winnerIds: [joinerId],
    });
    equal(nonAdmin.ok, false);
    ok(nonAdmin.error?.includes("Only admins"));

    const key = crypto.randomUUID();
    const completed = await completeChallengeRpc({
      challengeId,
      adminId,
      winnerIds: [joinerId],
      idempotencyKey: key,
    });
    equal(completed.ok, true, completed.error);
    equal(completed.duplicate, false);
    equal(completed.total_paid, 18);
    equal(completed.payouts?.length, 1);
    equal(completed.payouts?.[0].amount, 18);
    equal(await coinsOf(joinerId), 58);
    equal(await coinsOf(creatorId), 90);

    const [challenge] = await db!<{ status: string; completed_by: string; prize: number }[]>`
    select status, completed_by, prize from public.challenges where id = ${challengeId}::uuid
  `;
    equal(challenge.status, "completed");
    equal(challenge.completed_by, adminId);
    equal(challenge.prize, 18);

    const replay = await completeChallengeRpc({
      challengeId,
      adminId,
      winnerIds: [joinerId],
      idempotencyKey: key,
    });
    equal(replay.ok, true, replay.error);
    equal(replay.duplicate, true);
    equal(replay.total_paid, 18);
    equal(await coinsOf(joinerId), 58);

    const second = await completeChallengeRpc({
      challengeId,
      adminId,
      winnerIds: [creatorId],
    });
    equal(second.ok, false);
    ok(second.error?.includes("already completed"));
    equal(await coinsOf(creatorId), 90);

    const prizeRows = await db!`
    select id from public.wallet_transactions
    where user_id = ${joinerId}::uuid and type = 'challenge_prize'
  `;
    equal(prizeRows.length, 1);

    const audits = await db!<{ action: string }[]>`
    select action from public.challenge_audit_log where challenge_id = ${challengeId}::uuid
  `;
    ok(audits.some((row) => row.action === "challenge_prize_paid"));
    ok(audits.some((row) => row.action === "challenge_completed"));
  },
);

test(
  "2v2 completion splits the 90% prize pool between two winners without double payout",
  { skip },
  async () => {
    const creatorId = await createPlayer(100);
    const p2 = await createPlayer(50);
    const p3 = await createPlayer(50);
    const p4 = await createPlayer(50);
    const adminId = await makeAdmin();
    const created = await createChallengeRpc({ userId: creatorId, format: "2v2", entryFee: 10 });
    const challengeId = created.challenge!.id;

    const incomplete = await completeChallengeRpc({ challengeId, adminId, winnerIds: [p2, p3] });
    equal(incomplete.ok, false);
    ok(incomplete.error?.includes("filled"));

    for (const userId of [p2, p3, p4]) {
      equal((await joinChallengeRpc({ userId, challengeId })).ok, true);
    }

    const wrongWinners = await completeChallengeRpc({ challengeId, adminId, winnerIds: [p2] });
    equal(wrongWinners.ok, false);
    ok(wrongWinners.error?.includes("exactly 2 winners"));

    const nonParticipant = await completeChallengeRpc({
      challengeId,
      adminId,
      winnerIds: [p2, adminId],
    });
    equal(nonParticipant.ok, false);
    ok(nonParticipant.error?.includes("participant"));

    const key = crypto.randomUUID();
    const completed = await completeChallengeRpc({
      challengeId,
      adminId,
      winnerIds: [p2, p3],
      idempotencyKey: key,
    });
    equal(completed.ok, true, completed.error);
    equal(completed.total_paid, 36);
    equal(completed.payouts?.length, 2);
    equal(completed.payouts?.[0].amount, 18);
    equal(completed.payouts?.[1].amount, 18);
    equal(await coinsOf(p2), 58);
    equal(await coinsOf(p3), 58);
    equal(await coinsOf(p4), 40);
    equal(await coinsOf(creatorId), 90);

    const replay = await completeChallengeRpc({
      challengeId,
      adminId,
      winnerIds: [p4, creatorId],
      idempotencyKey: key,
    });
    equal(replay.ok, true, replay.error);
    equal(replay.duplicate, true);
    equal(replay.total_paid, 36);
    equal(await coinsOf(p2), 58);
    equal(await coinsOf(p4), 40);
  },
);

test("cancelling refunds every paid participant once and is idempotent", { skip }, async () => {
  const creatorId = await createPlayer(100);
  const joinerId = await createPlayer(50);
  const strangerId = await createPlayer(60);
  const created = await createChallengeRpc({ userId: creatorId, format: "2v2", entryFee: 10 });
  const challengeId = created.challenge!.id;
  equal((await joinChallengeRpc({ userId: joinerId, challengeId })).ok, true);

  const forbidden = await cancelChallengeRpc({ challengeId, actorId: strangerId });
  equal(forbidden.ok, false);
  ok(forbidden.error?.includes("not allowed"));

  const key = crypto.randomUUID();
  const cancelled = await cancelChallengeRpc({
    challengeId,
    actorId: creatorId,
    idempotencyKey: key,
    reason: "No opponent showed up",
  });
  equal(cancelled.ok, true, cancelled.error);
  equal(cancelled.duplicate, false);
  equal(cancelled.refunded_count, 2);
  equal(cancelled.refunded_total, 20);
  equal(await coinsOf(creatorId), 100);
  equal(await coinsOf(joinerId), 50);

  const replay = await cancelChallengeRpc({
    challengeId,
    actorId: creatorId,
    idempotencyKey: key,
  });
  equal(replay.ok, true, replay.error);
  equal(replay.duplicate, true);
  equal(replay.refunded_count, 2);
  equal(replay.refunded_total, 20);
  equal(await coinsOf(creatorId), 100);
  equal(await coinsOf(joinerId), 50);

  const secondCancel = await cancelChallengeRpc({
    challengeId,
    actorId: creatorId,
  });
  equal(secondCancel.ok, false);
  ok(secondCancel.error?.includes("already cancelled"));

  const joinCancelled = await joinChallengeRpc({ userId: strangerId, challengeId });
  equal(joinCancelled.ok, false);
  ok(joinCancelled.error?.includes("cancelled"));

  const refunds = await db!`
    select id from public.wallet_transactions where type = 'challenge_refund'
  `;
  equal(refunds.length, 2);
  const audits = await db!<{ action: string }[]>`
    select action from public.challenge_audit_log where challenge_id = ${challengeId}::uuid
  `;
  equal(audits.filter((row) => row.action === "challenge_refund").length, 2);
  ok(audits.some((row) => row.action === "challenge_cancelled"));

  const completion = await completeChallengeRpc({
    challengeId,
    adminId: await makeAdmin(),
    winnerIds: [creatorId],
  });
  equal(completion.ok, false);
  ok(completion.error?.includes("Cancelled"));
});

test(
  "failed payout rolls back all prize writes and leaves the challenge uncompleted",
  { skip },
  async () => {
    const creatorId = await createPlayer(100);
    const p2 = await createPlayer(50);
    const p3 = await createPlayer(50);
    const p4 = await createPlayer(50);
    const adminId = await makeAdmin();
    const created = await createChallengeRpc({ userId: creatorId, format: "2v2", entryFee: 10 });
    const challengeId = created.challenge!.id;
    for (const userId of [p2, p3, p4]) {
      equal((await joinChallengeRpc({ userId, challengeId })).ok, true);
    }

    await db!`delete from public.profiles where id = ${p3}::uuid`;
    const failed = await completeChallengeRpc({
      challengeId,
      adminId,
      winnerIds: [p2, p3],
    });
    equal(failed.ok, false);

    equal(await coinsOf(p2), 40);
    const [challenge] = await db!<{ status: string }[]>`
    select status from public.challenges where id = ${challengeId}::uuid
  `;
    equal(challenge.status, "accepted");
    const prizeRows = await db!`
    select id from public.wallet_transactions
    where type = 'challenge_prize' and user_id = any(${[p2, p3]}::uuid[])
  `;
    equal(prizeRows.length, 0);
    const winners = await db!<{ prize_won: number }[]>`
    select prize_won from public.challenge_participants
    where challenge_id = ${challengeId}::uuid and user_id = any(${[p2, p3]}::uuid[])
  `;
    equal(winners[0].prize_won, 0);
    equal(winners[1].prize_won, 0);
  },
);

test(
  "accepted challenge room details are admin-saved and visible only to joined players",
  { skip },
  async () => {
    const creatorId = await createPlayer(100);
    const joinerId = await createPlayer(50);
    const strangerId = await createPlayer(50);
    const adminId = await makeAdmin();
    const created = await createChallengeRpc({ userId: creatorId, format: "1v1", entryFee: 10 });
    const challengeId = created.challenge!.id;

    const beforeAccepted = await saveChallengeRoomRpc({
      challengeId,
      adminId,
      roomId: "ROOM-1",
      roomPassword: "PASS-1",
    });
    equal(beforeAccepted.ok, false);
    ok(beforeAccepted.error?.includes("accepted"));

    const joined = await joinChallengeRpc({ userId: joinerId, challengeId });
    equal(joined.ok, true, joined.error);

    const nonAdmin = await saveChallengeRoomRpc({
      challengeId,
      adminId: joinerId,
      roomId: "ROOM-1",
      roomPassword: "PASS-1",
    });
    equal(nonAdmin.ok, false);
    ok(nonAdmin.error?.includes("Only admins"));

    const blankRoom = await saveChallengeRoomRpc({
      challengeId,
      adminId,
      roomId: "   ",
      roomPassword: "PASS-1",
    });
    equal(blankRoom.ok, false);
    ok(blankRoom.error?.includes("room ID"));

    const saved = await saveChallengeRoomRpc({
      challengeId,
      adminId,
      roomId: "ROOM-42",
      roomPassword: "PASS-99",
    });
    equal(saved.ok, true, saved.error);
    equal(saved.room_id, "ROOM-42");
    equal(saved.room_password, "PASS-99");

    const rooms = await db!<{ room_id: string; room_password: string }[]>`
    select room_id, room_password from public.challenge_room_details
    where challenge_id = ${challengeId}::uuid
  `;
    equal(rooms.length, 1);
    equal(rooms[0].room_id, "ROOM-42");

    const audits = await db!<{ details: Record<string, unknown> }[]>`
    select details from public.challenge_audit_log
    where challenge_id = ${challengeId}::uuid and action = 'challenge_room_saved'
  `;
    equal(audits.length, 1);
    ok(!JSON.stringify(audits[0].details).includes("PASS-99"));

    const visibleTo = async (userId: string) => {
      const conn = postgres(replaceDatabase(databaseUrl!, dbName), { max: 1, onnotice: () => {} });
      try {
        return await conn.begin(async (tx) => {
          await tx.unsafe(`set local role authenticated`);
          await tx`select set_config('request.jwt.claim.sub', ${userId}, true)`;
          return await tx<{ room_id: string; room_password: string }[]>`
          select room_id, room_password from public.challenge_room_details
        `;
        });
      } finally {
        await conn.end();
      }
    };

    equal((await visibleTo(creatorId)).length, 1);
    equal((await visibleTo(joinerId)).length, 1);
    equal((await visibleTo(strangerId)).length, 0);
  },
);

test(
  "SQL editor split parts each fit the paste limit and apply in order to a fresh database",
  { skip },
  async () => {
    const partFiles = [1, 2, 3, 4].map((n) => `apply_challenges_part${n}.sql`);
    const partSql = partFiles.map((file) => readFileSync(resolve("supabase", file), "utf8"));
    for (let i = 0; i < partFiles.length; i++) {
      ok(
        partSql[i].length < 20000,
        `${partFiles[i]} is ${partSql[i].length} chars, over the 20000 char paste limit`,
      );
      equal(
        (partSql[i].match(/\$\$/g) ?? []).length % 2,
        0,
        `${partFiles[i]} has an unbalanced dollar quote`,
      );
    }

    const scratchName = `challenge_parts_${process.pid}_${Date.now()}`;
    const scratchAdmin = postgres(replaceDatabase(databaseUrl!, "postgres"), {
      max: 1,
      onnotice: () => {},
    });
    await scratchAdmin.unsafe(`create database ${scratchName}`);
    const scratch = postgres(replaceDatabase(databaseUrl!, scratchName), {
      max: 1,
      onnotice: () => {},
    });
    try {
      await scratch.unsafe(`
        do $$ begin
          if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
          if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
          if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
        end $$;
        create schema auth;
        create table auth.users (id uuid primary key default gen_random_uuid());
        create or replace function auth.uid() returns uuid language sql stable as $$
          select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
        $$;
        create table public.profiles (
          id uuid primary key references auth.users(id) on delete cascade,
          username text not null unique,
          email text not null,
          coins integer not null default 0,
          banned boolean not null default false,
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
      `);

      for (const sql of partSql) {
        await scratch.unsafe(sql);
      }

      const tables = await scratch<{ table_name: string }[]>`
        select table_name from information_schema.tables
        where table_schema = 'public' and table_name in (
          'challenges', 'challenge_participants', 'challenge_audit_log', 'challenge_room_details'
        ) order by table_name
      `;
      equal(
        tables.map((r) => r.table_name).join(","),
        "challenge_audit_log,challenge_participants,challenge_room_details,challenges",
      );

      const functions = await scratch<{ proname: string }[]>`
        select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and proname in (
          'create_challenge_atomic', 'join_challenge_atomic', 'complete_challenge_atomic',
          'cancel_challenge_atomic', 'save_challenge_room'
        ) order by proname
      `;
      equal(
        functions.map((r) => r.proname).join(","),
        "cancel_challenge_atomic,complete_challenge_atomic,create_challenge_atomic,join_challenge_atomic,save_challenge_room",
      );
    } finally {
      await scratch.end();
      await scratchAdmin.unsafe(`drop database if exists ${scratchName} with (force)`);
      await scratchAdmin.end();
    }
  },
);
