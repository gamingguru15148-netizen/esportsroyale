ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS steps text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS example_image_path text;
ALTER TABLE public.task_submissions ADD COLUMN IF NOT EXISTS proof_image_path text;

CREATE POLICY "task proofs own upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'task-proofs' AND (storage.foldername(name))[1] = (auth.uid())::text);
CREATE POLICY "task proofs own read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'task-proofs' AND ((storage.foldername(name))[1] = (auth.uid())::text OR public.has_role(auth.uid(),'admin')));