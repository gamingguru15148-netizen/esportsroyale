import { after, before, test } from "node:test";
import { deepEqual, equal, fail, notEqual, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const skip = !databaseUrl;

let admin: ReturnType<typeof postgres> | null = null;
let db: ReturnType<typeof postgres> | null = null;
let dbName = "";
let adminId = "";
let outsiderId = "";
let t1 = "";
let t2 = "";
let t3 = "";

function replaceDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

async function setupDatabase() {
  if (!databaseUrl) return;
  dbName = `league_test_${process.pid}_${Date.now()}`;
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

    create table public.user_roles (
      user_id uuid not null references auth.users(id) on delete cascade,
      role text not null,
      primary key (user_id, role)
    );

    create or replace function public.has_role(_user_id uuid, _role text)
    returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.user_roles where user_id = _user_id and role = _role);
    $$;

    create table public.tournaments (
      id uuid primary key default gen_random_uuid(),
      title text not null
    );

    create table public.admin_audit_log (
      id uuid primary key default gen_random_uuid(),
      admin_id uuid,
      action text not null,
      target_type text not null,
      target_id uuid,
      details jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
  `);

  await db.unsafe(
    readFileSync(resolve("supabase/migrations/20261224100000_league_management.sql"), "utf8"),
  );
}

async function createUser(role?: string) {
  if (!db) throw new Error("test database not ready");
  const [user] = await db<{ id: string }[]>`insert into auth.users default values returning id`;
  if (role) {
    await db`insert into public.user_roles (user_id, role) values (${user.id}::uuid, ${role})`;
  }
  return user.id;
}

async function createTournament(title: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<
    { id: string }[]
  >`insert into public.tournaments (title) values (${title}) returning id`;
  return row.id;
}

type RpcResult = { ok: boolean; id?: string; error?: string; banner_image_url?: string | null };

const START = "2027-01-05T10:00:00.000Z";
const END = "2027-03-20T18:00:00.000Z";

async function saveLeague(overrides: Record<string, unknown> = {}) {
  if (!db) throw new Error("test database not ready");
  const args = {
    _admin_id: adminId,
    _league_id: null,
    _name: "Esports Royale Championship",
    _season: "Season 4",
    _banner_image_url: null,
    _description: "The road to the grand final.",
    _entry_rule: "Top 16 of each tournament qualify.",
    _prize_pool: 250000,
    _start_date: START,
    _end_date: END,
    _tournament_ids: [t2, t1],
    ...overrides,
  };
  const [row] = await db<{ row: RpcResult }[]>`
    select public.save_league_admin(
      ${args._admin_id}::uuid,
      ${args._league_id}::uuid,
      ${args._name}::text,
      ${args._season}::text,
      ${args._banner_image_url}::text,
      ${args._description}::text,
      ${args._entry_rule}::text,
      ${args._prize_pool}::int,
      ${args._start_date}::timestamptz,
      ${args._end_date}::timestamptz,
      ${args._tournament_ids as string[]}::uuid[]
    ) as row
  `;
  return row.row;
}

async function setTournaments(leagueId: string, ids: string[], forAdmin = adminId) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.set_league_tournaments_admin(
      ${forAdmin}::uuid, ${leagueId}::uuid, ${ids as string[]}::uuid[]
    ) as row
  `;
  return row.row;
}

async function deleteLeague(leagueId: string, forAdmin = adminId) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.delete_league_admin(${forAdmin}::uuid, ${leagueId}::uuid) as row
  `;
  return row.row;
}

before(async () => {
  if (skip) return;
  await setupDatabase();
  adminId = await createUser("admin");
  outsiderId = await createUser();
  t1 = await createTournament("Opening Clash");
  t2 = await createTournament("Mid-Season Showdown");
  t3 = await createTournament("Grand Finale");
});

after(async () => {
  if (db) await db.end();
  if (admin && dbName) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  }
});

test("only admins can create leagues", { skip }, async () => {
  if (!db) return;
  const missingAdmin = await saveLeague({ _admin_id: null });
  equal(missingAdmin.ok, false);
  equal(missingAdmin.error, "Only admins can manage leagues.");

  const outsider = await saveLeague({ _admin_id: outsiderId });
  equal(outsider.ok, false);
  equal(outsider.error, "Only admins can manage leagues.");

  const [{ count }] = await db`select count(*)::int as count from public.leagues`;
  equal(count, 0);
});

test("admin creates a league with tournaments in the chosen order", { skip }, async () => {
  if (!db) return;
  const result = await saveLeague({
    _name: "  Esports Royale Championship  ",
    _banner_image_url:
      "https://example.supabase.co/storage/v1/object/public/banners/leagues/a.webp",
    _description: "  ",
    _tournament_ids: [t2, t1],
  });
  equal(result.ok, true);
  ok(result.id);

  const [league] = await db`select * from public.leagues where id = ${result.id!}::uuid`;
  equal(league.name, "Esports Royale Championship");
  equal(league.season, "Season 4");
  equal(league.description, null);
  equal(league.entry_rule, "Top 16 of each tournament qualify.");
  equal(league.prize_pool, 250000);
  equal(new Date(league.start_date).toISOString(), START);
  equal(new Date(league.end_date).toISOString(), END);
  ok(String(league.banner_image_url).endsWith("/leagues/a.webp"));

  const links = await db`
    select tournament_id, position from public.league_tournaments
    where league_id = ${result.id!}::uuid order by position
  `;
  deepEqual(
    links.map((l) => [l.tournament_id, l.position]),
    [
      [t2, 0],
      [t1, 1],
    ],
  );

  const [{ action, details }] = await db`
    select action, details from public.admin_audit_log
    where target_id = ${result.id!}::uuid order by created_at desc limit 1
  `;
  equal(action, "league_created");
  equal(details.tournament_count, 2);
});

test("invalid fields and duplicate leagues are rejected", { skip }, async () => {
  if (!db) return;
  const budgetBefore = await db`select count(*)::int as count from public.leagues`;

  const badDate = await saveLeague({ _name: "Bad Dates", _season: "S1", _end_date: START });
  equal(badDate.ok, false);
  equal(badDate.error, "End date must be after the start date.");

  const badPrize = await saveLeague({ _name: "Bad Prize", _season: "S1", _prize_pool: -5 });
  equal(badPrize.ok, false);

  const badName = await saveLeague({ _name: "A", _season: "S1" });
  equal(badName.ok, false);

  const badBanner = await saveLeague({
    _name: "Bad Banner",
    _season: "S1",
    _banner_image_url: "javascript:alert(1)",
  });
  equal(badBanner.ok, false);

  const duplicate = await saveLeague({
    _name: " esports royale championship ",
    _season: "season 4",
  });
  equal(duplicate.ok, false);
  equal(duplicate.error, "A league with this name and season already exists.");

  const budgetAfter = await db`select count(*)::int as count from public.leagues`;
  deepEqual(budgetAfter, budgetBefore);
});

test("duplicate or unknown tournament associations are rejected atomically", { skip }, async () => {
  if (!db) return;
  const before = await db`select count(*)::int as count from public.leagues`;
  const unknownId = "00000000-0000-4000-8000-000000000999";

  for (const ids of [
    [t1, t1],
    [t1, t3, t1],
    [null, t1],
  ]) {
    const duplicate = await saveLeague({
      _name: "Duplicate Attempt",
      _season: "S5",
      _tournament_ids: ids,
    });
    equal(duplicate.ok, false, JSON.stringify(ids));
    equal(duplicate.error, "A tournament can only be added to a league once.");
  }

  const missing = await saveLeague({
    _name: "Missing Tournament",
    _season: "S5",
    _tournament_ids: [t1, unknownId],
  });
  equal(missing.ok, false);
  equal(missing.error, "One or more selected tournaments no longer exist.");

  const tooMany = Array.from(
    { length: 101 },
    (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  );
  const overLimit = await saveLeague({
    _name: "Too Many",
    _season: "S5",
    _tournament_ids: tooMany,
  });
  equal(overLimit.ok, false);
  equal(overLimit.error, "A league can include up to 100 tournaments.");

  const after = await db`select count(*)::int as count from public.leagues`;
  deepEqual(after, before, "failed saves must not leave a league behind");
});

test("updating a league replaces associations and preserves the new order", { skip }, async () => {
  if (!db) return;
  const [existing] = await db<{ id: string }[]>`
    select id from public.leagues where name = 'Esports Royale Championship'
  `;
  const updated = await saveLeague({
    _league_id: existing.id,
    _name: "Esports Royale Championship",
    _season: "Season 4",
    _prize_pool: 300000,
    _tournament_ids: [t3, t1, t2],
  });
  equal(updated.ok, true);
  equal(updated.id, existing.id);

  const [league] = await db`select prize_pool from public.leagues where id = ${existing.id}::uuid`;
  equal(league.prize_pool, 300000);

  const links = await db`
    select tournament_id, position from public.league_tournaments
    where league_id = ${existing.id}::uuid order by position
  `;
  deepEqual(
    links.map((l) => [l.tournament_id, l.position]),
    [
      [t3, 0],
      [t1, 1],
      [t2, 2],
    ],
  );

  const empty = await saveLeague({ _league_id: existing.id, _tournament_ids: [] });
  equal(empty.ok, true);
  const [{ count }] = await db`
    select count(*)::int as count from public.league_tournaments where league_id = ${existing.id}::uuid
  `;
  equal(count, 0);

  const missingLeague = await saveLeague({
    _league_id: "00000000-0000-4000-8000-000000000888",
  });
  equal(missingLeague.ok, false);
  equal(missingLeague.error, "League not found.");
});

test("reordering RPC validates admin, league and duplicates", { skip }, async () => {
  if (!db) return;
  const [league] = await db<{ id: string }[]>`
    insert into public.leagues (name, season, entry_rule, start_date, end_date)
    values ('Reorder League', 'Season 2', 'Invite only.', ${START}::timestamptz, ${END}::timestamptz)
    returning id
  `;

  const outsider = await setTournaments(league.id, [t1], outsiderId);
  equal(outsider.ok, false);
  equal(outsider.error, "Only admins can manage leagues.");

  const first = await setTournaments(league.id, [t1, t2]);
  equal(first.ok, true);
  const second = await setTournaments(league.id, [t2, t1]);
  equal(second.ok, true);

  const links = await db`
    select tournament_id, position from public.league_tournaments
    where league_id = ${league.id}::uuid order by position
  `;
  deepEqual(
    links.map((l) => [l.tournament_id, l.position]),
    [
      [t2, 0],
      [t1, 1],
    ],
  );

  const duplicate = await setTournaments(league.id, [t1, t1]);
  equal(duplicate.ok, false);
  equal(duplicate.error, "A tournament can only be added to a league once.");

  const linksAfter = await db`
    select tournament_id, position from public.league_tournaments
    where league_id = ${league.id}::uuid order by position
  `;
  deepEqual(
    linksAfter.map((l) => [l.tournament_id, l.position]),
    [
      [t2, 0],
      [t1, 1],
    ],
    "a rejected reorder must leave the previous order intact",
  );

  const unknown = await setTournaments(league.id, ["00000000-0000-4000-8000-000000000777"]);
  equal(unknown.ok, false);
  equal(unknown.error, "One or more selected tournaments no longer exist.");

  const missing = await setTournaments("00000000-0000-4000-8000-000000000888", [t1]);
  equal(missing.ok, false);
  equal(missing.error, "League not found.");
});

test(
  "database constraints block duplicate pairs, duplicate positions and unknown ids",
  { skip },
  async () => {
    if (!db) return;
    const [league] = await db<{ id: string }[]>`
    insert into public.leagues (name, season, entry_rule, start_date, end_date)
    values ('Constraint League', 'Season 1', 'Open to all.', ${START}::timestamptz, ${END}::timestamptz)
    returning id
  `;
    await db`
    insert into public.league_tournaments (league_id, tournament_id, position)
    values (${league.id}::uuid, ${t1}::uuid, 0)
  `;

    await db
      .begin(async (tx) => {
        await tx`
        insert into public.league_tournaments (league_id, tournament_id, position)
        values (${league.id}::uuid, ${t1}::uuid, 1)
      `;
      })
      .then(
        () => fail("duplicate tournament pair should be rejected"),
        (error: { code?: string }) => equal(error.code, "23505"),
      );

    await db
      .begin(async (tx) => {
        await tx`
        insert into public.league_tournaments (league_id, tournament_id, position)
        values (${league.id}::uuid, ${t2}::uuid, 0)
      `;
      })
      .then(
        () => fail("duplicate position should be rejected"),
        (error: { code?: string }) => equal(error.code, "23505"),
      );

    await db
      .begin(async (tx) => {
        await tx`
        insert into public.league_tournaments (league_id, tournament_id, position)
        values (${league.id}::uuid, ${"00000000-0000-4000-8000-000000000666"}::uuid, 5)
      `;
      })
      .then(
        () => fail("unknown tournament should be rejected"),
        (error: { code?: string }) => equal(error.code, "23503"),
      );

    await db
      .begin(async (tx) => {
        await tx`
        insert into public.league_tournaments (league_id, tournament_id, position)
        values (${"00000000-0000-4000-8000-000000000555"}::uuid, ${t2}::uuid, 5)
      `;
      })
      .then(
        () => fail("unknown league should be rejected"),
        (error: { code?: string }) => equal(error.code, "23503"),
      );
  },
);

test("public can read leagues but cannot write directly", { skip }, async () => {
  if (!db) return;
  const [league] = await db<{ id: string }[]>`
    select id from public.leagues where name = 'Constraint League'
  `;

  await db
    .begin(async (tx) => {
      await tx.unsafe("set local role anon");
      const rows = await tx`select id from public.leagues where id = ${league.id}::uuid`;
      equal(rows.length, 1);
      const links = await tx`
        select tournament_id from public.league_tournaments where league_id = ${league.id}::uuid
      `;
      equal(links.length, 1);

      let blocked = false;
      try {
        await tx.savepoint(async (sp) => {
          await sp`
            insert into public.leagues (name, season, entry_rule, start_date, end_date)
            values ('Anon League', 'S1', 'Open', ${START}::timestamptz, ${END}::timestamptz)
          `;
        });
      } catch (error) {
        blocked = error instanceof Error && /permission denied/i.test(error.message);
      }
      ok(blocked, "anon insert into leagues must be denied");

      let linkBlocked = false;
      try {
        await tx.savepoint(async (sp) => {
          await sp`
            insert into public.league_tournaments (league_id, tournament_id, position)
            values (${league.id}::uuid, ${t2}::uuid, 9)
          `;
        });
      } catch (error) {
        linkBlocked = error instanceof Error && /permission denied/i.test(error.message);
      }
      ok(linkBlocked, "anon insert into league_tournaments must be denied");
    })
    .catch((error) => {
      throw error;
    });
});

test("deleting a league removes its associations but keeps tournaments", { skip }, async () => {
  if (!db) return;
  const [league] = await db<{ id: string }[]>`
    insert into public.leagues (
      name, season, banner_image_url, entry_rule, start_date, end_date
    ) values (
      'Delete League', 'Season 9',
      'https://example.supabase.co/storage/v1/object/public/banners/leagues/old.webp',
      'Open to all.', ${START}::timestamptz, ${END}::timestamptz
    ) returning id
  `;
  await setTournaments(league.id, [t1, t2]);

  const outsider = await deleteLeague(league.id, outsiderId);
  equal(outsider.ok, false);
  equal(outsider.error, "Only admins can manage leagues.");

  const deleted = await deleteLeague(league.id);
  equal(deleted.ok, true);
  ok(String(deleted.banner_image_url).endsWith("/leagues/old.webp"));

  const [{ count: leagueCount }] = await db`
    select count(*)::int as count from public.leagues where id = ${league.id}::uuid
  `;
  equal(leagueCount, 0);
  const [{ count: linkCount }] = await db`
    select count(*)::int as count from public.league_tournaments where league_id = ${league.id}::uuid
  `;
  equal(linkCount, 0);
  const [{ count: tournamentCount }] = await db`
    select count(*)::int as count from public.tournaments
    where id in (${t1}::uuid, ${t2}::uuid, ${t3}::uuid)
  `;
  equal(tournamentCount, 3);

  const again = await deleteLeague(league.id);
  equal(again.ok, false);
  equal(again.error, "League not found.");
  notEqual(again.ok, true);
});
