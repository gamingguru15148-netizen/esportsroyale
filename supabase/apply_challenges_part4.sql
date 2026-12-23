-- Part 4 of 4: pending challenge migrations for Supabase SQL Editor.
-- Run part1, then part2, then part3, then part4 (in order). Each part is safe to re-run.

begin;

create table if not exists public.challenge_room_details (
  challenge_id uuid primary key references public.challenges(id) on delete cascade,
  room_id text not null check (char_length(btrim(room_id)) between 1 and 120),
  room_password text not null check (char_length(btrim(room_password)) between 1 and 120),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.challenge_room_details enable row level security;

drop policy if exists "Challenge room details are readable by joined players" on public.challenge_room_details;
create policy "Challenge room details are readable by joined players"
  on public.challenge_room_details for select
  to authenticated
  using (
    exists (
      select 1
      from public.challenge_participants p
      where p.challenge_id = challenge_room_details.challenge_id
        and p.user_id = auth.uid()
        and p.refunded_at is null
    )
  );

grant select on public.challenge_room_details to authenticated;
grant all on public.challenge_room_details to service_role;

create or replace function public.save_challenge_room(
  _challenge_id uuid,
  _admin_id uuid,
  _room_id text,
  _room_password text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_id text := btrim(coalesce(_room_id, ''));
  v_room_password text := btrim(coalesce(_room_password, ''));
  v_status text;
  v_updated_at timestamptz;
begin
  if _challenge_id is null or _admin_id is null then
    return jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  end if;

  if not exists (
    select 1 from public.user_roles where user_id = _admin_id and role = 'admin'
  ) then
    return jsonb_build_object('ok', false, 'error', 'Only admins can share room details.');
  end if;

  if char_length(v_room_id) < 1 or char_length(v_room_id) > 120 then
    return jsonb_build_object('ok', false, 'error', 'Enter a room ID between 1 and 120 characters.');
  end if;

  if char_length(v_room_password) < 1 or char_length(v_room_password) > 120 then
    return jsonb_build_object('ok', false, 'error', 'Enter a room password between 1 and 120 characters.');
  end if;

  select status into v_status
  from public.challenges
  where id = _challenge_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Challenge not found.');
  end if;

  if v_status <> 'accepted' then
    return jsonb_build_object('ok', false, 'error', 'Room details can only be shared once the challenge is accepted.');
  end if;

  insert into public.challenge_room_details (challenge_id, room_id, room_password, updated_by, updated_at)
  values (_challenge_id, v_room_id, v_room_password, _admin_id, now())
  on conflict (challenge_id) do update
    set room_id = excluded.room_id,
        room_password = excluded.room_password,
        updated_by = excluded.updated_by,
        updated_at = now()
  returning updated_at into v_updated_at;

  insert into public.challenge_audit_log (challenge_id, user_id, action, details)
  values (
    _challenge_id,
    _admin_id,
    'challenge_room_saved',
    jsonb_build_object('room_shared', true)
  );

  return jsonb_build_object(
    'ok', true,
    'challenge_id', _challenge_id,
    'room_id', v_room_id,
    'room_password', v_room_password,
    'updated_at', v_updated_at
  );
exception
  when others then
    return jsonb_build_object('ok', false, 'error', 'Could not save room details. Please try again.');
end;
$$;

revoke execute on function public.save_challenge_room(uuid, uuid, text, text) from public;
revoke execute on function public.save_challenge_room(uuid, uuid, text, text) from anon;
revoke execute on function public.save_challenge_room(uuid, uuid, text, text) from authenticated;
grant execute on function public.save_challenge_room(uuid, uuid, text, text) to service_role;

commit;
