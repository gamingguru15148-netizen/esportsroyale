ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS game_uid text,
  ADD COLUMN IF NOT EXISTS game_name text,
  ADD COLUMN IF NOT EXISTS level_confirmed boolean NOT NULL DEFAULT false;

ALTER TABLE public.tournament_entries
  ADD COLUMN IF NOT EXISTS game_uid text;

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('role', true) <> 'service_role' AND NOT public.has_role(auth.uid(),'admin') THEN
    NEW.coins := OLD.coins;
    NEW.banned := OLD.banned;
    NEW.referral_code := OLD.referral_code;
    NEW.referred_by := OLD.referred_by;
    NEW.has_deposited := OLD.has_deposited;
    NEW.username := OLD.username;
    NEW.email := OLD.email;
    NEW.phone := OLD.phone;
    NEW.phone_verified := OLD.phone_verified;
    NEW.phone_verified_at := OLD.phone_verified_at;
    NEW.game_uid := OLD.game_uid;
    NEW.game_name := OLD.game_name;
    NEW.level_confirmed := OLD.level_confirmed;
  END IF;
  RETURN NEW;
END; $function$;