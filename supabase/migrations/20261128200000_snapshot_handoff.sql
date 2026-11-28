-- Catalog snapshot rebuilds move off short-lived functions.
--
-- The jobs worker (60 s) spends ~50 s on the job and then rebuilt the whole snapshot (~90 reads)
-- in what was left, and was sometimes killed for it ("Task timed out after 60 seconds"). Admin saves
-- did the same inside their 60 s limit. Now they call request_catalog_snapshot(), which asks the
-- dedicated /api/internal/catalog-snapshot endpoint (300 s) to do it, through pg_net, and returns
-- at once. At most one request every 3 minutes while a rebuild is pending; the 15-minute cron
-- (pheelm-catalog-snapshot) still catches anything missed.

create table if not exists pheelm_private.snapshot_requests (
  id int primary key default 1 check (id = 1),
  requested_at timestamptz not null default now()
);
alter table pheelm_private.snapshot_requests enable row level security;
revoke all on table pheelm_private.snapshot_requests from public, anon, authenticated;

create or replace function public.request_catalog_snapshot()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  live bigint;
  snap bigint;
begin
  select v into live from public.catalog_version where id = 1;
  select version into snap from public.catalog_snapshot where id = 1;
  -- Already current: nothing to do.
  if live is not null and snap is not null and snap >= live then return false; end if;
  -- A rebuild was asked for moments ago and is probably still running.
  if exists (select 1 from pheelm_private.snapshot_requests where id = 1 and requested_at > now() - interval '3 minutes') then
    return false;
  end if;
  insert into pheelm_private.snapshot_requests (id, requested_at) values (1, now())
    on conflict (id) do update set requested_at = excluded.requested_at;
  perform net.http_post(
    url := 'https://www.pheelm.com/api/internal/catalog-snapshot',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'pheelm_worker_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 310000
  );
  return true;
end $$;
revoke all on function public.request_catalog_snapshot() from public, anon, authenticated;
grant execute on function public.request_catalog_snapshot() to service_role;

-- Foreign keys the database advisor flagged as having no index.
create index if not exists admin_jobs_started_by_idx on public.admin_jobs (started_by);
create index if not exists explore_pins_film_id_idx on public.explore_pins (film_id);
create index if not exists explore_pins_pinned_by_idx on public.explore_pins (pinned_by);
