-- Challenge creation: server-calculated prize, creator entry-fee debit,
-- idempotency and audit logging.

alter table public.challenges add column if not exists idempotency_key uuid;
update public.challenges set idempotency_key = gen_random_uuid() where idempotency_key is null;
alter table public.challenges alter column idempotency_key set default gen_random_uuid();
alter table public.challenges alter column idempotency_key set not null;

create unique index if not exists challenges_creator_idempotency_key_idx
  on public.challenges (creator_id, idempotency_key);

alter table public.challenges drop constraint if exists challenges_check;
alter table public.challenges drop constraint if exists challenges_prize_check;
alter table public.challenges
  add constraint challenges_prize_check
  check (
    prize = floor(
      (entry_fee::numeric * case format when '1v1' then 2 when '2v2' then 4 end) * 0.90
    )::integer
  );

create table if not exists public.challenge_audit_log (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid references public.challenges(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists challenge_audit_log_challenge_idx
  on public.challenge_audit_log (challenge_id);
create index if not exists challenge_audit_log_user_created_idx
  on public.challenge_audit_log (user_id, created_at desc);

alter table public.challenge_audit_log enable row level security;
grant all on public.challenge_audit_log to service_role;

create or replace function public.create_challenge_atomic(
  _user_id uuid,
  _mode text,
  _format text,
  _headshot_only boolean,
  _entry_fee integer,
  _idempotency_key uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_players integer;
  v_total integer;
  v_prize integer;
  v_commission integer;
  v_profile record;
  v_existing public.challenges%rowtype;
  v_challenge public.challenges%rowtype;
  v_new_balance integer;
begin
  if _user_id is null or _idempotency_key is null then
    return jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  end if;
  if _mode is null or _mode not in ('cs', 'lw') then
    return jsonb_build_object('ok', false, 'error', 'Choose Clash Squad or Lone Wolf.');
  end if;
  if _format is null or _format not in ('1v1', '2v2') then
    return jsonb_build_object('ok', false, 'error', 'Choose 1v1 or 2v2.');
  end if;
  if _headshot_only is null then
    return jsonb_build_object('ok', false, 'error', 'Choose whether only headshots count.');
  end if;
  if _entry_fee is null or _entry_fee < 5 or _entry_fee > 100000 then
    return jsonb_build_object('ok', false, 'error', 'Entry fee must be between 5 and 100,000 Royal Coins.');
  end if;

  -- Serialize retries with the same idempotency key for this creator.
  perform pg_advisory_xact_lock(hashtext(_user_id::text || ':' || _idempotency_key::text));

  select * into v_existing
  from public.challenges
  where creator_id = _user_id and idempotency_key = _idempotency_key;

  if found then
    v_players := case v_existing.format when '1v1' then 2 else 4 end;
    v_total := v_existing.entry_fee * v_players;
    select coins into v_new_balance from public.profiles where id = _user_id;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'coin_balance', v_new_balance,
      'total_entry_fees', v_total,
      'commission', v_total - v_existing.prize,
      'challenge', jsonb_build_object(
        'id', v_existing.id,
        'creator_id', v_existing.creator_id,
        'mode', v_existing.mode,
        'format', v_existing.format,
        'headshot_only', v_existing.headshot_only,
        'entry_fee', v_existing.entry_fee,
        'prize', v_existing.prize,
        'status', v_existing.status,
        'created_at', v_existing.created_at
      )
    );
  end if;

  select * into v_profile from public.profiles where id = _user_id for update;
  if not found or v_profile.banned then
    return jsonb_build_object('ok', false, 'error', 'Your account is unavailable. Please contact support.');
  end if;
  if v_profile.coins < _entry_fee then
    return jsonb_build_object(
      'ok', false,
      'error', 'Not enough Royal Coins. You need ' || _entry_fee || ' Royal Coins to create this challenge.'
    );
  end if;

  v_players := case _format when '1v1' then 2 else 4 end;
  v_total := _entry_fee * v_players;
  v_prize := floor(v_total::numeric * 0.90)::integer;
  v_commission := v_total - v_prize;

  insert into public.challenges (
    creator_id, mode, format, headshot_only, entry_fee, prize, status, idempotency_key
  ) values (
    _user_id, _mode, _format, _headshot_only, _entry_fee, v_prize, 'open', _idempotency_key
  ) returning * into v_challenge;

  -- The creator pays the entry fee; add_coins writes the ledger row too.
  v_new_balance := public.add_coins(
    _user_id,
    -_entry_fee,
    'challenge_entry',
    'Challenge entry fee (' || left(v_challenge.id::text, 8) || ')'
  );

  insert into public.challenge_audit_log (challenge_id, user_id, action, details)
  values (
    v_challenge.id,
    _user_id,
    'challenge_created',
    jsonb_build_object(
      'mode', _mode,
      'format', _format,
      'headshot_only', _headshot_only,
      'player_count', v_players,
      'entry_fee', _entry_fee,
      'total_entry_fees', v_total,
      'commission', v_commission,
      'prize', v_prize,
      'idempotency_key', _idempotency_key,
      'coins_before', v_profile.coins,
      'coins_after', v_new_balance
    )
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'coin_balance', v_new_balance,
    'total_entry_fees', v_total,
    'commission', v_commission,
    'challenge', jsonb_build_object(
      'id', v_challenge.id,
      'creator_id', v_challenge.creator_id,
      'mode', v_challenge.mode,
      'format', v_challenge.format,
      'headshot_only', v_challenge.headshot_only,
      'entry_fee', v_challenge.entry_fee,
      'prize', v_challenge.prize,
      'status', v_challenge.status,
      'created_at', v_challenge.created_at
    )
  );
exception
  when unique_violation then
    select * into v_existing
    from public.challenges
    where creator_id = _user_id and idempotency_key = _idempotency_key;
    if found then
      v_players := case v_existing.format when '1v1' then 2 else 4 end;
      v_total := v_existing.entry_fee * v_players;
      return jsonb_build_object(
        'ok', true,
        'duplicate', true,
        'total_entry_fees', v_total,
        'commission', v_total - v_existing.prize,
        'challenge', jsonb_build_object(
          'id', v_existing.id,
          'creator_id', v_existing.creator_id,
          'mode', v_existing.mode,
          'format', v_existing.format,
          'headshot_only', v_existing.headshot_only,
          'entry_fee', v_existing.entry_fee,
          'prize', v_existing.prize,
          'status', v_existing.status,
          'created_at', v_existing.created_at
        )
      );
    end if;
    return jsonb_build_object('ok', false, 'error', 'Could not create challenge. Please try again.');
  when others then
    return jsonb_build_object('ok', false, 'error', 'Could not create challenge. Please try again.');
end;
$$;

revoke execute on function public.create_challenge_atomic(uuid, text, text, boolean, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.create_challenge_atomic(uuid, text, text, boolean, integer, uuid)
  to service_role;
