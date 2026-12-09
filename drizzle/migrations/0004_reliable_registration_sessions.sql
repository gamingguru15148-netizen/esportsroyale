CREATE OR REPLACE FUNCTION public.finish_registration(_user_id uuid, _username text, _email text, _phone text, _referral_code text, _referrer_id uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN
IF _username !~ '^[a-z0-9]{3,20}$' OR _phone !~ '^\+91[6-9][0-9]{9}$' OR length(_email)>120 THEN RAISE EXCEPTION 'Invalid account details'; END IF;
IF _referrer_id = _user_id THEN RAISE EXCEPTION 'Self referral not allowed'; END IF;
INSERT INTO public.profiles(id,username,email,phone,referral_code,referred_by,last_login_at) VALUES(_user_id,_username,_email,_phone,_referral_code,_referrer_id,now());
INSERT INTO public.user_roles(user_id,role) VALUES(_user_id,'user') ON CONFLICT(user_id,role) DO NOTHING;
IF _referrer_id IS NOT NULL THEN INSERT INTO public.referrals(referrer_id,referred_id,status) VALUES(_referrer_id,_user_id,'pending'); END IF;
END; $$;
REVOKE ALL ON FUNCTION public.finish_registration(uuid,text,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_registration(uuid,text,text,text,text,uuid) TO service_role;
UPDATE public.profiles SET last_login_at=now() WHERE last_login_at IS NULL;
COMMENT ON COLUMN public.profiles.last_login_at IS 'Most recent successful sign-in; application sessions expire seven days later.';