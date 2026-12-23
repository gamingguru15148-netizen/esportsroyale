-- Part 3 of 4: pending challenge migrations for Supabase SQL Editor.
-- Run part1, then part2, then part3, then part4 (in order). Each part is safe to re-run.

begin;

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


-- ===== 20261223100000_challenge_room_details.sql =====
-- Challenge room credentials: never stored on public challenge rows.
-- Only joined, non-refunded participants can read them; admins save them through an RPC.


commit;
