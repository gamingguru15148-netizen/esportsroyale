-- League management: leagues with ordered tournament associations.
-- Associations are unique per (league, tournament) and per (league, position).
-- All writes go through admin-authorized transactional RPCs.

create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  season text not null check (char_length(btrim(season)) between 1 and 60),
  banner_image_url text check (
    banner_image_url is null
    or (
      char_length(banner_image_url) between 1 and 2048
      and banner_image_url ~* '^https?://[^[:space:]]+$'
    )
  ),
  description text check (description is null or char_length(description) <= 2000),
  entry_rule text not null check (char_length(btrim(entry_rule)) between 3 and 500),
  prize_pool integer not null default 0 check (prize_pool between 0 and 100000000),
  start_date timestamptz not null,
  end_date timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leagues_date_window check (end_date > start_date)
);

create unique index if not exists leagues_name_season_key
  on public.leagues (lower(btrim(name)), lower(btrim(season)));

create index if not exists leagues_start_date_idx
  on public.leagues (start_date asc);

create or replace function public.set_leagues_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists leagues_set_updated_at on public.leagues;
create trigger leagues_set_updated_at
  before update on public.leagues
  for each row execute function public.set_leagues_updated_at();

create table if not exists public.league_tournaments (
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  position integer not null check (position >= 0 and position < 500),
  created_at timestamptz not null default now(),
  primary key (league_id, tournament_id),
  constraint league_tournaments_position_key unique (league_id, position) deferrable initially deferred
);

create index if not exists league_tournaments_tournament_idx
  on public.league_tournaments (tournament_id);

alter table public.leagues enable row level security;
alter table public.league_tournaments enable row level security;

revoke all on public.leagues from anon, authenticated;
revoke all on public.league_tournaments from anon, authenticated;
grant select on public.leagues to anon, authenticated;
grant select on public.league_tournaments to anon, authenticated;
grant all on public.leagues to service_role;
grant all on public.league_tournaments to service_role;

drop policy if exists "leagues public read" on public.leagues;
create policy "leagues public read"
  on public.leagues for select
  to anon, authenticated
  using (true);

drop policy if exists "league tournaments public read" on public.league_tournaments;
create policy "league tournaments public read"
  on public.league_tournaments for select
  to anon, authenticated
  using (true);

-- Replaces a league's tournament list with the given ordered ids.
-- Internal helper: callers must already have authorized the admin.
create or replace function public.replace_league_tournaments(_league_id uuid, _tournament_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[] := coalesce(_tournament_ids, array[]::uuid[]);
  v_missing uuid;
begin
  if cardinality(v_ids) > 100 then
    raise exception 'A league can include up to 100 tournaments.';
  end if;

  select t into v_missing
  from unnest(v_ids) as t
  group by t
  having count(*) > 1
  limit 1;
  if v_missing is not null or array_position(v_ids, null) is not null then
    raise exception 'A tournament can only be added to a league once.';
  end if;

  select t into v_missing
  from unnest(v_ids) as t
  where not exists (select 1 from public.tournaments tt where tt.id = t)
  limit 1;
  if v_missing is not null then
    raise exception 'One or more selected tournaments no longer exist.';
  end if;

  delete from public.league_tournaments where league_id = _league_id;

  insert into public.league_tournaments (league_id, tournament_id, position)
  select _league_id, t.tournament_id, (t.ord - 1)::int
  from unnest(v_ids) with ordinality as t(tournament_id, ord);
end;
$$;

create or replace function public.save_league_admin(
  _admin_id uuid,
  _league_id uuid,
  _name text,
  _season text,
  _banner_image_url text,
  _description text,
  _entry_rule text,
  _prize_pool integer,
  _start_date timestamptz,
  _end_date timestamptz,
  _tournament_ids uuid[]
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(_name, ''));
  v_season text := btrim(coalesce(_season, ''));
  v_banner text := nullif(btrim(coalesce(_banner_image_url, '')), '');
  v_description text := nullif(btrim(coalesce(_description, '')), '');
  v_entry_rule text := btrim(coalesce(_entry_rule, ''));
  v_id uuid;
begin
  if _admin_id is null or not public.has_role(_admin_id, 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Only admins can manage leagues.');
  end if;

  if char_length(v_name) not between 2 and 120 then
    return jsonb_build_object('ok', false, 'error', 'Enter a league name between 2 and 120 characters.');
  end if;
  if char_length(v_season) not between 1 and 60 then
    return jsonb_build_object('ok', false, 'error', 'Enter a season between 1 and 60 characters.');
  end if;
  if v_banner is not null
     and (char_length(v_banner) > 2048 or v_banner !~* '^https?://[^[:space:]]+$') then
    return jsonb_build_object('ok', false, 'error', 'Banner image URL is invalid.');
  end if;
  if v_description is not null and char_length(v_description) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'Keep the description under 2000 characters.');
  end if;
  if char_length(v_entry_rule) not between 3 and 500 then
    return jsonb_build_object('ok', false, 'error', 'Enter an entry rule between 3 and 500 characters.');
  end if;
  if _prize_pool is null or _prize_pool < 0 or _prize_pool > 100000000 then
    return jsonb_build_object('ok', false, 'error', 'Prize pool must be between 0 and 100,000,000.');
  end if;
  if _start_date is null or _end_date is null then
    return jsonb_build_object('ok', false, 'error', 'Choose both a start date and an end date.');
  end if;
  if _end_date <= _start_date then
    return jsonb_build_object('ok', false, 'error', 'End date must be after the start date.');
  end if;

  if _league_id is not null
     and not exists (select 1 from public.leagues where id = _league_id) then
    return jsonb_build_object('ok', false, 'error', 'League not found.');
  end if;

  if exists (
    select 1 from public.leagues
    where lower(btrim(name)) = lower(v_name)
      and lower(btrim(season)) = lower(v_season)
      and (_league_id is null or id <> _league_id)
  ) then
    return jsonb_build_object('ok', false, 'error', 'A league with this name and season already exists.');
  end if;

  if _league_id is null then
    insert into public.leagues (
      name, season, banner_image_url, description, entry_rule, prize_pool, start_date, end_date
    ) values (
      v_name, v_season, v_banner, v_description, v_entry_rule, _prize_pool, _start_date, _end_date
    )
    returning id into v_id;
  else
    update public.leagues set
      name = v_name,
      season = v_season,
      banner_image_url = v_banner,
      description = v_description,
      entry_rule = v_entry_rule,
      prize_pool = _prize_pool,
      start_date = _start_date,
      end_date = _end_date
    where id = _league_id
    returning id into v_id;

    if v_id is null then
      return jsonb_build_object('ok', false, 'error', 'League not found.');
    end if;
  end if;

  perform public.replace_league_tournaments(v_id, _tournament_ids);

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (
    _admin_id,
    case when _league_id is null then 'league_created' else 'league_updated' end,
    'league',
    v_id,
    jsonb_build_object(
      'name', v_name,
      'season', v_season,
      'tournament_count', coalesce(cardinality(_tournament_ids), 0)
    )
  );

  return jsonb_build_object('ok', true, 'id', v_id);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'A league with this name and season already exists.');
  when others then
    if sqlerrm in (
      'A league can include up to 100 tournaments.',
      'A tournament can only be added to a league once.',
      'One or more selected tournaments no longer exist.'
    ) then
      return jsonb_build_object('ok', false, 'error', sqlerrm);
    end if;
    return jsonb_build_object('ok', false, 'error', 'Could not save the league. Please try again.');
end;
$$;

create or replace function public.set_league_tournaments_admin(
  _admin_id uuid,
  _league_id uuid,
  _tournament_ids uuid[]
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if _admin_id is null or not public.has_role(_admin_id, 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Only admins can manage leagues.');
  end if;

  if not exists (select 1 from public.leagues where id = _league_id) then
    return jsonb_build_object('ok', false, 'error', 'League not found.');
  end if;

  perform public.replace_league_tournaments(_league_id, _tournament_ids);

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (
    _admin_id,
    'league_tournaments_updated',
    'league',
    _league_id,
    jsonb_build_object('tournament_count', coalesce(cardinality(_tournament_ids), 0))
  );

  return jsonb_build_object('ok', true);
exception
  when others then
    if sqlerrm in (
      'A league can include up to 100 tournaments.',
      'A tournament can only be added to a league once.',
      'One or more selected tournaments no longer exist.'
    ) then
      return jsonb_build_object('ok', false, 'error', sqlerrm);
    end if;
    return jsonb_build_object('ok', false, 'error', 'Could not update the league tournaments. Please try again.');
end;
$$;

create or replace function public.delete_league_admin(
  _admin_id uuid,
  _league_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_banner text;
begin
  if _admin_id is null or not public.has_role(_admin_id, 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Only admins can manage leagues.');
  end if;

  delete from public.leagues where id = _league_id
  returning banner_image_url into v_banner;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'League not found.');
  end if;

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (_admin_id, 'league_deleted', 'league', _league_id, '{}'::jsonb);

  return jsonb_build_object('ok', true, 'banner_image_url', v_banner);
end;
$$;

revoke execute on function public.replace_league_tournaments(uuid, uuid[]) from public;
revoke execute on function public.replace_league_tournaments(uuid, uuid[]) from anon;
revoke execute on function public.replace_league_tournaments(uuid, uuid[]) from authenticated;
grant execute on function public.replace_league_tournaments(uuid, uuid[]) to service_role;

revoke execute on function public.save_league_admin(uuid, uuid, text, text, text, text, text, integer, timestamptz, timestamptz, uuid[]) from public;
revoke execute on function public.save_league_admin(uuid, uuid, text, text, text, text, text, integer, timestamptz, timestamptz, uuid[]) from anon;
revoke execute on function public.save_league_admin(uuid, uuid, text, text, text, text, text, integer, timestamptz, timestamptz, uuid[]) from authenticated;
grant execute on function public.save_league_admin(uuid, uuid, text, text, text, text, text, integer, timestamptz, timestamptz, uuid[]) to service_role;

revoke execute on function public.set_league_tournaments_admin(uuid, uuid, uuid[]) from public;
revoke execute on function public.set_league_tournaments_admin(uuid, uuid, uuid[]) from anon;
revoke execute on function public.set_league_tournaments_admin(uuid, uuid, uuid[]) from authenticated;
grant execute on function public.set_league_tournaments_admin(uuid, uuid, uuid[]) to service_role;

revoke execute on function public.delete_league_admin(uuid, uuid) from public;
revoke execute on function public.delete_league_admin(uuid, uuid) from anon;
revoke execute on function public.delete_league_admin(uuid, uuid) from authenticated;
grant execute on function public.delete_league_admin(uuid, uuid) to service_role;
