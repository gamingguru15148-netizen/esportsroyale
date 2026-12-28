-- Lucky draws, part 1 of 2: tables, grants and row-level security.
-- Run this file first, then run lucky_draws_part2.sql.

CREATE TABLE IF NOT EXISTS public.lucky_draws (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 100),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  entry_fee integer NOT NULL DEFAULT 10 CHECK (entry_fee >= 0 AND entry_fee <= 100000),
  total_slots integer NOT NULL CHECK (total_slots >= 1 AND total_slots <= 100000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'completed')),
  result_video_url text CHECK (
    result_video_url IS NULL
    OR (char_length(result_video_url) <= 500 AND result_video_url ~* '^https?://[^[:space:]]+$')
  ),
  results_published_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lucky_draw_prizes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draw_id uuid NOT NULL REFERENCES public.lucky_draws(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 1 AND quantity <= 1000),
  position integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lucky_draw_prizes_draw_idx
  ON public.lucky_draw_prizes(draw_id, position);

CREATE TABLE IF NOT EXISTS public.lucky_draw_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draw_id uuid NOT NULL REFERENCES public.lucky_draws(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_fee integer NOT NULL CHECK (entry_fee >= 0),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (draw_id, user_id)
);

CREATE INDEX IF NOT EXISTS lucky_draw_entries_draw_idx
  ON public.lucky_draw_entries(draw_id);
CREATE INDEX IF NOT EXISTS lucky_draw_entries_user_idx
  ON public.lucky_draw_entries(user_id);

CREATE TABLE IF NOT EXISTS public.lucky_draw_winners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draw_id uuid NOT NULL REFERENCES public.lucky_draws(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL REFERENCES public.lucky_draw_entries(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  prize_id uuid REFERENCES public.lucky_draw_prizes(id) ON DELETE SET NULL,
  prize_name text NOT NULL,
  rank integer NOT NULL CHECK (rank >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (draw_id, rank),
  UNIQUE (draw_id, user_id),
  UNIQUE (draw_id, entry_id)
);

CREATE INDEX IF NOT EXISTS lucky_draw_winners_draw_idx
  ON public.lucky_draw_winners(draw_id, rank);

GRANT SELECT ON public.lucky_draws TO authenticated;
GRANT SELECT ON public.lucky_draw_prizes TO authenticated;
GRANT SELECT ON public.lucky_draw_entries TO authenticated;
GRANT SELECT ON public.lucky_draw_winners TO authenticated;
GRANT ALL ON public.lucky_draws TO service_role;
GRANT ALL ON public.lucky_draw_prizes TO service_role;
GRANT ALL ON public.lucky_draw_entries TO service_role;
GRANT ALL ON public.lucky_draw_winners TO service_role;

ALTER TABLE public.lucky_draws ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lucky_draw_prizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lucky_draw_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lucky_draw_winners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read lucky draws" ON public.lucky_draws;
CREATE POLICY "read lucky draws"
  ON public.lucky_draws FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "admin manage lucky draws" ON public.lucky_draws;
CREATE POLICY "admin manage lucky draws"
  ON public.lucky_draws FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "read lucky draw prizes" ON public.lucky_draw_prizes;
CREATE POLICY "read lucky draw prizes"
  ON public.lucky_draw_prizes FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "admin manage lucky draw prizes" ON public.lucky_draw_prizes;
CREATE POLICY "admin manage lucky draw prizes"
  ON public.lucky_draw_prizes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "read own lucky draw entries" ON public.lucky_draw_entries;
CREATE POLICY "read own lucky draw entries"
  ON public.lucky_draw_entries FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "admin manage lucky draw entries" ON public.lucky_draw_entries;
CREATE POLICY "admin manage lucky draw entries"
  ON public.lucky_draw_entries FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "read lucky draw winners" ON public.lucky_draw_winners;
CREATE POLICY "read lucky draw winners"
  ON public.lucky_draw_winners FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "admin manage lucky draw winners" ON public.lucky_draw_winners;
CREATE POLICY "admin manage lucky draw winners"
  ON public.lucky_draw_winners FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
