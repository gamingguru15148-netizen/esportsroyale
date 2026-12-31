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

const PLAYER_A = "00000000-0000-4000-8000-000000000011";
const PLAYER_B = "00000000-0000-4000-8000-000000000012";
const PLAYER_C = "00000000-0000-4000-8000-000000000013";

type ProfileStats = {
  matches_played: number;
  matches_won: number;
  friends: number;
  winnings: number;
};

function replaceDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

async function setupDatabase() {
  if (!databaseUrl) return;
  dbName = `profile_test_${process.pid}_${Date.now()}`;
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
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      username text,
      email text,
      phone text,
      referral_code text,
      referred_by uuid
    );
    create table public.user_roles (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      role text not null,
      unique (user_id, role)
    );
    create table public.referrals (
      id uuid primary key default gen_random_uuid(),
      referrer_id uuid not null references public.profiles(id) on delete cascade,
      referred_id uuid not null unique references public.profiles(id) on delete cascade,
      status text not null default 'pending'
    );
    create table public.tournament_entries (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      result_recorded boolean not null default false
    );
    create table public.friend_requests (
      id uuid primary key default gen_random_uuid(),
      sender_id uuid not null references auth.users(id) on delete cascade,
      receiver_id uuid not null references auth.users(id) on delete cascade,
      status text not null default 'pending'
    );
    create table public.wallet_transactions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      amount bigint not null,
      type text not null
    );
  `);

  await db.unsafe(
    readFileSync(
      resolve("supabase/migrations/20261229120000_profile_stats_customization.sql"),
      "utf8",
    ),
  );
  await db.unsafe(
    readFileSync(resolve("supabase/migrations/20261230120000_profile_ring_colors.sql"), "utf8"),
  );
  await db.unsafe(
    readFileSync(resolve("supabase/migrations/20261231200000_finish_registration.sql"), "utf8"),
  );
  await db.unsafe(`grant select on public.profiles to authenticated;`);

  await db`
    insert into auth.users (id) values
      (${PLAYER_A}::uuid), (${PLAYER_B}::uuid), (${PLAYER_C}::uuid)
  `;
  await db`
    insert into public.profiles (id, username) values
      (${PLAYER_A}::uuid, 'alpha'),
      (${PLAYER_B}::uuid, 'bravo'),
      (${PLAYER_C}::uuid, 'charlie')
  `;

  await db`
    insert into public.tournament_entries (user_id, result_recorded, booyah) values
      (${PLAYER_A}::uuid, true, true),
      (${PLAYER_A}::uuid, true, false),
      (${PLAYER_A}::uuid, true, true),
      (${PLAYER_A}::uuid, false, true),
      (${PLAYER_B}::uuid, true, true)
  `;
  await db`
    insert into public.friend_requests (sender_id, receiver_id, status) values
      (${PLAYER_A}::uuid, ${PLAYER_B}::uuid, 'accepted'),
      (${PLAYER_C}::uuid, ${PLAYER_A}::uuid, 'accepted'),
      (${PLAYER_A}::uuid, ${PLAYER_C}::uuid, 'pending')
  `;
  await db`
    insert into public.wallet_transactions (user_id, amount, type) values
      (${PLAYER_A}::uuid, 500, 'prize'),
      (${PLAYER_A}::uuid, 100, 'challenge_prize'),
      (${PLAYER_A}::uuid, 1000, 'deposit'),
      (${PLAYER_A}::uuid, -50, 'withdrawal'),
      (${PLAYER_B}::uuid, 900, 'prize')
  `;
}

async function statsFor(userId: string): Promise<ProfileStats> {
  if (!db) throw new Error("test database not ready");
  let result: ProfileStats | null = null;
  await db.begin(async (tx) => {
    await tx`select set_config('request.jwt.claim.sub', ${userId}, true)`;
    await tx`set local role authenticated`;
    const [row] = await tx<{ stats: ProfileStats }[]>`
      select public.get_my_profile_stats() as stats
    `;
    result = row.stats;
  });
  if (!result) throw new Error("stats not returned");
  return result;
}

before(setupDatabase);

after(async () => {
  if (db) await db.end({ timeout: 5 });
  if (admin && dbName) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end({ timeout: 5 });
  }
});

test(
  "profiles default to a yellow ring and reject invalid colors or genders",
  { skip },
  async () => {
    if (!db) throw new Error("test database not ready");
    const [row] = await db<{ gender: string | null; profile_ring_color: string }[]>`
    select gender, profile_ring_color from public.profiles where id = ${PLAYER_A}::uuid
  `;
    equal(row.profile_ring_color, "yellow");
    equal(row.gender, null);

    for (const sql of [
      db`update public.profiles set profile_ring_color = 'pink' where id = ${PLAYER_A}::uuid`,
      db`update public.profiles set gender = 'robot' where id = ${PLAYER_A}::uuid`,
    ]) {
      let rejected = false;
      try {
        await sql;
      } catch {
        rejected = true;
      }
      equal(rejected, true);
    }
  },
);

test("ring colors accept cyan, black and white and reject legacy blue", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  for (const color of ["cyan", "black", "white"]) {
    await db`update public.profiles set profile_ring_color = ${color} where id = ${PLAYER_B}::uuid`;
    const rows: { profile_ring_color: string }[] = await db`
      select profile_ring_color from public.profiles where id = ${PLAYER_B}::uuid
    `;
    equal(rows[0].profile_ring_color, color);
  }
  let rejected = false;
  try {
    await db`update public.profiles set profile_ring_color = 'blue' where id = ${PLAYER_B}::uuid`;
  } catch {
    rejected = true;
  }
  equal(rejected, true);
});

test("signed-in players can update their gender and ring color", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  await db.begin(async (tx) => {
    await tx`select set_config('request.jwt.claim.sub', ${PLAYER_A}, true)`;
    await tx`set local role authenticated`;
    await tx`
      update public.profiles
      set gender = 'female', profile_ring_color = 'purple'
      where id = ${PLAYER_A}::uuid
    `;
  });

  const [row] = await db<{ gender: string | null; profile_ring_color: string }[]>`
    select gender, profile_ring_color from public.profiles where id = ${PLAYER_A}::uuid
  `;
  equal(row.gender, "female");
  equal(row.profile_ring_color, "purple");
});

test(
  "profile stats summarize recorded matches, accepted friends and prize winnings",
  { skip },
  async () => {
    const stats = await statsFor(PLAYER_A);
    deepEqual(stats, {
      matches_played: 3,
      matches_won: 2,
      friends: 2,
      winnings: 600,
    });
  },
);

test("profile stats are scoped to the signed-in player", { skip }, async () => {
  const stats = await statsFor(PLAYER_B);
  deepEqual(stats, {
    matches_played: 1,
    matches_won: 1,
    friends: 1,
    winnings: 900,
  });

  const empty = await statsFor(PLAYER_C);
  deepEqual(empty, {
    matches_played: 0,
    matches_won: 0,
    friends: 1,
    winnings: 0,
  });
});

test("profile stats RPC stays closed to anon and the public", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const grants = await db`
    select grantee
    from information_schema.role_routine_grants
    where routine_schema = 'public'
      and routine_name = 'get_my_profile_stats'
      and grantee in ('PUBLIC', 'anon')
  `;
  equal(grants.length, 0);

  let anonDenied = false;
  try {
    await db.begin(async (tx) => {
      await tx`set local role anon`;
      await tx`select public.get_my_profile_stats()`;
    });
  } catch {
    anonDenied = true;
  }
  ok(anonDenied);
});

test(
  "finish_registration migration creates the player profile, role and referral",
  { skip },
  async () => {
    if (!db) throw new Error("test database not ready");
    const NEW_USER = "00000000-0000-4000-8000-000000000099";
    await db`insert into auth.users (id) values (${NEW_USER}::uuid)`;

    await db.begin(async (tx) => {
      await tx`set local role service_role`;
      await tx`
      select public.finish_registration(
        ${NEW_USER}::uuid,
        'newplayer',
        'new@example.com',
        '+918920829781',
        'NEWPLA12345678',
        ${PLAYER_A}::uuid
      )
    `;
    });

    const [profile] = await db<
      {
        username: string;
        email: string;
        phone: string;
        referral_code: string;
        referred_by: string;
        last_login_at: string | null;
      }[]
    >`
    select username, email, phone, referral_code, referred_by, last_login_at
    from public.profiles where id = ${NEW_USER}::uuid
  `;
    equal(profile.username, "newplayer");
    equal(profile.email, "new@example.com");
    equal(profile.phone, "+918920829781");
    equal(profile.referral_code, "NEWPLA12345678");
    equal(profile.referred_by, PLAYER_A);
    ok(profile.last_login_at);

    const [role] = await db<{ role: string }[]>`
    select role from public.user_roles where user_id = ${NEW_USER}::uuid
  `;
    equal(role.role, "user");

    const [referral] = await db<{ referrer_id: string; status: string }[]>`
    select referrer_id, status from public.referrals where referred_id = ${NEW_USER}::uuid
  `;
    equal(referral.referrer_id, PLAYER_A);
    equal(referral.status, "pending");
  },
);
