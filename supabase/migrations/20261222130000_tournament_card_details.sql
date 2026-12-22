-- Fields displayed on the /play/tournaments cards and configured by admins.
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS team_mode text NOT NULL DEFAULT 'squad',
  ADD COLUMN IF NOT EXISTS survival_payouts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS custom_description text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tournaments_team_mode_check'
  ) THEN
    ALTER TABLE public.tournaments
      ADD CONSTRAINT tournaments_team_mode_check CHECK (team_mode IN ('solo', 'duo', 'squad'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tournaments_match_type_check'
  ) THEN
    ALTER TABLE public.tournaments
      ADD CONSTRAINT tournaments_match_type_check CHECK (match_type IN ('per_kill', 'survival', 'custom'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.save_tournament_with_room(_admin_id uuid, _id uuid, _tournament jsonb, _room jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE saved_id uuid; v public.tournaments;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  SELECT * INTO v FROM jsonb_populate_record(NULL::public.tournaments, _tournament);
  IF _id IS NULL THEN
    INSERT INTO public.tournaments(
      title, game, map, mode, team_mode, match_type, entry_fee, prize_pool, per_kill,
      survival_payouts, custom_description, total_slots, start_time, status, registration_closes_at
    )
    VALUES(
      v.title, v.game, v.map, v.mode, COALESCE(v.team_mode, 'squad'), COALESCE(v.match_type, 'per_kill'),
      v.entry_fee, v.prize_pool, v.per_kill, COALESCE(v.survival_payouts, '[]'::jsonb),
      NULLIF(btrim(v.custom_description), ''), v.total_slots, v.start_time, v.status,
      COALESCE(v.registration_closes_at, v.start_time)
    ) RETURNING id INTO saved_id;
  ELSE
    UPDATE public.tournaments SET
      title=v.title, game=v.game, map=v.map, mode=v.mode,
      team_mode=COALESCE(v.team_mode, 'squad'),
      match_type=COALESCE(v.match_type, 'per_kill'),
      entry_fee=v.entry_fee, prize_pool=v.prize_pool, per_kill=v.per_kill,
      survival_payouts=COALESCE(v.survival_payouts, '[]'::jsonb),
      custom_description=NULLIF(btrim(v.custom_description), ''),
      total_slots=v.total_slots, start_time=v.start_time, status=v.status,
      registration_closes_at=COALESCE(v.registration_closes_at, v.start_time)
    WHERE id=_id RETURNING id INTO saved_id;
    IF saved_id IS NULL THEN RAISE EXCEPTION 'Tournament not found'; END IF;
  END IF;
  INSERT INTO public.room_details(tournament_id,room_id,room_password,release_at)
  VALUES(saved_id,NULLIF(_room->>'room_id',''),NULLIF(_room->>'room_password',''),COALESCE((_room->>'release_at')::timestamptz,v.start_time-interval '15 minutes'))
  ON CONFLICT(tournament_id) DO UPDATE SET room_id=EXCLUDED.room_id,room_password=EXCLUDED.room_password,release_at=EXCLUDED.release_at,updated_at=now();
  INSERT INTO public.admin_audit_log(admin_id,action,target_type,target_id,details)
  VALUES(_admin_id,CASE WHEN _id IS NULL THEN 'tournament_created' ELSE 'tournament_edited' END,'tournament',saved_id::text,jsonb_build_object('room_updated',true));
  RETURN saved_id;
END; $$;
REVOKE EXECUTE ON FUNCTION public.save_tournament_with_room(uuid,uuid,jsonb,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_tournament_with_room(uuid,uuid,jsonb,jsonb) TO service_role;
