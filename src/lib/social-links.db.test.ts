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
let adminId = "";
let outsiderId = "";

function replaceDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

async function setupDatabase() {
  if (!databaseUrl) return;
  dbName = `social_test_${process.pid}_${Date.now()}`;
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
    readFileSync(resolve("supabase/migrations/20261225100000_social_links.sql"), "utf8"),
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

type RpcResult = { ok: boolean; id?: string; error?: string };

async function saveLink(overrides: Record<string, unknown> = {}) {
  if (!db) throw new Error("test database not ready");
  const args = {
    _admin_id: adminId,
    _link_id: null,
    _platform: "whatsapp",
    _label: "WhatsApp Channel",
    _subtitle: "Instant tournament codes & updates",
    _url: "https://whatsapp.com/channel/abc123",
    _display_order: 0,
    _is_active: true,
    ...overrides,
  };
  const [row] = await db<{ row: RpcResult }[]>`
    select public.save_social_link_admin(
      ${args._admin_id}::uuid,
      ${args._link_id}::uuid,
      ${args._platform}::text,
      ${args._label}::text,
      ${args._subtitle}::text,
      ${args._url}::text,
      ${args._display_order}::integer,
      ${args._is_active}::boolean
    ) as row
  `;
  return row.row;
}

async function deleteLink(linkId: string, actor = adminId) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.delete_social_link_admin(${actor}::uuid, ${linkId}::uuid) as row
  `;
  return row.row;
}

async function setOrder(ids: string[], actor = adminId) {
  if (!db) throw new Error("test database not ready");
  const [row] = await db<{ row: RpcResult }[]>`
    select public.set_social_link_order_admin(${actor}::uuid, ${ids}::uuid[]) as row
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

test("only admins can save social links and valid links are stored", { skip }, async () => {
  if (!db) return;
  adminId = await createUser("admin");
  outsiderId = await createUser();

  const missingAdmin = await saveLink({ _admin_id: null });
  equal(missingAdmin.ok, false);
  equal(missingAdmin.error, "Only admins can manage social links.");

  const outsider = await saveLink({ _admin_id: outsiderId });
  equal(outsider.ok, false);
  equal(outsider.error, "Only admins can manage social links.");

  const saved = await saveLink();
  equal(saved.ok, true);
  ok(saved.id);

  const [row] = await db`select * from public.social_links where id = ${saved.id!}::uuid`;
  equal(row.label, "WhatsApp Channel");
  equal(row.platform, "whatsapp");
  equal(row.display_order, 0);
  equal(row.is_active, true);

  const [audit] =
    await db`select action from public.admin_audit_log where target_id = ${saved.id!}::uuid`;
  equal(audit.action, "social_link_created");
});

test("social link validation rejects bad input and duplicate links", { skip }, async () => {
  if (!db) return;

  const badPlatform = await saveLink({ _platform: "myspace" });
  equal(badPlatform.error, "Choose a supported platform.");

  const blankLabel = await saveLink({ _label: "   " });
  equal(blankLabel.error, "Enter a label between 1 and 60 characters.");

  const longSubtitle = await saveLink({ _subtitle: "x".repeat(121) });
  equal(longSubtitle.error, "Keep the subtitle under 120 characters.");

  const badUrl = await saveLink({ _url: "instagram.com/handle" });
  equal(badUrl.error, "Enter a full link starting with https://.");

  const duplicate = await saveLink({ _url: "  HTTPS://WHATSAPP.COM/channel/abc123  " });
  equal(duplicate.ok, false);
  equal(duplicate.error, "This link has already been added.");

  const [{ count }] = await db`select count(*)::int as count from public.social_links`;
  equal(count, 1, "failed saves must not leave a link behind");
});

test("editing, reordering and deleting social links work for admins only", { skip }, async () => {
  if (!db) return;
  const [first] = await db<{ id: string }[]>`select id from public.social_links limit 1`;
  const second = await saveLink({
    _platform: "instagram",
    _label: "Instagram",
    _subtitle: "@skill.arenaa",
    _url: "https://instagram.com/skill.arenaa",
    _display_order: 1,
  });
  equal(second.ok, true);

  const edited = await saveLink({
    _link_id: first.id,
    _label: "WhatsApp Updates",
    _subtitle: null,
    _url: "https://whatsapp.com/channel/abc123",
    _display_order: 0,
  });
  equal(edited.ok, true);
  const [afterEdit] =
    await db`select label, subtitle from public.social_links where id = ${first.id}::uuid`;
  equal(afterEdit.label, "WhatsApp Updates");
  equal(afterEdit.subtitle, null);

  const [unknown] = await db<{ row: RpcResult }[]>`
    select public.save_social_link_admin(
      ${adminId}::uuid, ${"00000000-0000-4000-8000-000000000999"}::uuid,
      'youtube', 'YouTube', null, 'https://youtube.com/@x', 2, true
    ) as row
  `;
  equal(unknown.row.error, "Social link not found.");

  const outsiderOrder = await setOrder([second.id!], outsiderId);
  equal(outsiderOrder.error, "Only admins can manage social links.");

  const duplicateOrder = await setOrder([first.id, first.id]);
  equal(duplicateOrder.error, "Each social link can only be placed once.");

  const partialOrder = await setOrder([second.id!]);
  equal(partialOrder.error, "Social links changed. Reload and try again.");

  const reordered = await setOrder([second.id!, first.id]);
  equal(reordered.ok, true);
  const rows = await db<{ id: string; display_order: number }[]>`
    select id, display_order from public.social_links order by display_order asc
  `;
  equal(rows[0].id, second.id);
  equal(rows[0].display_order, 0);
  equal(rows[1].id, first.id);
  equal(rows[1].display_order, 1);

  const outsiderDelete = await deleteLink(second.id!, outsiderId);
  equal(outsiderDelete.error, "Only admins can manage social links.");

  const deleted = await deleteLink(second.id!);
  equal(deleted.ok, true);

  const again = await deleteLink(second.id!);
  equal(again.error, "Social link not found.");
});

test("public can read social links but cannot write directly", { skip }, async () => {
  if (!db) return;
  await db.begin(async (tx) => {
    await tx.unsafe("set local role anon");
    const rows = await tx`select id from public.social_links`;
    equal(rows.length, 1);

    let blocked = false;
    try {
      await tx.savepoint(async (sp) => {
        await sp`
          insert into public.social_links (platform, label, url)
          values ('youtube', 'Anon', 'https://youtube.com/@anon')
        `;
      });
    } catch (error) {
      blocked = error instanceof Error && /permission denied/i.test(error.message);
    }
    ok(blocked, "anon insert into social_links must be denied");
  });
});
