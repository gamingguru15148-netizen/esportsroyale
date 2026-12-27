-- Friend requests and simple 1:1 chat between accepted friends.
-- Reads go directly to the signed-in player through row level security (for Realtime updates);
-- all writes go through the player server functions (service role) which call the RPCs below.

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (sender_id <> receiver_id)
);

create unique index if not exists friend_requests_pending_pair_idx
  on public.friend_requests (sender_id, receiver_id)
  where status = 'pending';

create index if not exists friend_requests_receiver_idx
  on public.friend_requests (receiver_id, status);

create index if not exists friend_requests_sender_idx
  on public.friend_requests (sender_id, status);

alter table public.friend_requests enable row level security;

drop policy if exists "Players can view their own friend requests" on public.friend_requests;
create policy "Players can view their own friend requests"
  on public.friend_requests for select
  to authenticated
  using (sender_id = auth.uid() or receiver_id = auth.uid());

grant select on public.friend_requests to authenticated;
grant all on public.friend_requests to service_role;

create table if not exists public.friend_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);

create index if not exists friend_messages_pair_idx
  on public.friend_messages (sender_id, recipient_id, created_at desc);

create index if not exists friend_messages_recipient_unread_idx
  on public.friend_messages (recipient_id, read_at)
  where read_at is null;

alter table public.friend_messages enable row level security;

drop policy if exists "Players can view their own friend messages" on public.friend_messages;
create policy "Players can view their own friend messages"
  on public.friend_messages for select
  to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());

grant select on public.friend_messages to authenticated;
grant all on public.friend_messages to service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests'
    ) then
      alter publication supabase_realtime add table public.friend_requests;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_messages'
    ) then
      alter publication supabase_realtime add table public.friend_messages;
    end if;
  end if;
end $$;

create or replace function public.send_friend_request(_user_id uuid, _target_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.friend_requests%rowtype;
begin
  if _user_id is null or _target_id is null then
    return jsonb_build_object('ok', false, 'error', 'Choose a player first.');
  end if;

  if _user_id = _target_id then
    return jsonb_build_object('ok', false, 'error', 'You cannot add yourself as a friend.');
  end if;

  if not exists (
    select 1 from public.profiles where id = _target_id and banned = false
  ) then
    return jsonb_build_object('ok', false, 'error', 'Player not found.');
  end if;

  if exists (
    select 1 from public.friend_requests
    where status = 'accepted'
      and (
        (sender_id = _user_id and receiver_id = _target_id)
        or (sender_id = _target_id and receiver_id = _user_id)
      )
  ) then
    return jsonb_build_object('ok', true, 'status', 'accepted', 'already', true);
  end if;

  select * into v_request
  from public.friend_requests
  where status = 'pending'
    and sender_id = _target_id
    and receiver_id = _user_id
  limit 1;

  if found then
    update public.friend_requests
    set status = 'accepted', responded_at = now()
    where id = v_request.id;
    return jsonb_build_object('ok', true, 'status', 'accepted', 'id', v_request.id);
  end if;

  select * into v_request
  from public.friend_requests
  where status = 'pending'
    and sender_id = _user_id
    and receiver_id = _target_id
  limit 1;

  if found then
    return jsonb_build_object('ok', true, 'status', 'pending', 'id', v_request.id, 'already', true);
  end if;

  insert into public.friend_requests (sender_id, receiver_id)
  values (_user_id, _target_id)
  returning * into v_request;

  return jsonb_build_object('ok', true, 'status', 'pending', 'id', v_request.id);
end;
$$;

create or replace function public.respond_friend_request(
  _user_id uuid,
  _request_id uuid,
  _accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.friend_requests%rowtype;
begin
  if _user_id is null or _request_id is null then
    return jsonb_build_object('ok', false, 'error', 'This friend request is no longer available.');
  end if;

  select * into v_request
  from public.friend_requests
  where id = _request_id
    and receiver_id = _user_id
    and status = 'pending'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'This friend request is no longer available.');
  end if;

  if coalesce(_accept, false) then
    if exists (
      select 1 from public.friend_requests
      where status = 'accepted'
        and (
          (sender_id = v_request.sender_id and receiver_id = v_request.receiver_id)
          or (sender_id = v_request.receiver_id and receiver_id = v_request.sender_id)
        )
    ) then
      delete from public.friend_requests where id = v_request.id;
      return jsonb_build_object('ok', true, 'status', 'accepted');
    end if;

    update public.friend_requests
    set status = 'accepted', responded_at = now()
    where id = v_request.id;
    return jsonb_build_object('ok', true, 'status', 'accepted');
  end if;

  update public.friend_requests
  set status = 'declined', responded_at = now()
  where id = v_request.id;
  return jsonb_build_object('ok', true, 'status', 'declined');
end;
$$;

create or replace function public.remove_friend(_user_id uuid, _other_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if _user_id is null or _other_id is null or _user_id = _other_id then
    return jsonb_build_object('ok', false, 'error', 'Choose a friend to remove.');
  end if;

  delete from public.friend_requests
  where status in ('pending', 'accepted')
    and (
      (sender_id = _user_id and receiver_id = _other_id)
      or (sender_id = _other_id and receiver_id = _user_id)
    );

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.send_friend_message(
  _user_id uuid,
  _recipient_id uuid,
  _body text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(_body, ''));
  v_message public.friend_messages%rowtype;
begin
  if _user_id is null or _recipient_id is null then
    return jsonb_build_object('ok', false, 'error', 'Choose a friend to message.');
  end if;

  if _user_id = _recipient_id then
    return jsonb_build_object('ok', false, 'error', 'You cannot message yourself.');
  end if;

  if char_length(v_body) < 1 then
    return jsonb_build_object('ok', false, 'error', 'Write a message first.');
  end if;

  if char_length(v_body) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'Keep messages under 1000 characters.');
  end if;

  if not exists (
    select 1 from public.friend_requests
    where status = 'accepted'
      and (
        (sender_id = _user_id and receiver_id = _recipient_id)
        or (sender_id = _recipient_id and receiver_id = _user_id)
      )
  ) then
    return jsonb_build_object('ok', false, 'error', 'You can only message accepted friends.');
  end if;

  insert into public.friend_messages (sender_id, recipient_id, body)
  values (_user_id, _recipient_id, v_body)
  returning * into v_message;

  return jsonb_build_object(
    'ok', true,
    'message', jsonb_build_object(
      'id', v_message.id,
      'sender_id', v_message.sender_id,
      'recipient_id', v_message.recipient_id,
      'body', v_message.body,
      'created_at', v_message.created_at,
      'read_at', v_message.read_at
    )
  );
end;
$$;

create or replace function public.mark_friend_messages_read(_user_id uuid, _friend_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if _user_id is null or _friend_id is null then
    return jsonb_build_object('ok', true, 'updated', 0);
  end if;

  update public.friend_messages
  set read_at = now()
  where recipient_id = _user_id
    and sender_id = _friend_id
    and read_at is null;

  return jsonb_build_object('ok', true, 'updated', 0);
end;
$$;

revoke execute on function public.send_friend_request(uuid, uuid) from public;
revoke execute on function public.send_friend_request(uuid, uuid) from anon;
revoke execute on function public.send_friend_request(uuid, uuid) from authenticated;
grant execute on function public.send_friend_request(uuid, uuid) to service_role;

revoke execute on function public.respond_friend_request(uuid, uuid, boolean) from public;
revoke execute on function public.respond_friend_request(uuid, uuid, boolean) from anon;
revoke execute on function public.respond_friend_request(uuid, uuid, boolean) from authenticated;
grant execute on function public.respond_friend_request(uuid, uuid, boolean) to service_role;

revoke execute on function public.remove_friend(uuid, uuid) from public;
revoke execute on function public.remove_friend(uuid, uuid) from anon;
revoke execute on function public.remove_friend(uuid, uuid) from authenticated;
grant execute on function public.remove_friend(uuid, uuid) to service_role;

revoke execute on function public.send_friend_message(uuid, uuid, text) from public;
revoke execute on function public.send_friend_message(uuid, uuid, text) from anon;
revoke execute on function public.send_friend_message(uuid, uuid, text) from authenticated;
grant execute on function public.send_friend_message(uuid, uuid, text) to service_role;

revoke execute on function public.mark_friend_messages_read(uuid, uuid) from public;
revoke execute on function public.mark_friend_messages_read(uuid, uuid) from anon;
revoke execute on function public.mark_friend_messages_read(uuid, uuid) from authenticated;
grant execute on function public.mark_friend_messages_read(uuid, uuid) to service_role;
