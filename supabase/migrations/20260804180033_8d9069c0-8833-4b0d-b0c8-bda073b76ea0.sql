ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;

ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS email_verified,
  DROP COLUMN IF EXISTS email_verified_at,
  DROP COLUMN IF EXISTS verification_sent_at;

ALTER TABLE public.profiles ALTER COLUMN email DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_phone_unique ON public.profiles (phone) WHERE phone IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.phone_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text NOT NULL,
  code text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed boolean NOT NULL DEFAULT false,
  sent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.phone_otps TO service_role;
ALTER TABLE public.phone_otps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "no client access to otps" ON public.phone_otps FOR SELECT TO authenticated USING (false);

CREATE INDEX IF NOT EXISTS phone_otps_user_idx ON public.phone_otps (user_id, created_at DESC);

REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (id, username, avatar_url, coins, referral_code, referred_by, banned, has_deposited, created_at, phone_verified) ON public.profiles TO authenticated;
GRANT UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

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
  END IF;
  RETURN NEW;
END; $function$;