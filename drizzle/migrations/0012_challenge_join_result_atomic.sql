-- Challenge participation, joining, completion/payout and cancellation/refund.
-- All money movement goes through add_coins inside SECURITY DEFINER RPCs.

alter table public.challenges add column if not exists updated_at timestamptz not null default now();
alter table public.challenges add column if not exists completed_at timestamptz;
alter table public.challenges add column if not exists completed_by uuid references auth.users(id) on delete set null;
alter table public.challenges add column if not exists result_idempotency_key uuid;
alter table public.challenges add column if not exists cancelled_at timestamptz;
alter table public.challenges add column if not exists cancelled_by uuid references auth.users(id) on delete set null;
alter table public.challenges add column if not exists cancel_idempotency_key uuid;

create table if not exists public.challenge_participants (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_fee_paid integer not null check (entry_fee_paid >= 0),
  prize_won integer not null default 0 check (prize_won >= 0),
  result_recorded boolean not null default false,
  refunded_at timestamptz,
  idempotency_key uuid not null,
  joined_at timestamptz not null default now(),
  constraint challenge_participants_challenge_user_key unique (challenge_id, user_id),
  constraint challenge_participants_user_idempotency_key unique (user_id, idempotency_key)
);

create index if not exists challenge_participants_challenge_idx
  on public.challenge_participants (challenge_id);
create index if not exists challenge_participants_user_idx
  on public.challenge_participants (user_id);

alter table public.challenge_participants enable row level security;
create policy "Challenge participants are readable by signed-in players"
  on public.challenge_participants for select
  to authenticated
  using (true);
grant select on public.challenge_participants to authenticated;
grant all on public.challenge_participants to service_role;

-- Backfill the creator as the first paid participant on challenges created before this migration.
insert into public.challenge_participants (
  challenge_id, user_id, entry_fee_paid, idempotency_key, joined_at
)
select c.id, c.creator_id, c.entry_fee, c.idempotency_key, c.created_at
from public.challenges c
where not exists (
  select 1 from public.challenge_participants p
  where p.challenge_id = c.id and p.user_id = c.creator_id
)
on conflict do nothing;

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

create or replace function public.complete_challenge_atomic(
  _challenge_id uuid,
  _admin_id uuid,
  _winner_ids uuid[],
  _idempotency_key uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_challenge public.challenges%rowtype;
  v_capacity integer;
  v_required_winners integer;
  v_count integer;
  v_prize integer;
  v_total_paid integer := 0;
  v_base integer;
  v_remainder integer;
  v_payout integer;
  v_user uuid;
  v_idx integer := 0;
  v_payouts jsonb := '[]'::jsonb;
begin
  if _challenge_id is null or _admin_id is null or _idempotency_key is null then
    return jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  end if;
  if not exists (
    select 1 from public.user_roles where user_id = _admin_id and role = 'admin'
  ) then
    return jsonb_build_object('ok', false, 'error', 'Only admins can publish challenge results.');
  end if;

  perform pg_advisory_xact_lock(hashtext('challenge_result:' || _challenge_id::text));
  select * into v_challenge from public.challenges where id = _challenge_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Challenge not found.');
  end if;

  if v_challenge.status = 'completed' then
    if v_challenge.result_idempotency_key = _idempotency_key then
      select
        coalesce(sum(prize_won), 0),
        coalesce(
          jsonb_agg(jsonb_build_object('user_id', user_id, 'amount', prize_won) order by joined_at)
            filter (where prize_won > 0),
          '[]'::jsonb
        )
      into v_total_paid, v_payouts
      from public.challenge_participants
      where challenge_id = _challenge_id;
      return jsonb_build_object(
        'ok', true,
        'duplicate', true,
        'total_paid', v_total_paid,
        'payouts', v_payouts
      );
    end if;
    return jsonb_build_object('ok', false, 'error', 'This challenge is already completed and prizes were paid.');
  end if;
  if v_challenge.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'error', 'Cancelled challenges cannot be completed.');
  end if;
  if _winner_ids is null then
    return jsonb_build_object('ok', false, 'error', 'Choose the winning player.');
  end if;

  v_capacity := case v_challenge.format when '1v1' then 2 else 4 end;
  v_required_winners := case v_challenge.format when '1v1' then 1 else 2 end;
  select count(*) into v_count from public.challenge_participants
    where challenge_id = _challenge_id and refunded_at is null;
  if v_count < v_capacity then
    return jsonb_build_object('ok', false, 'error', 'All player slots must be filled before results are published.');
  end if;
  if cardinality(_winner_ids) <> v_required_winners then
    return jsonb_build_object(
      'ok', false,
      'error', 'Choose exactly ' || v_required_winners || ' winner' || case when v_required_winners > 1 then 's' else '' end || '.'
    );
  end if;
  if (select count(distinct x) from unnest(_winner_ids) x) <> v_required_winners then
    return jsonb_build_object('ok', false, 'error', 'Each winner can only be selected once.');
  end if;

  foreach v_user in array _winner_ids loop
    if not exists (
      select 1 from public.challenge_participants
      where challenge_id = _challenge_id and user_id = v_user and refunded_at is null
    ) then
      return jsonb_build_object('ok', false, 'error', 'Every winner must be a participant in this challenge.');
    end if;
  end loop;

  v_prize := floor((v_challenge.entry_fee * v_capacity)::numeric * 0.90)::integer;
  v_base := v_prize / v_required_winners;
  v_remainder := v_prize % v_required_winners;
  v_idx := 0;

  foreach v_user in array _winner_ids loop
    v_payout := v_base + case when v_idx < v_remainder then 1 else 0 end;
    update public.challenge_participants
    set prize_won = v_payout, result_recorded = true
    where challenge_id = _challenge_id and user_id = v_user;
    if v_payout > 0 then
      perform public.add_coins(
        v_user,
        v_payout,
        'challenge_prize',
        'Challenge prize (' || left(_challenge_id::text, 8) || ')'
      );
    end if;
    insert into public.challenge_audit_log (challenge_id, user_id, action, details)
    values (
      _challenge_id,
      v_user,
      'challenge_prize_paid',
      jsonb_build_object(
        'amount', v_payout,
        'prize', v_prize,
        'winner_index', v_idx,
        'admin_id', _admin_id,
        'idempotency_key', _idempotency_key
      )
    );
    v_total_paid := v_total_paid + v_payout;
    v_payouts := v_payouts || jsonb_build_array(
      jsonb_build_object('user_id', v_user, 'amount', v_payout)
    );
    v_idx := v_idx + 1;
  end loop;

  update public.challenge_participants
  set result_recorded = true
  where challenge_id = _challenge_id;

  update public.challenges
  set prize = v_prize,
      status = 'completed',
      completed_at = now(),
      completed_by = _admin_id,
      result_idempotency_key = _idempotency_key,
      updated_at = now()
  where id = _challenge_id;

  insert into public.challenge_audit_log (challenge_id, user_id, action, details)
  values (
    _challenge_id,
    _admin_id,
    'challenge_completed',
    jsonb_build_object(
      'prize', v_prize,
      'total_paid', v_total_paid,
      'winners', _winner_ids,
      'payouts', v_payouts,
      'idempotency_key', _idempotency_key
    )
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'total_paid', v_total_paid,
    'payouts', v_payouts
  );
exception
  when others then
    return jsonb_build_object('ok', false, 'error', 'Could not complete this challenge. Please try again.');
end;
$$;

create or replace function public.cancel_challenge_atomic(
  _challenge_id uuid,
  _actor_id uuid,
  _idempotency_key uuid,
  _reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_challenge public.challenges%rowtype;
  v_participant public.challenge_participants%rowtype;
  v_refunded_count integer := 0;
  v_refunded_total integer := 0;
begin
  if _challenge_id is null or _actor_id is null or _idempotency_key is null then
    return jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  end if;

  perform pg_advisory_xact_lock(hashtext('challenge_cancel:' || _challenge_id::text));
  select * into v_challenge from public.challenges where id = _challenge_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Challenge not found.');
  end if;

  if v_challenge.status = 'cancelled' then
    if v_challenge.cancel_idempotency_key = _idempotency_key then
      select count(*), coalesce(sum(entry_fee_paid), 0)
      into v_refunded_count, v_refunded_total
      from public.challenge_participants
      where challenge_id = _challenge_id and refunded_at is not null;
      return jsonb_build_object(
        'ok', true,
        'duplicate', true,
        'refunded_count', v_refunded_count,
        'refunded_total', v_refunded_total
      );
    end if;
    return jsonb_build_object('ok', false, 'error', 'This challenge was already cancelled.');
  end if;
  if v_challenge.status = 'completed' then
    return jsonb_build_object('ok', false, 'error', 'Completed challenges cannot be cancelled.');
  end if;
  if v_challenge.completed_at is not null then
    return jsonb_build_object('ok', false, 'error', 'Completed challenges cannot be cancelled.');
  end if;
  if _actor_id <> v_challenge.creator_id and not exists (
    select 1 from public.user_roles where user_id = _actor_id and role = 'admin'
  ) then
    return jsonb_build_object('ok', false, 'error', 'You are not allowed to cancel this challenge.');
  end if;

  for v_participant in
    select * from public.challenge_participants
    where challenge_id = _challenge_id
    order by joined_at
    for update
  loop
    if v_participant.refunded_at is null then
      if v_participant.entry_fee_paid > 0 then
        perform public.add_coins(
          v_participant.user_id,
          v_participant.entry_fee_paid,
          'challenge_refund',
          'Challenge cancelled — entry fee refunded (' || left(_challenge_id::text, 8) || ')'
        );
      end if;
      update public.challenge_participants
      set refunded_at = now()
      where id = v_participant.id;
      insert into public.challenge_audit_log (challenge_id, user_id, action, details)
      values (
        _challenge_id,
        v_participant.user_id,
        'challenge_refund',
        jsonb_build_object(
          'amount', v_participant.entry_fee_paid,
          'reason', _reason,
          'actor_id', _actor_id,
          'idempotency_key', _idempotency_key
        )
      );
      v_refunded_count := v_refunded_count + 1;
      v_refunded_total := v_refunded_total + v_participant.entry_fee_paid;
    end if;
  end loop;

  update public.challenges
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = _actor_id,
      cancel_idempotency_key = _idempotency_key,
      updated_at = now()
  where id = _challenge_id;

  insert into public.challenge_audit_log (challenge_id, user_id, action, details)
  values (
    _challenge_id,
    _actor_id,
    'challenge_cancelled',
    jsonb_build_object(
      'refunded_count', v_refunded_count,
      'refunded_total', v_refunded_total,
      'reason', _reason,
      'actor_id', _actor_id,
      'idempotency_key', _idempotency_key
    )
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'refunded_count', v_refunded_count,
    'refunded_total', v_refunded_total
  );
exception
  when others then
    return jsonb_build_object('ok', false, 'error', 'Could not cancel this challenge. Please try again.');
end;
$$;

revoke execute on function public.join_challenge_atomic(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.join_challenge_atomic(uuid, uuid, uuid)
  to service_role;

revoke execute on function public.complete_challenge_atomic(uuid, uuid, uuid[], uuid)
  from public, anon, authenticated;
grant execute on function public.complete_challenge_atomic(uuid, uuid, uuid[], uuid)
  to service_role;

revoke execute on function public.cancel_challenge_atomic(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.cancel_challenge_atomic(uuid, uuid, uuid, text)
  to service_role;
