-- Social links for the profile "Connect With Us" sheet.
-- Public read; every write goes through admin-authorized RPCs.

create table if not exists public.social_links (
  id uuid primary key default gen_random_uuid(),
  platform text not null default 'other' check (
    platform in ('whatsapp', 'instagram', 'youtube', 'telegram', 'discord', 'facebook', 'x', 'website', 'other')
  ),
  label text not null check (char_length(btrim(label)) between 1 and 60),
  subtitle text check (subtitle is null or char_length(btrim(subtitle)) between 1 and 120),
  url text not null check (
    char_length(url) between 8 and 2048
    and url ~* '^https?://[^[:space:]]+$'
  ),
  display_order integer not null default 0 check (display_order between 0 and 9999),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists social_links_url_key
  on public.social_links (lower(btrim(url)));

create index if not exists social_links_display_order_idx
  on public.social_links (display_order asc, created_at asc);

create or replace function public.set_social_links_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists social_links_updated_at on public.social_links;
create trigger social_links_updated_at
  before update on public.social_links
  for each row execute function public.set_social_links_updated_at();

alter table public.social_links enable row level security;

revoke all on public.social_links from anon, authenticated;
grant select on public.social_links to anon, authenticated;
grant all on public.social_links to service_role;

drop policy if exists "social links public read" on public.social_links;
create policy "social links public read"
  on public.social_links for select
  to anon, authenticated
  using (true);

create or replace function public.save_social_link_admin(
  _admin_id uuid,
  _link_id uuid,
  _platform text,
  _label text,
  _subtitle text,
  _url text,
  _display_order integer,
  _is_active boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_platform text := lower(btrim(coalesce(_platform, '')));
  v_label text := btrim(coalesce(_label, ''));
  v_subtitle text := nullif(btrim(coalesce(_subtitle, '')), '');
  v_url text := btrim(coalesce(_url, ''));
  v_order integer := coalesce(_display_order, 0);
  v_active boolean := coalesce(_is_active, true);
  v_id uuid;
begin
  if _admin_id is null or not public.has_role(_admin_id, 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Only admins can manage social links.');
  end if;

  if v_platform not in ('whatsapp', 'instagram', 'youtube', 'telegram', 'discord', 'facebook', 'x', 'website', 'other') then
    return jsonb_build_object('ok', false, 'error', 'Choose a supported platform.');
  end if;
  if char_length(v_label) not between 1 and 60 then
    return jsonb_build_object('ok', false, 'error', 'Enter a label between 1 and 60 characters.');
  end if;
  if v_subtitle is not null and char_length(v_subtitle) > 120 then
    return jsonb_build_object('ok', false, 'error', 'Keep the subtitle under 120 characters.');
  end if;
  if char_length(v_url) > 2048 or v_url !~* '^https?://[^[:space:]]+$' then
    return jsonb_build_object('ok', false, 'error', 'Enter a full link starting with https://.');
  end if;
  if v_order < 0 or v_order > 9999 then
    return jsonb_build_object('ok', false, 'error', 'Display order must be between 0 and 9999.');
  end if;

  if _link_id is not null
     and not exists (select 1 from public.social_links where id = _link_id) then
    return jsonb_build_object('ok', false, 'error', 'Social link not found.');
  end if;

  if exists (
    select 1 from public.social_links
    where lower(btrim(url)) = lower(v_url)
      and (_link_id is null or id <> _link_id)
  ) then
    return jsonb_build_object('ok', false, 'error', 'This link has already been added.');
  end if;

  if _link_id is null then
    insert into public.social_links (platform, label, subtitle, url, display_order, is_active)
    values (v_platform, v_label, v_subtitle, v_url, v_order, v_active)
    returning id into v_id;
  else
    update public.social_links set
      platform = v_platform,
      label = v_label,
      subtitle = v_subtitle,
      url = v_url,
      display_order = v_order,
      is_active = v_active
    where id = _link_id
    returning id into v_id;

    if v_id is null then
      return jsonb_build_object('ok', false, 'error', 'Social link not found.');
    end if;
  end if;

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (
    _admin_id,
    case when _link_id is null then 'social_link_created' else 'social_link_updated' end,
    'social_link',
    v_id,
    jsonb_build_object('platform', v_platform, 'label', v_label)
  );

  return jsonb_build_object('ok', true, 'id', v_id);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'This link has already been added.');
  when others then
    return jsonb_build_object('ok', false, 'error', 'Could not save the social link. Please try again.');
end;
$$;

create or replace function public.delete_social_link_admin(
  _admin_id uuid,
  _link_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted uuid;
begin
  if _admin_id is null or not public.has_role(_admin_id, 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Only admins can manage social links.');
  end if;

  delete from public.social_links where id = _link_id returning id into v_deleted;
  if v_deleted is null then
    return jsonb_build_object('ok', false, 'error', 'Social link not found.');
  end if;

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (_admin_id, 'social_link_deleted', 'social_link', v_deleted, '{}'::jsonb);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.set_social_link_order_admin(
  _admin_id uuid,
  _link_ids uuid[]
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[] := coalesce(_link_ids, '{}'::uuid[]);
  v_expected integer;
  v_found integer;
begin
  if _admin_id is null or not public.has_role(_admin_id, 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Only admins can manage social links.');
  end if;

  if cardinality(v_ids) <> (select count(distinct id) from unnest(v_ids) as id) then
    return jsonb_build_object('ok', false, 'error', 'Each social link can only be placed once.');
  end if;

  select count(*) into v_expected from public.social_links;
  select count(*) into v_found from public.social_links where id = any(v_ids);
  if v_found <> cardinality(v_ids) or v_expected <> v_found then
    return jsonb_build_object('ok', false, 'error', 'Social links changed. Reload and try again.');
  end if;

  update public.social_links s
  set display_order = o.position
  from (
    select id, (ordinality - 1)::integer as position
    from unnest(v_ids) with ordinality as t(id, ordinality)
  ) o
  where s.id = o.id;

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (
    _admin_id,
    'social_links_reordered',
    'social_link',
    null,
    jsonb_build_object('count', cardinality(v_ids))
  );

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.save_social_link_admin(uuid, uuid, text, text, text, text, integer, boolean) from public;
revoke execute on function public.save_social_link_admin(uuid, uuid, text, text, text, text, integer, boolean) from anon;
revoke execute on function public.save_social_link_admin(uuid, uuid, text, text, text, text, integer, boolean) from authenticated;
grant execute on function public.save_social_link_admin(uuid, uuid, text, text, text, text, integer, boolean) to service_role;

revoke execute on function public.delete_social_link_admin(uuid, uuid) from public;
revoke execute on function public.delete_social_link_admin(uuid, uuid) from anon;
revoke execute on function public.delete_social_link_admin(uuid, uuid) from authenticated;
grant execute on function public.delete_social_link_admin(uuid, uuid) to service_role;

revoke execute on function public.set_social_link_order_admin(uuid, uuid[]) from public;
revoke execute on function public.set_social_link_order_admin(uuid, uuid[]) from anon;
revoke execute on function public.set_social_link_order_admin(uuid, uuid[]) from authenticated;
grant execute on function public.set_social_link_order_admin(uuid, uuid[]) to service_role;
