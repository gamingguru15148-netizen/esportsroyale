CREATE POLICY "result proofs own upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'result-proofs' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "result proofs own read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'result-proofs' AND ((storage.foldername(name))[1] = (select auth.uid())::text OR (select public.has_role((select auth.uid()), 'admin'))));