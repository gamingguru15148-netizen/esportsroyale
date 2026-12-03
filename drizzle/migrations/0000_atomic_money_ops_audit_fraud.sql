ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS registration_closes_at timestamptz;
ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS rupees_per_coin numeric NOT NULL DEFAULT 1;
ALTER TABLE public.referrals ADD COLUMN IF NOT EXISTS flag_reason text;

CREATE TABLE public.action_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.action_attempts TO service_role;
ALTER TABLE public.action_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX action_attempts_user_action_idx ON public.action_attempts (user_id, action, created_at DESC);

CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL,
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.admin_audit_log TO authenticated;
GRANT ALL ON public.admin_audit_log TO service_role;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read audit log" ON public.admin_audit_log FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX admin_audit_log_created_idx ON public.admin_audit_log (created_at DESC);
CREATE INDEX admin_audit_log_action_idx ON public.admin_audit_log (action, created_at DESC);

-- Rate limit: returns true if allowed (and records the attempt)
CREATE OR REPLACE FUNCTION public.hit_rate_limit(_user_id uuid, _action text, _max integer, _window_minutes integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(_user_id::text || _action));
  SELECT count(*) INTO n FROM public.action_attempts
    WHERE user_id = _user_id AND action = _action AND created_at > now() - make_interval(mins => _window_minutes);
  IF n >= _max THEN RETURN false; END IF;
  INSERT INTO public.action_attempts (user_id, action) VALUES (_user_id, _action);
  RETURN true;
END; $$;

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
    RETURN jsonb_build_object('ok', false, 'error', 'Not enough coins. Entry fee is ' || t.entry_fee || ' coins.');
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
      RETURN jsonb_build_object('ok', false, 'error', 'Add money worth ' || c.min_deposit || ' coins in total to unlock this code.');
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
  IF _amount < m THEN RETURN jsonb_build_object('ok', false, 'error', 'Minimum withdrawal is ' || m || ' coins.'); END IF;
  IF EXISTS (SELECT 1 FROM public.withdrawals WHERE user_id = _user_id AND status = 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You already have a withdrawal waiting for review.');
  END IF;
  IF p.coins < _amount THEN RETURN jsonb_build_object('ok', false, 'error', 'Not enough coins in your wallet.'); END IF;
  INSERT INTO public.withdrawals (user_id, amount, upi_id) VALUES (_user_id, _amount, _upi);
  PERFORM public.add_coins(_user_id, -_amount, 'withdraw_hold', 'Withdrawal requested to ' || _upi);
  RETURN jsonb_build_object('ok', true);
END; $$;

CREATE OR REPLACE FUNCTION public.pay_referral(_referral_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; bonus integer; uname text;
BEGIN
  SELECT * INTO r FROM public.referrals WHERE id = _referral_id FOR UPDATE;
  IF NOT FOUND OR r.status = 'rewarded' THEN RETURN jsonb_build_object('ok', false, 'error', 'Already handled.'); END IF;
  SELECT COALESCE(referral_bonus, 5) INTO bonus FROM public.app_settings WHERE id = 1;
  bonus := COALESCE(bonus, 5);
  SELECT username INTO uname FROM public.profiles WHERE id = r.referred_id;
  PERFORM public.add_coins(r.referrer_id, bonus, 'referral_bonus', 'Referral bonus — ' || COALESCE(uname, 'friend') || ' added 10 or more coins');
  PERFORM public.add_coins(r.referred_id, bonus, 'referral_bonus', 'Referral bonus — first add of 10 or more coins');
  UPDATE public.referrals SET status = 'rewarded', rewarded_at = now() WHERE id = r.id;
  RETURN jsonb_build_object('ok', true);
END; $$;

-- Called after an approved add-money request. Pays, flags or blocks the referral.
CREATE OR REPLACE FUNCTION public.process_referral_on_deposit(_user_id uuid, _amount integer)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; a record; b record; reason text; daily integer;
BEGIN
  IF _amount < 10 THEN RETURN 'none'; END IF;
  SELECT * INTO r FROM public.referrals WHERE referred_id = _user_id FOR UPDATE;
  IF NOT FOUND OR r.status <> 'pending' THEN RETURN 'none'; END IF;
  IF r.referrer_id = r.referred_id THEN
    UPDATE public.referrals SET status = 'blocked', flag_reason = 'Self-referral' WHERE id = r.id;
    RETURN 'blocked';
  END IF;
  SELECT game_uid INTO a FROM public.profiles WHERE id = r.referrer_id;
  SELECT game_uid INTO b FROM public.profiles WHERE id = r.referred_id;
  IF a.game_uid IS NOT NULL AND a.game_uid = b.game_uid THEN
    reason := 'Same game UID as referrer';
  ELSIF EXISTS (
    SELECT 1 FROM public.withdrawals w1 JOIN public.withdrawals w2 ON lower(w1.upi_id) = lower(w2.upi_id)
    WHERE w1.user_id = r.referrer_id AND w2.user_id = r.referred_id
  ) THEN
    reason := 'Same UPI ID as referrer';
  ELSE
    SELECT count(*) INTO daily FROM public.referrals
      WHERE referrer_id = r.referrer_id AND created_at::date = r.created_at::date;
    IF daily > 5 THEN reason := 'More than 5 referrals in one day'; END IF;
  END IF;
  IF reason IS NOT NULL THEN
    UPDATE public.referrals SET status = 'flagged', flag_reason = reason WHERE id = r.id;
    RETURN 'flagged';
  END IF;
  PERFORM public.pay_referral(r.id);
  RETURN 'rewarded';
END; $$;

REVOKE EXECUTE ON FUNCTION public.hit_rate_limit(uuid, text, integer, integer) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.join_tournament_atomic(uuid, uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.redeem_code_atomic(uuid, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.request_withdrawal_atomic(uuid, integer, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pay_referral(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_referral_on_deposit(uuid, integer) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.add_coins(uuid, integer, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hit_rate_limit(uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.join_tournament_atomic(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.redeem_code_atomic(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.request_withdrawal_atomic(uuid, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pay_referral(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.process_referral_on_deposit(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.add_coins(uuid, integer, text, text) TO service_role;