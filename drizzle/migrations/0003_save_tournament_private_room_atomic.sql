CREATE OR REPLACE FUNCTION public.save_tournament_with_room(_admin_id uuid, _id uuid, _tournament jsonb, _room jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE saved_id uuid; v public.tournaments;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  SELECT * INTO v FROM jsonb_populate_record(NULL::public.tournaments, _tournament);
  IF _id IS NULL THEN
    INSERT INTO public.tournaments(title, game, map, mode, entry_fee, prize_pool, per_kill, total_slots, start_time, status, registration_closes_at)
    VALUES(v.title,v.game,v.map,v.mode,v.entry_fee,v.prize_pool,v.per_kill,v.total_slots,v.start_time,v.status,COALESCE(v.registration_closes_at,v.start_time)) RETURNING id INTO saved_id;
  ELSE
    UPDATE public.tournaments SET title=v.title,game=v.game,map=v.map,mode=v.mode,entry_fee=v.entry_fee,prize_pool=v.prize_pool,per_kill=v.per_kill,total_slots=v.total_slots,start_time=v.start_time,status=v.status,registration_closes_at=COALESCE(v.registration_closes_at,v.start_time)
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