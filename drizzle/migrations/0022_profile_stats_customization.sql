-- Profile customization (gender, avatar ring color) and self-service career stats.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS profile_ring_color text NOT NULL DEFAULT 'yellow';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_gender_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_gender_check
      CHECK (gender IS NULL OR gender IN ('male', 'female', 'other', 'prefer_not_to_say'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_profile_ring_color_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_profile_ring_color_check
      CHECK (profile_ring_color IN ('red', 'blue', 'green', 'yellow', 'purple', 'orange'));
  END IF;
END $$;

GRANT UPDATE (gender, profile_ring_color) ON public.profiles TO authenticated;

ALTER TABLE public.tournament_entries
  ADD COLUMN IF NOT EXISTS booyah boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.get_my_profile_stats()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH entries AS (
    SELECT booyah
    FROM public.tournament_entries
    WHERE user_id = auth.uid() AND result_recorded = true
  )
  SELECT jsonb_build_object(
    'matches_played', (SELECT count(*)::int FROM entries),
    'matches_won', (SELECT count(*)::int FROM entries WHERE booyah),
    'friends', (
      SELECT count(DISTINCT CASE WHEN sender_id = auth.uid() THEN receiver_id ELSE sender_id END)::int
      FROM public.friend_requests
      WHERE status = 'accepted' AND (sender_id = auth.uid() OR receiver_id = auth.uid())
    ),
    'winnings', COALESCE((
      SELECT SUM(amount)::bigint
      FROM public.wallet_transactions
      WHERE user_id = auth.uid() AND type IN ('prize', 'challenge_prize') AND amount > 0
    ), 0)
  )
$$;

REVOKE ALL ON FUNCTION public.get_my_profile_stats() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile_stats() TO authenticated, service_role;
