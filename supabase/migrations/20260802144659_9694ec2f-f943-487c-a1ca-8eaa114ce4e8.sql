ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_sent_at timestamptz;

UPDATE public.profiles SET email_verified = true, email_verified_at = now() WHERE email_verified = false;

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
    NEW.email_verified := OLD.email_verified;
    NEW.email_verified_at := OLD.email_verified_at;
    NEW.verification_sent_at := OLD.verification_sent_at;
  END IF;
  RETURN NEW;
END; $function$;