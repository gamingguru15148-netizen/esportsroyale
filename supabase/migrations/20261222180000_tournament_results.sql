-- Per-player tournament results, leaderboard statistics and idempotent prize payout.
-- All result writes and money movement happen inside SECURITY DEFINER RPCs.

ALTER TABLE public.tournament_entries
  ADD COLUMN IF NOT EXISTS booyah boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS points integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS result_saved_at timestamptz,
  ADD COLUMN IF NOT EXISTS result_saved_by uuid,
  ADD COLUMN IF NOT EXISTS result_version integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_paid_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tournament_entries_kills_range'
  ) THEN
    ALTER TABLE public.tournament_entries
      ADD CONSTRAINT tournament_entries_kills_range CHECK (kills >= 0 AND kills <= 500);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.player_stats (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_points integer NOT NULL DEFAULT 0,
  total_wins integer NOT NULL DEFAULT 0,
  total_kills integer NOT NULL DEFAULT 0,
  total_booyahs integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.player_stats TO authenticated;
GRANT ALL ON public.player_stats TO service_role;
ALTER TABLE public.player_stats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read player stats" ON public.player_stats;
CREATE POLICY "read player stats" ON public.player_stats
  FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.tournament_result_saves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('save_results', 'pay_prizes')),
  idempotency_key uuid NOT NULL,
  admin_id uuid NOT NULL,
  response jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, action, idempotency_key)
);

GRANT ALL ON public.tournament_result_saves TO service_role;
ALTER TABLE public.tournament_result_saves ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.tournament_prize_payouts (
  entry_id uuid PRIMARY KEY REFERENCES public.tournament_entries(id) ON DELETE CASCADE,
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  admin_id uuid NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.tournament_prize_payouts TO service_role;
ALTER TABLE public.tournament_prize_payouts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS tournament_entries_tournament_result_idx
  ON public.tournament_entries (tournament_id, result_recorded);
CREATE INDEX IF NOT EXISTS tournament_entries_user_result_idx
  ON public.tournament_entries (user_id, result_recorded);
CREATE INDEX IF NOT EXISTS player_stats_points_idx
  ON public.player_stats (total_points DESC, total_wins DESC, total_kills DESC);

-- Results are written only by the server-side RPCs (service_role bypasses RLS).
DROP POLICY IF EXISTS "admin manage entries" ON public.tournament_entries;
REVOKE INSERT, UPDATE, DELETE ON public.tournament_entries FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.recompute_player_stats(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.player_stats (user_id, total_points, total_wins, total_kills, total_booyahs, updated_at)
  SELECT
    _user_id,
    COALESCE(SUM(points), 0)::int,
    COALESCE(SUM(CASE WHEN booyah THEN 1 ELSE 0 END), 0)::int,
    COALESCE(SUM(kills), 0)::int,
    COALESCE(SUM(CASE WHEN booyah THEN 1 ELSE 0 END), 0)::int,
    now()
  FROM public.tournament_entries
  WHERE user_id = _user_id AND result_recorded = true
  ON CONFLICT (user_id) DO UPDATE SET
    total_points = EXCLUDED.total_points,
    total_wins = EXCLUDED.total_wins,
    total_kills = EXCLUDED.total_kills,
    total_booyahs = EXCLUDED.total_booyahs,
    updated_at = EXCLUDED.updated_at;
END; $$;

REVOKE ALL ON FUNCTION public.recompute_player_stats(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_player_stats(uuid) TO service_role;

-- Backfill leaderboard totals from any results recorded before this migration.
UPDATE public.tournament_entries
SET points = kills + CASE WHEN booyah THEN 10 ELSE 0 END
WHERE result_recorded = true AND points = 0 AND (kills > 0 OR booyah);

INSERT INTO public.player_stats (user_id, total_points, total_wins, total_kills, total_booyahs, updated_at)
SELECT
  user_id,
  COALESCE(SUM(points), 0)::int,
  COALESCE(SUM(CASE WHEN booyah THEN 1 ELSE 0 END), 0)::int,
  COALESCE(SUM(kills), 0)::int,
  COALESCE(SUM(CASE WHEN booyah THEN 1 ELSE 0 END), 0)::int,
  now()
FROM public.tournament_entries
WHERE result_recorded = true
GROUP BY user_id
ON CONFLICT (user_id) DO UPDATE SET
  total_points = EXCLUDED.total_points,
  total_wins = EXCLUDED.total_wins,
  total_kills = EXCLUDED.total_kills,
  total_booyahs = EXCLUDED.total_booyahs,
  updated_at = EXCLUDED.updated_at;

CREATE OR REPLACE FUNCTION public.save_tournament_results_atomic(
  _tournament_id uuid,
  _admin_id uuid,
  _results jsonb,
  _idempotency_key uuid
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t record;
  e record;
  item jsonb;
  r record;
  saved record;
  v_entry_id uuid;
  v_kills integer;
  v_booyah boolean;
  v_total integer := 0;
  v_provided integer := 0;
  v_changed integer := 0;
  v_already_saved boolean := false;
  v_old jsonb := '[]'::jsonb;
  v_new jsonb := '[]'::jsonb;
  v_response jsonb;
  v_prize integer;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can edit tournament results.');
  END IF;
  IF _tournament_id IS NULL OR _admin_id IS NULL OR _idempotency_key IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  END IF;

  SELECT * INTO t FROM public.tournaments WHERE id = _tournament_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Tournament not found.'); END IF;
  IF t.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Results cannot be edited for a cancelled tournament.');
  END IF;

  SELECT * INTO saved FROM public.tournament_result_saves
  WHERE tournament_id = _tournament_id
    AND action = 'save_results'
    AND idempotency_key = _idempotency_key;
  IF FOUND THEN
    RETURN saved.response || jsonb_build_object('duplicate', true);
  END IF;

  IF _results IS NULL OR jsonb_typeof(_results) <> 'array' OR jsonb_array_length(_results) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter results for every registered player.');
  END IF;

  SELECT count(*) INTO v_total FROM public.tournament_entries WHERE tournament_id = _tournament_id;
  IF v_total = 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'No players joined this tournament.'); END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(_results) LOOP
    IF jsonb_typeof(item) <> 'object' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Invalid result entry.');
    END IF;
    IF item->>'entryId' IS NULL
       OR item->>'entryId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Invalid player entry in results.');
    END IF;
    v_entry_id := (item->>'entryId')::uuid;
    IF NOT EXISTS (
      SELECT 1 FROM public.tournament_entries WHERE id = v_entry_id AND tournament_id = _tournament_id
    ) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'A result refers to a player who is not registered for this tournament.');
    END IF;
    IF item->'kills' IS NULL OR jsonb_typeof(item->'kills') <> 'number'
       OR (item->>'kills') !~ '^[0-9]+$' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Kills must be a whole number of 0 or more.');
    END IF;
    v_kills := (item->>'kills')::int;
    IF v_kills < 0 OR v_kills > 500 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Kills must be between 0 and 500.');
    END IF;
    IF item->'booyah' IS NULL OR jsonb_typeof(item->'booyah') <> 'boolean' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Choose Yes or No for Booyah.');
    END IF;
    v_provided := v_provided + 1;
  END LOOP;

  IF v_provided <> (
    SELECT count(DISTINCT (value->>'entryId')::uuid) FROM jsonb_array_elements(_results)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A player appears more than once in the results.');
  END IF;

  IF v_provided <> v_total THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter results for all registered players before saving.');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tournament_entries
    WHERE tournament_id = _tournament_id AND result_saved_at IS NOT NULL
  ) INTO v_already_saved;

  FOR e IN
    SELECT * FROM public.tournament_entries
    WHERE tournament_id = _tournament_id
    ORDER BY joined_at ASC, id ASC
    FOR UPDATE
  LOOP
    SELECT value INTO item
    FROM jsonb_array_elements(_results)
    WHERE (value->>'entryId')::uuid = e.id
    LIMIT 1;
    v_kills := (item->>'kills')::int;
    v_booyah := (item->>'booyah')::boolean;

    v_old := v_old || jsonb_build_array(jsonb_build_object(
      'entry_id', e.id,
      'user_id', e.user_id,
      'kills', e.kills,
      'booyah', e.booyah,
      'points', e.points,
      'result_recorded', e.result_recorded
    ));
    v_new := v_new || jsonb_build_array(jsonb_build_object(
      'entry_id', e.id,
      'user_id', e.user_id,
      'kills', v_kills,
      'booyah', v_booyah,
      'points', v_kills + CASE WHEN v_booyah THEN 10 ELSE 0 END
    ));

    IF e.kills <> v_kills OR e.booyah <> v_booyah OR NOT e.result_recorded OR e.result_saved_at IS NULL THEN
      UPDATE public.tournament_entries SET
        kills = v_kills,
        booyah = v_booyah,
        points = v_kills + CASE WHEN v_booyah THEN 10 ELSE 0 END,
        result_recorded = true,
        result_saved_at = now(),
        result_saved_by = _admin_id,
        result_version = result_version + 1
      WHERE id = e.id;
      v_changed := v_changed + 1;
    END IF;

    PERFORM public.recompute_player_stats(e.user_id);
  END LOOP;

  -- Server-side prize calculation. Once prizes are paid, corrections only update
  -- statistics and never change financial fields or create another payout.
  IF t.prizes_paid_at IS NULL THEN
    IF COALESCE(t.match_type, 'per_kill') = 'per_kill' THEN
      UPDATE public.tournament_entries
      SET coins_won = kills * GREATEST(COALESCE(t.per_kill, 0), 0),
          placement = NULL
      WHERE tournament_id = _tournament_id;
    ELSIF t.match_type = 'survival' THEN
      FOR r IN
        SELECT id,
          row_number() OVER (
            ORDER BY points DESC, kills DESC, booyah DESC, joined_at ASC, id ASC
          ) AS rn
        FROM public.tournament_entries
        WHERE tournament_id = _tournament_id
      LOOP
        SELECT COALESCE((
          SELECT (p->>'prize')::int
          FROM jsonb_array_elements(COALESCE(t.survival_payouts, '[]'::jsonb)) p
          WHERE (p->>'rank')::int = r.rn
          LIMIT 1
        ), 0) INTO v_prize;
        UPDATE public.tournament_entries
        SET placement = r.rn, coins_won = GREATEST(v_prize, 0)
        WHERE id = r.id;
      END LOOP;
    ELSE
      UPDATE public.tournament_entries
      SET coins_won = 0, placement = NULL
      WHERE tournament_id = _tournament_id;
    END IF;
  END IF;

  v_response := jsonb_build_object(
    'ok', true,
    'saved', v_total,
    'changed', v_changed,
    'corrected', v_already_saved,
    'prizes_locked', t.prizes_paid_at IS NOT NULL,
    'duplicate', false
  );

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (
    _admin_id,
    CASE WHEN v_already_saved THEN 'tournament_results_corrected' ELSE 'tournament_results_saved' END,
    'tournament',
    _tournament_id::text,
    jsonb_build_object(
      'title', t.title,
      'participants', v_total,
      'changed', v_changed,
      'prizes_locked', t.prizes_paid_at IS NOT NULL,
      'idempotency_key', _idempotency_key,
      'results', v_new,
      'previous', CASE WHEN v_already_saved THEN v_old ELSE NULL END
    )
  );

  INSERT INTO public.tournament_result_saves (tournament_id, action, idempotency_key, admin_id, response)
  VALUES (_tournament_id, 'save_results', _idempotency_key, _admin_id, v_response);

  RETURN v_response;
END; $$;

REVOKE ALL ON FUNCTION public.save_tournament_results_atomic(uuid, uuid, jsonb, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_tournament_results_atomic(uuid, uuid, jsonb, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.pay_tournament_prizes(_tournament_id uuid, _admin_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t record;
  e record;
  total integer := 0;
  n integer := 0;
  pending_results integer := 0;
  inserted integer := 0;
  paid_now uuid;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can pay tournament prizes.');
  END IF;

  SELECT * INTO t FROM public.tournaments WHERE id = _tournament_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Tournament not found.'); END IF;
  IF t.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Cancelled tournaments cannot pay prizes.');
  END IF;
  IF t.prizes_paid_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'already_paid', true, 'total', 0, 'winners', 0);
  END IF;

  SELECT count(*) INTO pending_results
  FROM public.tournament_entries
  WHERE tournament_id = _tournament_id
    AND (NOT result_recorded OR result_saved_at IS NULL);
  IF pending_results > 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Save results for every registered player before paying prizes.');
  END IF;

  FOR e IN
    SELECT * FROM public.tournament_entries
    WHERE tournament_id = _tournament_id
    ORDER BY joined_at ASC, id ASC
    FOR UPDATE
  LOOP
    paid_now := NULL;
    IF e.prize_paid_at IS NULL THEN
      UPDATE public.tournament_entries
      SET result_recorded = true, prize_paid_at = now()
      WHERE id = e.id
      RETURNING id INTO paid_now;
    END IF;

    PERFORM public.notify(e.user_id, 'Results published', t.title || ': results are out.', 'results', 'results:' || e.id);

    IF e.coins_won > 0 THEN
      INSERT INTO public.tournament_prize_payouts (entry_id, tournament_id, user_id, amount, admin_id)
      VALUES (e.id, _tournament_id, e.user_id, e.coins_won, _admin_id)
      ON CONFLICT (entry_id) DO NOTHING;
      GET DIAGNOSTICS inserted = ROW_COUNT;
      IF inserted > 0 THEN
        PERFORM public.add_coins(e.user_id, e.coins_won, 'prize', 'Prize — ' || t.title);
        PERFORM public.notify(e.user_id, 'Prize credited', e.coins_won || ' Royal Coins added for ' || t.title || '.', 'prize', 'prize:' || e.id);
        total := total + e.coins_won;
        n := n + 1;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.tournaments SET prizes_paid_at = now(), status = 'completed' WHERE id = _tournament_id;
  UPDATE public.result_submissions SET status = 'reviewed' WHERE tournament_id = _tournament_id;

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (_admin_id, 'prizes_paid', 'tournament', _tournament_id::text,
    jsonb_build_object('total', total, 'winners', n, 'title', t.title));

  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'total', total, 'winners', n);
END; $$;

REVOKE ALL ON FUNCTION public.pay_tournament_prizes(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_tournament_prizes(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.publish_tournament_prizes_atomic(
  _tournament_id uuid,
  _admin_id uuid,
  _idempotency_key uuid
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t record;
  saved record;
  v_result jsonb;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can pay tournament prizes.');
  END IF;
  IF _tournament_id IS NULL OR _admin_id IS NULL OR _idempotency_key IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  END IF;

  SELECT * INTO t FROM public.tournaments WHERE id = _tournament_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Tournament not found.'); END IF;

  SELECT * INTO saved FROM public.tournament_result_saves
  WHERE tournament_id = _tournament_id
    AND action = 'pay_prizes'
    AND idempotency_key = _idempotency_key;
  IF FOUND THEN
    RETURN saved.response || jsonb_build_object('duplicate', true);
  END IF;

  v_result := public.pay_tournament_prizes(_tournament_id, _admin_id);
  IF COALESCE((v_result->>'ok')::boolean, false) THEN
    INSERT INTO public.tournament_result_saves (tournament_id, action, idempotency_key, admin_id, response)
    VALUES (_tournament_id, 'pay_prizes', _idempotency_key, _admin_id, v_result);
  END IF;
  RETURN v_result;
END; $$;

REVOKE ALL ON FUNCTION public.publish_tournament_prizes_atomic(uuid, uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_tournament_prizes_atomic(uuid, uuid, uuid) TO service_role;
