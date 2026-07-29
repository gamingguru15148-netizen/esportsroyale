CREATE POLICY "avatars readable" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'avatars');
CREATE POLICY "avatars own upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatars own update" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatars own delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "assets readable" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'app-assets');
CREATE POLICY "assets admin write" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'app-assets' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "assets admin update" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'app-assets' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "assets admin delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'app-assets' AND public.has_role(auth.uid(),'admin'));