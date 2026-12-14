-- Google Maps Platform content rules (EEA Service Specific Terms, Places §15 / Routes §20):
--  * place_id may be stored indefinitely;
--  * latitude/longitude at most 30 consecutive days, then deleted;
--  * nothing else (names, addresses, ratings, types, Maps links, Routes distance/duration).
-- Venue details are now fetched live by the host (places function, action 'details').
-- Walking paths (encoded polylines = coordinates) are kept like coordinates; the app derives
-- distance and walking time from them.

-- ───────────────────────────── what may be stored ─────────────────────────────
create or replace function public.storable_venue(v jsonb)
returns jsonb language sql immutable as $$
  select case when v is null or jsonb_typeof(v) <> 'object' then null else jsonb_build_object(
    'placeId', left(v ->> 'placeId', 300),
    'lat', (v ->> 'lat')::float8,
    'lng', (v ->> 'lng')::float8,
    'source', case when v ->> 'source' = 'sample' then 'sample' else 'google' end)
  end;
$$;

create or replace function public.storable_leg(l jsonb)
returns jsonb language sql immutable as $$
  select case
    when l is null or jsonb_typeof(l) <> 'object' then null
    -- Our own straight-line estimate (dev mode), not Google content.
    when l ->> 'source' = 'estimate' then jsonb_build_object(
      'distanceMeters', (l ->> 'distanceMeters')::numeric, 'durationSeconds', (l ->> 'durationSeconds')::numeric,
      'polyline', null, 'source', 'estimate')
    when l ->> 'polyline' is null then null
    else jsonb_build_object('polyline', left(l ->> 'polyline', 20000), 'source', 'google')
  end;
$$;

create or replace function public.storable_venues(a jsonb)
returns jsonb language sql immutable as $$
  select case when a is null or jsonb_typeof(a) <> 'array' then '[]'::jsonb else coalesce(
    (select jsonb_agg(public.storable_venue(e)) from (select e from jsonb_array_elements(a) e limit 60) x),
    '[]'::jsonb) end;
$$;

-- ───────────────────────────── 30-day clock ─────────────────────────────
-- When coordinates were first stored in a lobby (start point, candidates or holes). Conservative:
-- replacing coordinates later does not restart the clock.
alter table public.lobbies add column geo_cached_at timestamptz;

create or replace function public.lobbies_geo_clock()
returns trigger language plpgsql as $$
begin
  if new.geo_cached_at is null and (
       (jsonb_typeof(new.settings -> 'start') = 'object' and new.settings -> 'start' ? 'lat')
    or jsonb_array_length(coalesce(new.candidates, '[]'::jsonb)) > 0) then
    new.geo_cached_at := now();
  end if;
  return new;
end $$;

create trigger lobbies_geo_clock
  before insert or update on public.lobbies
  for each row execute function public.lobbies_geo_clock();

-- set_route: as before, but stores only place ID + coordinates and the walking path.
create or replace function public.set_route(p_lobby uuid, p_holes jsonb, p_candidates jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  h jsonb;
  difficulty text;
  expected int;
begin
  l := require_host(p_lobby);
  if l.status not in ('waiting', 'routing') then raise exception 'INVALID_STATE'; end if;
  expected := (l.settings ->> 'holes')::int;
  difficulty := l.settings ->> 'difficulty';
  if jsonb_typeof(p_holes) <> 'array' or jsonb_array_length(p_holes) <> expected then
    raise exception 'ROUTE_INCOMPLETE';
  end if;

  delete from holes where lobby_id = p_lobby;
  for h in select * from jsonb_array_elements(p_holes) loop
    if (h ->> 'par')::int not between difficulty_par_min(difficulty) and difficulty_par_max(difficulty) then
      raise exception 'INVALID_STATE';
    end if;
    if (h ->> 'number')::int not between 1 and expected then raise exception 'INVALID_STATE'; end if;
    if storable_venue(h -> 'venue') is null then raise exception 'INVALID_STATE'; end if;
    insert into holes (lobby_id, number, par, venue, challenge, leg)
    values (
      p_lobby, (h ->> 'number')::int, (h ->> 'par')::int, storable_venue(h -> 'venue'),
      case when (l.settings -> 'options' ->> 'challenges')::boolean then left(h ->> 'challenge', 200) else null end,
      storable_leg(h -> 'leg'));
  end loop;
  update lobbies set status = 'routing',
    candidates = storable_venues(p_candidates),
    geo_cached_at = coalesce(geo_cached_at, now())
  where id = p_lobby;
end $$;

-- rematch: as before, but the copied start point keeps the old lobby's 30-day clock.
create or replace function public.rematch(p_lobby uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  new_id uuid;
  attempt int := 0;
begin
  l := require_host(p_lobby);
  if l.status <> 'finished' then raise exception 'INVALID_STATE'; end if;
  if l.next_lobby_id is not null then return l.next_lobby_id; end if;
  loop
    begin
      insert into lobbies (code, host_id, settings, geo_cached_at)
      values (new_lobby_code(), auth.uid(), sanitize_settings(l.settings, lobby_premium(p_lobby)), l.geo_cached_at)
      returning id into new_id;
      exit;
    exception when unique_violation then
      attempt := attempt + 1;
      if attempt > 10 then raise; end if;
    end;
  end loop;
  insert into lobby_players (lobby_id, user_id)
    select new_id, user_id from lobby_players where lobby_id = p_lobby;
  update lobbies set next_lobby_id = new_id where id = p_lobby;
  return new_id;
end $$;

-- ───────────────────────────── purge after 30 days ─────────────────────────────
-- Runs daily, so it uses 29 days to stay inside "at most 30". Returns the number of lobbies purged.
create or replace function public.purge_expired_geo(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = public as $$
declare
  cutoff timestamptz := p_now - interval '29 days';
  n int;
begin
  -- Not started: the planned course is stale anyway, drop it.
  delete from holes h using lobbies l
    where h.lobby_id = l.id and l.geo_cached_at < cutoff and l.status in ('waiting', 'routing');
  -- Started or finished: scores hang off the holes, so keep them with just the place ID.
  update holes h set venue = jsonb_build_object('placeId', h.venue -> 'placeId', 'source', h.venue -> 'source'), leg = null
    from lobbies l where h.lobby_id = l.id and l.geo_cached_at < cutoff;
  update lobbies set
    candidates = '[]'::jsonb,
    settings = case when jsonb_typeof(settings -> 'start') = 'object' then jsonb_set(settings, '{start}', 'null'::jsonb) else settings end,
    status = case when status = 'routing' then 'waiting' else status end,
    geo_cached_at = null
  where geo_cached_at < cutoff;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.purge_expired_geo(timestamptz) from public, anon, authenticated;

-- Daily at 03:17 UTC with pg_cron (available on Supabase; skipped where it isn't, e.g. tests).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('purge-expired-google-coordinates', '17 3 * * *', 'select public.purge_expired_geo()');
  end if;
end $$;

-- ───────────────────────────── clean up what is already stored ─────────────────────────────
update public.holes set venue = public.storable_venue(venue), leg = public.storable_leg(leg);
update public.lobbies set candidates = public.storable_venues(candidates);
-- Start labels may be Google place names from the old start search. Keep only "My location".
update public.lobbies
  set settings = jsonb_set(settings, '{start,label}', '"Start point"'::jsonb)
  where jsonb_typeof(settings -> 'start') = 'object' and settings -> 'start' ->> 'label' is distinct from 'My location';
-- Unknown age: count existing coordinates from when the lobby was created, then purge the old ones.
update public.lobbies l set geo_cached_at = l.created_at
  where (jsonb_typeof(l.settings -> 'start') = 'object' and l.settings -> 'start' ? 'lat')
     or jsonb_array_length(l.candidates) > 0
     or exists (select 1 from public.holes h where h.lobby_id = l.id);
select public.purge_expired_geo();
