CREATE TABLE public.redeem_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  amount integer not null default 0,
  max_claims integer not null default 1,
  min_deposit integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.redeem_codes TO authenticated;
GRANT ALL ON public.redeem_codes TO service_role;
ALTER TABLE public.redeem_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage redeem codes" ON public.redeem_codes FOR ALL TO authenticated USING (has_role(auth.uid(),'admin')) WITH CHECK (has_role(auth.uid(),'admin'));

CREATE TABLE public.redeem_claims (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.redeem_codes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null default 0,
  created_at timestamptz not null default now(),
  unique (code_id, user_id)
);
GRANT SELECT ON public.redeem_claims TO authenticated;
GRANT ALL ON public.redeem_claims TO service_role;
ALTER TABLE public.redeem_claims ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own claims" ON public.redeem_claims FOR SELECT TO authenticated USING (user_id = auth.uid() OR has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER update_redeem_codes_updated_at BEFORE UPDATE ON public.redeem_codes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS min_deposit integer NOT NULL DEFAULT 10;