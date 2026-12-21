-- User-facing wording only. Table, column, function and identifier names stay unchanged.

UPDATE public.wallet_transactions
SET description = regexp_replace(
  regexp_replace(
    regexp_replace(description, '\mRoyal coins\M', 'Royal Coins', 'g'),
    '(?i)(?<!royal )\mcoins\M', 'Royal Coins', 'g'
  ),
  '(?i)(?<!royal )\mcoin\M', 'Royal Coin', 'g'
)
WHERE description IS NOT NULL;

UPDATE public.notifications
SET body = regexp_replace(
  regexp_replace(
    regexp_replace(body, '\mRoyal coins\M', 'Royal Coins', 'g'),
    '(?i)(?<!royal )\mcoins\M', 'Royal Coins', 'g'
  ),
  '(?i)(?<!royal )\mcoin\M', 'Royal Coin', 'g'
)
WHERE body IS NOT NULL;

UPDATE public.app_settings
SET terms = regexp_replace(
  regexp_replace(
    regexp_replace(terms, '\mRoyal coins\M', 'Royal Coins', 'g'),
    '(?i)(?<!royal )\mcoins\M', 'Royal Coins', 'g'
  ),
  '(?i)(?<!royal )\mcoin\M', 'Royal Coin', 'g'
)
WHERE terms IS NOT NULL;

CREATE OR REPLACE FUNCTION public.join_tournament_atomic(_user_id uuid, _tournament_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; p record; n integer;
BEGIN
  SELECT * INTO t FROM public.tournaments WHERE id = _tournament_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Tournament not found.'); END IF;
  IF t.status <> 'upcoming' THEN RETURN jsonb_build_object('ok', false, 'error', 'Registration is closed for this tournament.'); END IF;
  IF now() >= COALESCE(t.registration_closes_at, t.start_time) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Registration has closed for this tournament.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_entries WHERE tournament_id = _tournament_id AND user_id = _user_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You already joined this tournament.');
  END IF;
  SELECT count(*) INTO n FROM public.tournament_entries WHERE tournament_id = _tournament_id;
  IF n >= t.total_slots THEN RETURN jsonb_build_object('ok', false, 'error', 'All slots are full.'); END IF;
  SELECT * INTO p FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND OR p.banned THEN RETURN jsonb_build_object('ok', false, 'error', 'Account unavailable.'); END IF;
  IF p.game_uid IS NULL OR p.game_name IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Add your Game UID and in-game name first.');
  END IF;
  IF p.coins < t.entry_fee THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Not enough Royal Coins. Entry fee is ' || t.entry_fee || ' Royal Coins.');
  END IF;
  INSERT INTO public.tournament_entries (tournament_id, user_id, ingame_name, game_uid)
    VALUES (_tournament_id, _user_id, p.game_name, p.game_uid);
  IF t.entry_fee > 0 THEN
    PERFORM public.add_coins(_user_id, -t.entry_fee, 'entry_fee', 'Entry fee — ' || t.title);
  END IF;
  RETURN jsonb_build_object('ok', true);
END; $$;

CREATE OR REPLACE FUNCTION public.redeem_code_atomic(_user_id uuid, _code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; n integer; total integer;
BEGIN
  SELECT * INTO c FROM public.redeem_codes WHERE code = upper(_code) FOR UPDATE;
  IF NOT FOUND OR NOT c.active THEN RETURN jsonb_build_object('ok', false, 'error', 'This code is not valid.'); END IF;
  IF EXISTS (SELECT 1 FROM public.redeem_claims WHERE code_id = c.id AND user_id = _user_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You already used this code.');
  END IF;
  SELECT count(*) INTO n FROM public.redeem_claims WHERE code_id = c.id;
  IF n >= c.max_claims THEN RETURN jsonb_build_object('ok', false, 'error', 'This code has been fully claimed.'); END IF;
  IF c.min_deposit > 0 THEN
    SELECT COALESCE(sum(amount), 0) INTO total FROM public.deposits WHERE user_id = _user_id AND status = 'approved';
    IF total < c.min_deposit THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Add money worth ' || c.min_deposit || ' Royal Coins in total to unlock this code.');
    END IF;
  END IF;
  INSERT INTO public.redeem_claims (code_id, user_id, amount) VALUES (c.id, _user_id, c.amount);
  PERFORM public.add_coins(_user_id, c.amount, 'code', 'Redeem code ' || c.code);
  RETURN jsonb_build_object('ok', true, 'amount', c.amount);
END; $$;

CREATE OR REPLACE FUNCTION public.request_withdrawal_atomic(_user_id uuid, _amount integer, _upi text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; m integer;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND OR p.banned THEN RETURN jsonb_build_object('ok', false, 'error', 'Account unavailable.'); END IF;
  SELECT COALESCE(min_withdraw, 30) INTO m FROM public.app_settings WHERE id = 1;
  m := COALESCE(m, 30);
  IF _amount < m THEN RETURN jsonb_build_object('ok', false, 'error', 'Minimum withdrawal is ' || m || ' Royal Coins.'); END IF;
  IF EXISTS (SELECT 1 FROM public.withdrawals WHERE user_id = _user_id AND status = 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You already have a withdrawal waiting for review.');
  END IF;
  IF p.coins < _amount THEN RETURN jsonb_build_object('ok', false, 'error', 'Not enough Royal Coins in your wallet.'); END IF;
  INSERT INTO public.withdrawals (user_id, amount, upi_id) VALUES (_user_id, _amount, _upi);
  PERFORM public.add_coins(_user_id, -_amount, 'withdraw_hold', 'Withdrawal requested to ' || _upi);
  RETURN jsonb_build_object('ok', true);
END; $$;

CREATE OR REPLACE FUNCTION public.pay_tournament_prizes(_tournament_id uuid, _admin_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; e record; total integer := 0; n integer := 0;
BEGIN
  SELECT * INTO t FROM public.tournaments WHERE id = _tournament_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Tournament not found.'); END IF;
  IF t.prizes_paid_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Prizes were already paid for this tournament.'); END IF;
  FOR e IN SELECT * FROM public.tournament_entries WHERE tournament_id = _tournament_id FOR UPDATE LOOP
    UPDATE public.tournament_entries SET result_recorded = true WHERE id = e.id;
    PERFORM public.notify(e.user_id, 'Results published', t.title || ': results are out.', 'results', 'results:' || e.id);
    IF e.coins_won > 0 THEN
      PERFORM public.add_coins(e.user_id, e.coins_won, 'prize', 'Prize — ' || t.title);
      PERFORM public.notify(e.user_id, 'Prize credited', e.coins_won || ' Royal Coins added for ' || t.title || '.', 'prize', 'prize:' || e.id);
      total := total + e.coins_won; n := n + 1;
    END IF;
  END LOOP;
  UPDATE public.tournaments SET prizes_paid_at = now(), status = 'completed' WHERE id = _tournament_id;
  UPDATE public.result_submissions SET status = 'reviewed' WHERE tournament_id = _tournament_id;
  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (_admin_id, 'prizes_paid', 'tournament', _tournament_id::text, jsonb_build_object('total', total, 'winners', n, 'title', t.title));
  RETURN jsonb_build_object('ok', true, 'total', total, 'winners', n);
END; $$;

CREATE OR REPLACE FUNCTION public.pay_referral(_referral_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; bonus integer; uname text;
BEGIN
  SELECT * INTO r FROM public.referrals WHERE id = _referral_id FOR UPDATE;
  IF NOT FOUND OR r.status = 'rewarded' THEN RETURN jsonb_build_object('ok', false, 'error', 'Already handled.'); END IF;
  SELECT COALESCE(referral_bonus, 5) INTO bonus FROM public.app_settings WHERE id = 1;
  bonus := COALESCE(bonus, 5);
  SELECT username INTO uname FROM public.profiles WHERE id = r.referred_id;
  PERFORM public.add_coins(r.referrer_id, bonus, 'referral_bonus', 'Referral bonus — ' || COALESCE(uname, 'friend') || ' added 10 or more Royal Coins');
  PERFORM public.add_coins(r.referred_id, bonus, 'referral_bonus', 'Referral bonus — first add of 10 or more Royal Coins');
  UPDATE public.referrals SET status = 'rewarded', rewarded_at = now() WHERE id = r.id;
  PERFORM public.notify(r.referrer_id, 'Referral reward credited', bonus || ' Royal Coins added — ' || COALESCE(uname, 'your friend') || ' made their first add.', 'referral', 'ref-paid-a:' || r.id);
  PERFORM public.notify(r.referred_id, 'Referral reward credited', bonus || ' Royal Coins added for your first add.', 'referral', 'ref-paid-b:' || r.id);
  RETURN jsonb_build_object('ok', true);
END; $function$;

REVOKE EXECUTE ON FUNCTION public.join_tournament_atomic(uuid, uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.redeem_code_atomic(uuid, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.request_withdrawal_atomic(uuid, integer, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pay_tournament_prizes(uuid, uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pay_referral(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_tournament_atomic(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.redeem_code_atomic(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.request_withdrawal_atomic(uuid, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pay_tournament_prizes(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pay_referral(uuid) TO service_role;
