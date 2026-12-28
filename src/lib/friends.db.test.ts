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

const PLAYER_A = "00000000-0000-4000-8000-000000000001";
const PLAYER_B = "00000000-0000-4000-8000-000000000002";
const PLAYER_C = "00000000-0000-4000-8000-000000000003";
const BANNED = "00000000-0000-4000-8000-000000000004";

type RpcResult = {
  ok: boolean;
  error?: string;
  status?: string;
  id?: string;
  already?: boolean;
  message?: {
    id: string;
    sender_id: string;
    recipient_id: string;
    body: string;
    created_at: string;
    read_at: string | null;
  };
};

function replaceDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

async function setupDatabase() {
  if (!databaseUrl) return;
  dbName = `friends_test_${process.pid}_${Date.now()}`;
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
      avatar_url text,
      game_name text,
      banned boolean not null default false
    );
  `);

  for (const file of [
    "supabase/migrations/20261227120000_friends_chat.sql",
    "supabase/migrations/20261228120000_remove_friend_deletes_chat.sql",
  ]) {
    await db.unsafe(readFileSync(resolve(file), "utf8"));
  }

  await db`
    insert into auth.users (id) values
      (${PLAYER_A}::uuid), (${PLAYER_B}::uuid), (${PLAYER_C}::uuid), (${BANNED}::uuid)
  `;
  await db`
    insert into public.profiles (id, username, banned) values
      (${PLAYER_A}::uuid, 'alpha', false),
      (${PLAYER_B}::uuid, 'bravo', false),
      (${PLAYER_C}::uuid, 'charlie', false),
      (${BANNED}::uuid, 'blocked', true)
  `;
}

async function sendRequest(userId: string, targetId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.send_friend_request(${userId}::uuid, ${targetId}::uuid) as row
  `;
  return row.row;
}

async function respond(requestId: string, accept: boolean, userId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.respond_friend_request(${userId}::uuid, ${requestId}::uuid, ${accept}::boolean) as row
  `;
  return row.row;
}

async function removeFriend(userId: string, otherId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.remove_friend(${userId}::uuid, ${otherId}::uuid) as row
  `;
  return row.row;
}

async function sendMessage(userId: string, recipientId: string, body: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.send_friend_message(${userId}::uuid, ${recipientId}::uuid, ${body}::text) as row
  `;
  return row.row;
}

async function markRead(userId: string, friendId: string) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.mark_friend_messages_read(${userId}::uuid, ${friendId}::uuid) as row
  `;
  return row.row;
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
  "send friend request validates target and rejects self or banned players",
  { skip },
  async () => {
    const self = await sendRequest(PLAYER_A, PLAYER_A);
    equal(self.ok, false);
    equal(self.error, "You cannot add yourself as a friend.");

    const banned = await sendRequest(PLAYER_A, BANNED);
    equal(banned.ok, false);
    equal(banned.error, "Player not found.");

    const missing = await sendRequest(PLAYER_A, "00000000-0000-4000-8000-000000000099");
    equal(missing.ok, false);
    equal(missing.error, "Player not found.");
  },
);

test("sending twice stays pending, reverse request auto-accepts", { skip }, async () => {
  const first = await sendRequest(PLAYER_A, PLAYER_B);
  equal(first.ok, true);
  equal(first.status, "pending");

  const duplicate = await sendRequest(PLAYER_A, PLAYER_B);
  equal(duplicate.ok, true);
  equal(duplicate.status, "pending");
  equal(duplicate.already, true);

  const reverse = await sendRequest(PLAYER_B, PLAYER_A);
  equal(reverse.ok, true);
  equal(reverse.status, "accepted");

  const again = await sendRequest(PLAYER_A, PLAYER_B);
  equal(again.ok, true);
  equal(again.status, "accepted");
  equal(again.already, true);
});

test("respond accept and decline only work for the receiver", { skip }, async () => {
  const sent = await sendRequest(PLAYER_B, PLAYER_C);
  equal(sent.ok, true);
  ok(sent.id);

  const wrongUser = await respond(sent.id!, true, PLAYER_A);
  equal(wrongUser.ok, false);

  const accepted = await respond(sent.id!, true, PLAYER_C);
  equal(accepted.ok, true);
  equal(accepted.status, "accepted");

  const respondAgain = await respond(sent.id!, false, PLAYER_C);
  equal(respondAgain.ok, false);

  const declinedSent = await sendRequest(PLAYER_C, PLAYER_A);
  equal(declinedSent.ok, true);
  ok(declinedSent.id);
  const declined = await respond(declinedSent.id!, false, PLAYER_A);
  equal(declined.ok, true);
  equal(declined.status, "declined");
});

test("messages only flow between accepted friends and trim bodies", { skip }, async () => {
  const stranger = await sendMessage(PLAYER_A, PLAYER_C, "hello");
  equal(stranger.ok, false);
  equal(stranger.error, "You can only message accepted friends.");

  const blank = await sendMessage(PLAYER_A, PLAYER_B, "   ");
  equal(blank.ok, false);
  equal(blank.error, "Write a message first.");

  const tooLong = await sendMessage(PLAYER_A, PLAYER_B, "x".repeat(1001));
  equal(tooLong.ok, false);
  equal(tooLong.error, "Keep messages under 1000 characters.");

  const sent = await sendMessage(PLAYER_A, PLAYER_B, "  hi bravo  ");
  equal(sent.ok, true);
  equal(sent.message?.body, "hi bravo");
  ok(sent.message?.id);
  equal(sent.message?.read_at, null);

  const maxLength = await sendMessage(PLAYER_B, PLAYER_A, "y".repeat(1000));
  equal(maxLength.ok, true);
});

test("marking messages read only updates incoming unread ones", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const mark = await markRead(PLAYER_B, PLAYER_A);
  equal(mark.ok, true);

  const [unreadForB] = await db<{ count: number }[]>`
    select count(*)::int as count from public.friend_messages
    where recipient_id = ${PLAYER_B}::uuid and read_at is null
  `;
  equal(unreadForB.count, 0);

  const [unreadForA] = await db<{ count: number }[]>`
    select count(*)::int as count from public.friend_messages
    where recipient_id = ${PLAYER_A}::uuid and read_at is null
  `;
  equal(unreadForA.count, 1);
});

test("remove friend clears friendship, cancels pending and blocks messages", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const [before] = await db<{ count: number }[]>`
    select count(*)::int as count from public.friend_messages
    where (sender_id = ${PLAYER_A}::uuid and recipient_id = ${PLAYER_B}::uuid)
       or (sender_id = ${PLAYER_B}::uuid and recipient_id = ${PLAYER_A}::uuid)
  `;
  ok(before.count > 0);

  const removed = await removeFriend(PLAYER_A, PLAYER_B);
  equal(removed.ok, true);

  const [after] = await db<{ count: number }[]>`
    select count(*)::int as count from public.friend_messages
    where (sender_id = ${PLAYER_A}::uuid and recipient_id = ${PLAYER_B}::uuid)
       or (sender_id = ${PLAYER_B}::uuid and recipient_id = ${PLAYER_A}::uuid)
  `;
  equal(after.count, 0);

  const blocked = await sendMessage(PLAYER_A, PLAYER_B, "still there?");
  equal(blocked.ok, false);

  const pending = await sendRequest(PLAYER_A, PLAYER_C);
  equal(pending.ok, true);
  equal(pending.status, "pending");
  const cancelled = await removeFriend(PLAYER_A, PLAYER_C);
  equal(cancelled.ok, true);
  const resend = await sendRequest(PLAYER_A, PLAYER_C);
  equal(resend.ok, true);
  equal(resend.already, undefined);
});

test("players can only read their own requests and messages", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  await db`
    insert into public.friend_messages (sender_id, recipient_id, body)
    values (${PLAYER_C}::uuid, ${PLAYER_B}::uuid, 'hi b')
  `;

  await db.begin(async (tx) => {
    await tx`select set_config('request.jwt.claim.sub', ${PLAYER_B}, true)`;
    await tx`set local role authenticated`;

    const requests = await tx<{ sender_id: string; receiver_id: string }[]>`
      select sender_id, receiver_id from public.friend_requests
    `;
    for (const row of requests) {
      ok(row.sender_id === PLAYER_B || row.receiver_id === PLAYER_B);
    }

    const messages = await tx<{ sender_id: string; recipient_id: string }[]>`
      select sender_id, recipient_id from public.friend_messages
    `;
    ok(messages.length > 0);
    for (const row of messages) {
      ok(row.sender_id === PLAYER_B || row.recipient_id === PLAYER_B);
    }
  });

  let insertDenied = false;
  try {
    await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claim.sub', ${PLAYER_B}, true)`;
      await tx`set local role authenticated`;
      await tx`
        insert into public.friend_messages (sender_id, recipient_id, body)
        values (${PLAYER_B}::uuid, ${PLAYER_C}::uuid, 'should fail')
      `;
    });
  } catch {
    insertDenied = true;
  }
  equal(insertDenied, true);
});

test("RPCs and tables stay closed to anon and authenticated roles", { skip }, async () => {
  if (!db) throw new Error("test database not ready");
  const routineGrants = await db`
    select routine_name, privilege_type
    from information_schema.role_routine_grants
    where routine_schema = 'public'
      and routine_name in (
        'send_friend_request', 'respond_friend_request', 'remove_friend',
        'send_friend_message', 'mark_friend_messages_read'
      )
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  `;
  equal(routineGrants.length, 0);

  const writeGrants = await db`
    select table_name, privilege_type
    from information_schema.role_table_grants
    where table_schema = 'public'
      and table_name in ('friend_requests', 'friend_messages')
      and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
      and grantee in ('anon', 'authenticated')
  `;
  equal(writeGrants.length, 0);
});
