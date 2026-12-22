-- Play page banners: scheduled public reads, admin-only management.
CREATE TABLE IF NOT EXISTS public.banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_url text NOT NULL CHECK (char_length(btrim(image_url)) BETWEEN 1 AND 2048),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  cta_text text CHECK (cta_text IS NULL OR char_length(btrim(cta_text)) BETWEEN 1 AND 40),
  cta_link text CHECK (cta_link IS NULL OR char_length(btrim(cta_link)) BETWEEN 1 AND 500),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_active boolean NOT NULL DEFAULT true,
  start_date timestamptz,
  end_date timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT banners_cta_pair CHECK (
    (cta_text IS NULL AND cta_link IS NULL)
    OR (cta_text IS NOT NULL AND cta_link IS NOT NULL)
  ),
  CONSTRAINT banners_date_window CHECK (
    start_date IS NULL OR end_date IS NULL OR end_date >= start_date
  )
);

CREATE INDEX IF NOT EXISTS banners_display_idx
  ON public.banners (display_order ASC, created_at ASC);

CREATE OR REPLACE FUNCTION public.set_banners_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS banners_set_updated_at ON public.banners;
CREATE TRIGGER banners_set_updated_at
  BEFORE UPDATE ON public.banners
  FOR EACH ROW EXECUTE FUNCTION public.set_banners_updated_at();

ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.banners FROM anon, authenticated;
GRANT SELECT ON public.banners TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.banners TO authenticated;
GRANT ALL ON public.banners TO service_role;

DROP POLICY IF EXISTS "banners public read active" ON public.banners;
DROP POLICY IF EXISTS "banners admin read all" ON public.banners;
DROP POLICY IF EXISTS "banners admin insert" ON public.banners;
DROP POLICY IF EXISTS "banners admin update" ON public.banners;
DROP POLICY IF EXISTS "banners admin delete" ON public.banners;

CREATE POLICY "banners public read active" ON public.banners
  FOR SELECT TO anon, authenticated
  USING (
    is_active
    AND (start_date IS NULL OR start_date <= now())
    AND (end_date IS NULL OR end_date >= now())
  );

CREATE POLICY "banners admin read all" ON public.banners
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "banners admin insert" ON public.banners
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "banners admin update" ON public.banners
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "banners admin delete" ON public.banners
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Public bucket for banner artwork; only admins can write inside it.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('banners', 'banners', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "banners images public read" ON storage.objects;
DROP POLICY IF EXISTS "banners images admin insert" ON storage.objects;
DROP POLICY IF EXISTS "banners images admin update" ON storage.objects;
DROP POLICY IF EXISTS "banners images admin delete" ON storage.objects;

CREATE POLICY "banners images public read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'banners');

CREATE POLICY "banners images admin insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'banners'
    AND public.has_role(auth.uid(), 'admin')
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp')
  );

CREATE POLICY "banners images admin update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'banners'
    AND public.has_role(auth.uid(), 'admin')
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp')
  )
  WITH CHECK (
    bucket_id = 'banners'
    AND public.has_role(auth.uid(), 'admin')
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp')
  );

CREATE POLICY "banners images admin delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'banners' AND public.has_role(auth.uid(), 'admin'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'banners'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.banners;
  END IF;
END;
$$;
