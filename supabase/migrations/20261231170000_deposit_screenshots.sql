-- Manual UPI deposits now submit a payment screenshot instead of a UTR number.

ALTER TABLE public.deposits ADD COLUMN IF NOT EXISTS screenshot_path text;

ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS deposits_spacepay_fields_check;
ALTER TABLE public.deposits
  ADD CONSTRAINT deposits_spacepay_fields_check CHECK (
    (method = 'upi' AND (screenshot_path IS NOT NULL OR utr IS NOT NULL))
    OR (method = 'spacepay' AND spacepay_amount_paise IS NOT NULL AND spacepay_amount_paise >= 100)
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'deposit-screenshots',
  'deposit-screenshots',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "deposit screenshots own read" ON storage.objects;
DROP POLICY IF EXISTS "deposit screenshots admin read" ON storage.objects;
DROP POLICY IF EXISTS "deposit screenshots own insert" ON storage.objects;
DROP POLICY IF EXISTS "deposit screenshots own delete" ON storage.objects;

CREATE POLICY "deposit screenshots own read" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'deposit-screenshots'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "deposit screenshots admin read" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'deposit-screenshots'
    AND public.has_role((select auth.uid()), 'admin')
  );

CREATE POLICY "deposit screenshots own insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'deposit-screenshots'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp')
  );

CREATE POLICY "deposit screenshots own delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'deposit-screenshots'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );
