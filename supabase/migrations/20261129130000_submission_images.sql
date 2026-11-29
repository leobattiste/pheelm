-- Photos filmmakers add to "Submit your film": cast and crew photos, director photos and stills,
-- the poster and backdrop, and stills from the film.
--
-- A public bucket (like avatars): the review page and the draft show them by address, and the
-- addresses are random. Members can only write into their own folder, and only the .webp files
-- /api/submit/photo makes after checking and resizing the image. Admins can remove any of them,
-- which is what rejecting a submission does. Approving a submission copies the images the draft
-- uses into the "images" bucket, so the catalog never points at a member's folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submission-images', 'submission-images', true, 1048576, array['image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/webp'];

drop policy if exists "members upload own submission images" on storage.objects;
create policy "members upload own submission images" on storage.objects for insert to authenticated
  with check (bucket_id = 'submission-images' and (storage.foldername(name))[1] = (select auth.uid())::text and storage.extension(name) = 'webp');

drop policy if exists "members read own submission images" on storage.objects;
create policy "members read own submission images" on storage.objects for select to authenticated
  using (bucket_id = 'submission-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "members delete own submission images" on storage.objects;
create policy "members delete own submission images" on storage.objects for delete to authenticated
  using (bucket_id = 'submission-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "admins remove submission images" on storage.objects;
create policy "admins remove submission images" on storage.objects for delete to authenticated
  using (bucket_id = 'submission-images' and (select public.is_admin()));

-- A submission now carries its cast, directors and stills, which can run past 32 KB.
alter table public.submissions drop constraint if exists submissions_details_size;
alter table public.submissions add constraint submissions_details_size
  check (details is null or pg_column_size(details) <= 65536);
