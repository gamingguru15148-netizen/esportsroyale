-- Lucky draws: admin-created draws with configurable entry fee, slot count and prizes.
-- Players join with Royal Coins through an atomic RPC; admins close entries and publish a
-- result video plus an ordered winner list.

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

CREATE OR REPLACE FUNCTION public.save_lucky_draw_atomic(
  _admin_id uuid,
  _draw_id uuid,
  _title text,
  _description text,
  _entry_fee integer,
  _total_slots integer,
  _prizes jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text := btrim(COALESCE(_title, ''));
  v_description text := btrim(COALESCE(_description, ''));
  v_draw_id uuid;
  v_status text;
  v_action text;
  v_entry_count integer := 0;
  v_prize jsonb;
  v_prize_name text;
  v_prize_description text;
  v_quantity_text text;
  v_quantity integer;
  v_prize_count integer := 0;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can manage lucky draws.');
  END IF;

  IF char_length(v_title) < 3 OR char_length(v_title) > 100 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Draw title must be between 3 and 100 characters.');
  END IF;
  IF char_length(v_description) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Description must be 500 characters or fewer.');
  END IF;
  IF _entry_fee IS NULL OR _entry_fee < 0 OR _entry_fee > 100000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Entry fee must be between 0 and 100000 Royal Coins.');
  END IF;
  IF _total_slots IS NULL OR _total_slots < 1 OR _total_slots > 100000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Slots must be between 1 and 100000.');
  END IF;
  IF _prizes IS NULL OR jsonb_typeof(_prizes) <> 'array'
     OR jsonb_array_length(_prizes) < 1 OR jsonb_array_length(_prizes) > 20 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Add between 1 and 20 prizes.');
  END IF;

  FOR v_prize IN SELECT value FROM jsonb_array_elements(_prizes) LOOP
    IF jsonb_typeof(v_prize) <> 'object' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Each prize must be a valid prize entry.');
    END IF;
    v_prize_name := btrim(COALESCE(v_prize->>'name', ''));
    v_prize_description := btrim(COALESCE(v_prize->>'description', ''));
    v_quantity_text := COALESCE(v_prize->>'quantity', '1');
    IF char_length(v_prize_name) < 2 OR char_length(v_prize_name) > 100 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Prize name must be between 2 and 100 characters.');
    END IF;
    IF char_length(v_prize_description) > 200 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Prize description must be 200 characters or fewer.');
    END IF;
    IF v_quantity_text !~ '^[0-9]{1,4}$' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Prize quantity must be between 1 and 1000.');
    END IF;
    v_quantity := v_quantity_text::integer;
    IF v_quantity < 1 OR v_quantity > 1000 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Prize quantity must be between 1 and 1000.');
    END IF;
    v_prize_count := v_prize_count + 1;
  END LOOP;

  IF _draw_id IS NOT NULL THEN
    SELECT status INTO v_status FROM public.lucky_draws WHERE id = _draw_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Lucky draw not found.');
    END IF;
    IF v_status = 'completed' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Results are already published. Only the result video and winner list can be changed.');
    END IF;
    SELECT count(*) INTO v_entry_count FROM public.lucky_draw_entries WHERE draw_id = _draw_id;
    IF _total_slots < v_entry_count THEN
      RETURN jsonb_build_object('ok', false, 'error', format('Slots cannot be lower than the %s players already joined.', v_entry_count));
    END IF;
    UPDATE public.lucky_draws
    SET title = v_title, description = v_description, entry_fee = _entry_fee,
        total_slots = _total_slots, updated_at = now()
    WHERE id = _draw_id;
    DELETE FROM public.lucky_draw_prizes WHERE draw_id = _draw_id;
    v_draw_id := _draw_id;
    v_action := 'lucky_draw_updated';
  ELSE
    INSERT INTO public.lucky_draws (
      title, description, entry_fee, total_slots, status, created_by
    ) VALUES (
      v_title, v_description, _entry_fee, _total_slots, 'open', _admin_id
    ) RETURNING id INTO v_draw_id;
    v_action := 'lucky_draw_created';
  END IF;

  INSERT INTO public.lucky_draw_prizes (draw_id, name, description, quantity, position)
  SELECT v_draw_id,
         btrim(p->>'name'),
         btrim(COALESCE(p->>'description', '')),
         COALESCE((p->>'quantity')::integer, 1),
         ord::integer
  FROM jsonb_array_elements(_prizes) WITH ORDINALITY AS t(p, ord);

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (
    _admin_id, v_action, 'lucky_draw', v_draw_id::text,
    jsonb_build_object(
      'title', v_title, 'entry_fee', _entry_fee, 'total_slots', _total_slots,
      'prizes', v_prize_count
    )
  );

  RETURN jsonb_build_object('ok', true, 'id', v_draw_id, 'prizes', v_prize_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_lucky_draw_status_atomic(
  _admin_id uuid,
  _draw_id uuid,
  _status text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can manage lucky draws.');
  END IF;
  IF _status NOT IN ('open', 'closed') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Choose open or closed.');
  END IF;

  SELECT status INTO v_status FROM public.lucky_draws WHERE id = _draw_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lucky draw not found.');
  END IF;
  IF v_status = 'completed' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Results are already published.');
  END IF;
  IF v_status = _status THEN
    RETURN jsonb_build_object('ok', true, 'status', _status);
  END IF;

  UPDATE public.lucky_draws SET status = _status, updated_at = now() WHERE id = _draw_id;
  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (
    _admin_id,
    CASE WHEN _status = 'closed' THEN 'lucky_draw_closed' ELSE 'lucky_draw_reopened' END,
    'lucky_draw', _draw_id::text, jsonb_build_object('status', _status)
  );
  RETURN jsonb_build_object('ok', true, 'status', _status);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_lucky_draw_atomic(
  _admin_id uuid,
  _draw_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry_count integer := 0;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can manage lucky draws.');
  END IF;

  PERFORM 1 FROM public.lucky_draws WHERE id = _draw_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lucky draw not found.');
  END IF;
  SELECT count(*) INTO v_entry_count FROM public.lucky_draw_entries WHERE draw_id = _draw_id;
  IF v_entry_count > 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This draw already has entries. Close it instead of deleting.');
  END IF;

  DELETE FROM public.lucky_draws WHERE id = _draw_id;
  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (_admin_id, 'lucky_draw_deleted', 'lucky_draw', _draw_id::text, '{}'::jsonb);
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.join_lucky_draw_atomic(
  _user_id uuid,
  _draw_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_draw public.lucky_draws%rowtype;
  v_entry_id uuid;
  v_filled integer := 0;
  v_balance integer;
BEGIN
  IF _user_id IS NULL OR _draw_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Could not verify this request. Please try again.');
  END IF;

  SELECT * INTO v_draw FROM public.lucky_draws WHERE id = _draw_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lucky draw not found.');
  END IF;
  IF v_draw.status = 'completed' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This lucky draw has already announced results.');
  END IF;
  IF v_draw.status <> 'open' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Entries for this lucky draw are closed.');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.lucky_draw_entries WHERE draw_id = _draw_id AND user_id = _user_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You have already joined this lucky draw.');
  END IF;

  SELECT count(*) INTO v_filled FROM public.lucky_draw_entries WHERE draw_id = _draw_id;
  IF v_filled >= v_draw.total_slots THEN
    RETURN jsonb_build_object('ok', false, 'error', 'All slots for this lucky draw are full.');
  END IF;

  SELECT coins INTO v_balance FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profile not found.');
  END IF;
  IF v_balance < v_draw.entry_fee THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Not enough Royal Coins. Add coins to join this lucky draw.');
  END IF;

  IF v_draw.entry_fee > 0 THEN
    PERFORM public.add_coins(
      _user_id,
      -v_draw.entry_fee,
      'lucky_draw_entry',
      'Lucky draw entry: ' || v_draw.title
    );
  END IF;

  INSERT INTO public.lucky_draw_entries (draw_id, user_id, entry_fee)
  VALUES (_draw_id, _user_id, v_draw.entry_fee)
  RETURNING id INTO v_entry_id;

  RETURN jsonb_build_object(
    'ok', true,
    'entry_id', v_entry_id,
    'draw_id', _draw_id,
    'fee', v_draw.entry_fee,
    'coins', v_balance - v_draw.entry_fee
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_lucky_draw_results_atomic(
  _admin_id uuid,
  _draw_id uuid,
  _video_url text,
  _winners jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_video text := btrim(COALESCE(_video_url, ''));
  v_status text;
  v_winner jsonb;
  v_entry public.lucky_draw_entries%rowtype;
  v_prize public.lucky_draw_prizes%rowtype;
  v_parsed jsonb := '[]'::jsonb;
  v_seen uuid[] := ARRAY[]::uuid[];
  v_usage jsonb := '{}'::jsonb;
  v_rank integer := 0;
  v_used integer;
  v_entry_id_text text;
  v_prize_id_text text;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can publish lucky draw results.');
  END IF;
  IF char_length(v_video) = 0 OR char_length(v_video) > 500
     OR v_video !~* '^https?://[^[:space:]]+$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a valid video link starting with https://.');
  END IF;
  IF _winners IS NULL OR jsonb_typeof(_winners) <> 'array'
     OR jsonb_array_length(_winners) < 1 OR jsonb_array_length(_winners) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Add at least one winner.');
  END IF;

  SELECT status INTO v_status FROM public.lucky_draws WHERE id = _draw_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lucky draw not found.');
  END IF;
  IF v_status = 'open' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Close entries before publishing results.');
  END IF;
  IF v_status NOT IN ('closed', 'completed') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This lucky draw cannot publish results yet.');
  END IF;

  FOR v_winner IN SELECT value FROM jsonb_array_elements(_winners) LOOP
    IF jsonb_typeof(v_winner) <> 'object' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Each winner must be a valid winner entry.');
    END IF;
    v_entry_id_text := COALESCE(v_winner->>'entry_id', '');
    v_prize_id_text := COALESCE(v_winner->>'prize_id', '');
    IF v_entry_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR v_prize_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'One of the selected winners is invalid.');
    END IF;

    SELECT * INTO v_entry FROM public.lucky_draw_entries
    WHERE id = v_entry_id_text::uuid AND draw_id = _draw_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'One of the selected winners is not entered in this lucky draw.');
    END IF;
    IF v_entry.id = ANY(v_seen) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'The same entry cannot win twice.');
    END IF;

    SELECT * INTO v_prize FROM public.lucky_draw_prizes
    WHERE id = v_prize_id_text::uuid AND draw_id = _draw_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'One of the selected prizes is not part of this lucky draw.');
    END IF;

    v_used := COALESCE((v_usage->>(v_prize.id::text))::integer, 0) + 1;
    IF v_used > v_prize.quantity THEN
      RETURN jsonb_build_object('ok', false, 'error', format('Prize "%s" only has %s available.', v_prize.name, v_prize.quantity));
    END IF;
    v_usage := jsonb_set(v_usage, ARRAY[v_prize.id::text], to_jsonb(v_used), true);
    v_seen := array_append(v_seen, v_entry.id);
    v_rank := v_rank + 1;
    v_parsed := v_parsed || jsonb_build_array(jsonb_build_object(
      'entry_id', v_entry.id,
      'user_id', v_entry.user_id,
      'prize_id', v_prize.id,
      'prize_name', v_prize.name,
      'rank', v_rank
    ));
  END LOOP;

  DELETE FROM public.lucky_draw_winners WHERE draw_id = _draw_id;
  INSERT INTO public.lucky_draw_winners (draw_id, entry_id, user_id, prize_id, prize_name, rank)
  SELECT _draw_id,
         (w->>'entry_id')::uuid,
         (w->>'user_id')::uuid,
         (w->>'prize_id')::uuid,
         w->>'prize_name',
         (w->>'rank')::integer
  FROM jsonb_array_elements(v_parsed) AS t(w);

  UPDATE public.lucky_draws
  SET status = 'completed', result_video_url = v_video,
      results_published_at = now(), updated_at = now()
  WHERE id = _draw_id;

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (
    _admin_id, 'lucky_draw_results_published', 'lucky_draw', _draw_id::text,
    jsonb_build_object('video_url', v_video, 'winners', v_rank)
  );

  RETURN jsonb_build_object('ok', true, 'winners', v_rank);
END;
$$;

REVOKE ALL ON FUNCTION public.save_lucky_draw_atomic(uuid, uuid, text, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_lucky_draw_status_atomic(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_lucky_draw_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.join_lucky_draw_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.publish_lucky_draw_results_atomic(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.save_lucky_draw_atomic(uuid, uuid, text, text, integer, integer, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_lucky_draw_status_atomic(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_lucky_draw_atomic(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.join_lucky_draw_atomic(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.publish_lucky_draw_results_atomic(uuid, uuid, text, jsonb) TO service_role;
