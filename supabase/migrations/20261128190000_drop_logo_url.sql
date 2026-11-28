-- Title logos from TMDB are no longer used anywhere.
alter table public.films drop column if exists logo_url;
