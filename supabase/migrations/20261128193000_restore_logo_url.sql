-- Title logos are wanted after all.
alter table public.films add column if not exists logo_url text;
