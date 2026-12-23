-- Part 2 of 4: pending challenge migrations for Supabase SQL Editor.
-- Run part1, then part2, then part3, then part4 (in order). Each part is safe to re-run.

begin;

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

  insert into public.challenge_participants (
    challenge_id, user_id, entry_fee_paid, idempotency_key, joined_at
  ) values (
    v_challenge.id, _user_id, _entry_fee, _idempotency_key, v_challenge.created_at
  );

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

create or replace function public.join_challenge_atomic(
  _user_id uuid,
  _challenge_id uuid,
  _idempotency_key uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_challenge public.challenges%rowtype;
  v_existing public.challenge_participants%rowtype;
  v_profile record;
  v_capacity integer;
  v_count integer;
  v_prize integer;
  v_new_balance integer;
begin
  if _user_id is null or _challenge_id is null or _idempotency_key is null then
    return jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  end if;

  perform pg_advisory_xact_lock(hashtext('challenge_join:' || _user_id::text || ':' || _idempotency_key::text));

  select * into v_existing
  from public.challenge_participants
  where user_id = _user_id and idempotency_key = _idempotency_key;
  if found then
    if v_existing.challenge_id <> _challenge_id then
      return jsonb_build_object('ok', false, 'error', 'This request was already used for another challenge.');
    end if;
    select * into v_challenge from public.challenges where id = _challenge_id;
    select coins into v_new_balance from public.profiles where id = _user_id;
    select count(*) into v_count from public.challenge_participants
      where challenge_id = _challenge_id and refunded_at is null;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'coin_balance', v_new_balance,
      'participant_count', v_count,
      'prize', v_challenge.prize,
      'status', v_challenge.status
    );
  end if;

  select * into v_challenge from public.challenges where id = _challenge_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Challenge not found.');
  end if;
  if v_challenge.status = 'accepted' then
    return jsonb_build_object('ok', false, 'error', 'This challenge is already full.');
  end if;
  if v_challenge.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'error', 'This challenge was cancelled.');
  end if;
  if v_challenge.status = 'completed' then
    return jsonb_build_object('ok', false, 'error', 'This challenge is already finished.');
  end if;
  if v_challenge.status <> 'open' then
    return jsonb_build_object('ok', false, 'error', 'This challenge is no longer open.');
  end if;
  if v_challenge.creator_id = _user_id then
    return jsonb_build_object('ok', false, 'error', 'You created this challenge and already hold a slot.');
  end if;
  if exists (
    select 1 from public.challenge_participants
    where challenge_id = _challenge_id and user_id = _user_id
  ) then
    return jsonb_build_object('ok', false, 'error', 'You already joined this challenge.');
  end if;

  v_capacity := case v_challenge.format when '1v1' then 2 else 4 end;
  select count(*) into v_count from public.challenge_participants
    where challenge_id = _challenge_id and refunded_at is null;
  if v_count >= v_capacity then
    return jsonb_build_object('ok', false, 'error', 'This challenge is full.');
  end if;

  select * into v_profile from public.profiles where id = _user_id for update;
  if not found or v_profile.banned then
    return jsonb_build_object('ok', false, 'error', 'Your account is unavailable. Please contact support.');
  end if;
  if v_profile.coins < v_challenge.entry_fee then
    return jsonb_build_object(
      'ok', false,
      'error', 'Not enough Royal Coins. Entry fee is ' || v_challenge.entry_fee || ' Royal Coins.'
    );
  end if;

  insert into public.challenge_participants (
    challenge_id, user_id, entry_fee_paid, idempotency_key
  ) values (
    _challenge_id, _user_id, v_challenge.entry_fee, _idempotency_key
  );

  v_new_balance := public.add_coins(
    _user_id,
    -v_challenge.entry_fee,
    'challenge_entry',
    'Challenge entry fee (' || left(_challenge_id::text, 8) || ')'
  );

  v_count := v_count + 1;
  v_prize := floor((v_challenge.entry_fee * v_capacity)::numeric * 0.90)::integer;
  update public.challenges
  set prize = v_prize,
      status = case when v_count >= v_capacity then 'accepted' else 'open' end,
      updated_at = now()
  where id = _challenge_id
  returning * into v_challenge;

  insert into public.challenge_audit_log (challenge_id, user_id, action, details)
  values (
    _challenge_id,
    _user_id,
    'challenge_joined',
    jsonb_build_object(
      'entry_fee', v_challenge.entry_fee,
      'prize', v_prize,
      'participant_count', v_count,
      'max_players', v_capacity,
      'coins_before', v_profile.coins,
      'coins_after', v_new_balance,
      'idempotency_key', _idempotency_key
    )
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'coin_balance', v_new_balance,
    'participant_count', v_count,
    'prize', v_prize,
    'status', v_challenge.status
  );
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'You already joined this challenge.');
  when others then
    return jsonb_build_object('ok', false, 'error', 'Could not join this challenge. Please try again.');
end;
$$;


commit;
