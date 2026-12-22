-- Match type used by the /play/tournaments filter chips.
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS match_type text NOT NULL DEFAULT 'per_kill';
