-- Admin automation: allow the "Fill missing stills" job (kind 'backdrops', lib/jobs.ts).
alter table public.admin_jobs drop constraint admin_jobs_kind_check;
alter table public.admin_jobs add constraint admin_jobs_kind_check
  check (kind = any (array['posters','synopses','backdrops','credits','people','awards','watch','extras','changes']::text[]));
