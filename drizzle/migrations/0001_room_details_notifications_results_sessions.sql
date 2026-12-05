
CREATE TABLE public.room_details (
  tournament_id uuid PRIMARY KEY REFERENCES public.tournaments(id) ON DELETE CASCADE,
  room_id text,
  room_password text,
  release_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.room_details TO service_role;
ALTER TABLE public.room_details ENABLE ROW LEVEL SECURITY;

INSERT INTO public.room_details (tournament_id, room_id, room_password, release_at)
SELECT id, room_id, room_password, start_time - interval '15 minutes' FROM public.tournaments
WHERE room_id IS NOT NULL OR room_password IS NOT NULL
ON CONFLICT DO NOTHING;
UPDATE public.tournaments SET room_id = NULL, room_password = NULL WHERE room_id IS NOT NULL OR room_password IS NOT NULL;
COMMENT ON COLUMN public.tournaments.room_id IS 'DEPRECATED: moved to room_details';
COMMENT ON COLUMN public.tournaments.room_password IS 'DEPRECATED: moved to room_details';

ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS rules text;
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS prizes_paid_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS ban_reason text;
ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS announcement text;

-- Column-level read access: hide room fields and private profile/entry fields
REVOKE SELECT ON public.tournaments FROM anon, authenticated;
GRANT SELECT (id, title, game, map, mode, entry_fee, prize_pool, per_kill, total_slots, start_time, status, banner_url, created_at, registration_closes_at, rules, prizes_paid_at) ON public.tournaments TO authenticated;

REVOKE SELECT ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, username, avatar_url, created_at) ON public.profiles TO authenticated;

REVOKE SELECT ON public.tournament_entries FROM anon, authenticated;
GRANT SELECT (id, tournament_id, user_id, ingame_name, placement, kills, coins_won, result_recorded, joined_at) ON public.tournament_entries TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.profiles WHERE id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_profile() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated, service_role;

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  body text,
  type text NOT NULL DEFAULT 'info',
  dedupe_key text UNIQUE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own notifications" ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE INDEX notifications_user_created_idx ON public.notifications (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.notify(_user_id uuid, _title text, _body text, _type text, _key text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body, type, dedupe_key)
  VALUES (_user_id, _title, _body, _type, _key) ON CONFLICT (dedupe_key) DO NOTHING;
END; $$;
REVOKE EXECUTE ON FUNCTION public.notify(uuid, text, text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify(uuid, text, text, text, text) TO service_role;

CREATE TABLE public.result_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  image_path text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, user_id)
);
GRANT SELECT ON public.result_submissions TO authenticated;
GRANT ALL ON public.result_submissions TO service_role;
ALTER TABLE public.result_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own result submissions" ON public.result_submissions FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX result_submissions_user_idx ON public.result_submissions (user_id);

-- Atomic, idempotent prize payout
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
      PERFORM public.notify(e.user_id, 'Prize credited', e.coins_won || ' coins added for ' || t.title || '.', 'prize', 'prize:' || e.id);
      total := total + e.coins_won; n := n + 1;
    END IF;
  END LOOP;
  UPDATE public.tournaments SET prizes_paid_at = now(), status = 'completed' WHERE id = _tournament_id;
  UPDATE public.result_submissions SET status = 'reviewed' WHERE tournament_id = _tournament_id;
  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (_admin_id, 'prizes_paid', 'tournament', _tournament_id::text, jsonb_build_object('total', total, 'winners', n, 'title', t.title));
  RETURN jsonb_build_object('ok', true, 'total', total, 'winners', n);
END; $$;
REVOKE EXECUTE ON FUNCTION public.pay_tournament_prizes(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_tournament_prizes(uuid, uuid) TO service_role;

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
  PERFORM public.add_coins(r.referrer_id, bonus, 'referral_bonus', 'Referral bonus — ' || COALESCE(uname, 'friend') || ' added 10 or more coins');
  PERFORM public.add_coins(r.referred_id, bonus, 'referral_bonus', 'Referral bonus — first add of 10 or more coins');
  UPDATE public.referrals SET status = 'rewarded', rewarded_at = now() WHERE id = r.id;
  PERFORM public.notify(r.referrer_id, 'Referral reward credited', bonus || ' coins added — ' || COALESCE(uname, 'your friend') || ' made their first add.', 'referral', 'ref-paid-a:' || r.id);
  PERFORM public.notify(r.referred_id, 'Referral reward credited', bonus || ' coins added for your first add.', 'referral', 'ref-paid-b:' || r.id);
  RETURN jsonb_build_object('ok', true);
END; $function$;

CREATE OR REPLACE FUNCTION public.process_referral_on_deposit(_user_id uuid, _amount integer)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
    PERFORM public.notify(r.referrer_id, 'Referral reward on hold', 'A referral reward is waiting for a quick review.', 'referral', 'ref-held:' || r.id);
    RETURN 'flagged';
  END IF;
  PERFORM public.pay_referral(r.id);
  RETURN 'rewarded';
END; $function$;

-- Game identity can now be edited by the player (server checks duplicates)
CREATE UNIQUE INDEX IF NOT EXISTS profiles_game_uid_unique ON public.profiles (game_uid) WHERE game_uid IS NOT NULL;
