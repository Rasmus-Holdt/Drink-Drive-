-- Drink & Drive? — core schema
-- Design notes
--  * All state transitions (create, join, configure, route, start, score, advance) go through
--    SECURITY DEFINER RPCs that validate the caller. Tables are readable by lobby members via RLS;
--    direct writes are limited to what RLS explicitly allows.
--  * Premium is decided by the host's profile. A lobby is "premium" while its host is premium, and
--    every player in that lobby gets the Premium features. `profiles.is_premium` is not writable by
--    clients — only by the service role (billing webhook / promo redemption Edge Function).


-- ───────────────────────────── profiles ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Player' check (char_length(display_name) between 1 and 24),
  avatar_color text not null default '#C6FF3D' check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  is_premium boolean not null default false,
  premium_source text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are readable by signed-in users"
  on public.profiles for select to authenticated using (true);

create policy "users update their own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Column-level privileges: clients may only change cosmetic fields.
revoke update on public.profiles from authenticated, anon;
grant update (display_name, avatar_color) on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_color)
  values (
    new.id,
    coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'display_name'), 24), ''), 'Player'),
    coalesce(new.raw_user_meta_data ->> 'avatar_color', '#C6FF3D')
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────────── lobbies ─────────────────────────────
create table public.lobbies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting', 'routing', 'playing', 'finished')),
  settings jsonb not null,
  current_hole int not null default 0,
  candidates jsonb not null default '[]'::jsonb,
  next_lobby_id uuid references public.lobbies (id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create index lobbies_host_idx on public.lobbies (host_id);

create table public.lobby_players (
  lobby_id uuid not null references public.lobbies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (lobby_id, user_id)
);

create index lobby_players_user_idx on public.lobby_players (user_id);

create table public.holes (
  lobby_id uuid not null references public.lobbies (id) on delete cascade,
  number int not null check (number between 1 and 18),
  par int not null check (par between 2 and 6),
  venue jsonb not null,
  challenge text,
  leg jsonb,
  primary key (lobby_id, number)
);

create table public.scores (
  lobby_id uuid not null references public.lobbies (id) on delete cascade,
  hole_number int not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  strokes int not null check (strokes between 1 and 20),
  penalties int not null default 0 check (penalties between 0 and 10),
  mulligan boolean not null default false,
  challenge_done boolean,
  entered_by uuid not null references public.profiles (id),
  updated_at timestamptz not null default now(),
  primary key (lobby_id, hole_number, user_id),
  foreign key (lobby_id, hole_number) references public.holes (lobby_id, number) on delete cascade
);

-- One mulligan per player per game.
create unique index scores_one_mulligan on public.scores (lobby_id, user_id) where mulligan;

-- ───────────────────────────── helpers ─────────────────────────────
create or replace function public.is_member(p_lobby uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from lobby_players where lobby_id = p_lobby and user_id = auth.uid());
$$;

create or replace function public.lobby_premium(p_lobby uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_premium from lobbies l join profiles p on p.id = l.host_id where l.id = p_lobby), false);
$$;

create or replace function public.require_host(p_lobby uuid)
returns public.lobbies language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  select * into l from lobbies where id = p_lobby for update;
  if not found then raise exception 'LOBBY_NOT_FOUND'; end if;
  if l.host_id <> auth.uid() then raise exception 'NOT_HOST'; end if;
  return l;
end $$;

create or replace function public.default_settings()
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'holes', 6, 'difficulty', 'medium', 'start', null, 'walkRadius', 'standard',
    'venueMix', 'mixed', 'minRating', 0,
    'options', jsonb_build_object('scoreCap', true, 'challenges', false, 'mulligans', false,
                                  'hazards', false, 'gameName', null)
  );
$$;

-- Mirrors sanitizeSettings() in src/lib/game/rules.ts — the server is the source of truth.
create or replace function public.sanitize_settings(s jsonb, premium boolean)
returns jsonb language plpgsql immutable as $$
declare
  max_holes int := case when premium then 18 else 9 end;
  holes int := greatest(3, least(max_holes, coalesce((s ->> 'holes')::int, 6)));
  difficulty text := coalesce(s ->> 'difficulty', 'medium');
  walk text := coalesce(s ->> 'walkRadius', 'standard');
  mix text := coalesce(s ->> 'venueMix', 'mixed');
  min_rating numeric := coalesce((s ->> 'minRating')::numeric, 0);
  opts jsonb := coalesce(s -> 'options', '{}'::jsonb);
  game_name text := nullif(left(trim(coalesce(opts ->> 'gameName', '')), 40), '');
  start jsonb := s -> 'start';
begin
  if difficulty not in ('easy', 'medium', 'hard') then difficulty := 'medium'; end if;
  if walk not in ('compact', 'standard', 'explorer') then walk := 'standard'; end if;
  if mix not in ('bars', 'mixed', 'alcohol_free') then mix := 'mixed'; end if;
  if min_rating not in (0, 3.5, 4, 4.5) then min_rating := 0; end if;
  if start is not null and jsonb_typeof(start) = 'object' then
    start := jsonb_build_object(
      'lat', (start ->> 'lat')::float8, 'lng', (start ->> 'lng')::float8,
      'label', left(coalesce(start ->> 'label', 'Start'), 80));
  else
    start := null;
  end if;
  return jsonb_build_object(
    'holes', holes, 'difficulty', difficulty, 'start', start, 'walkRadius', walk,
    'venueMix', mix, 'minRating', min_rating,
    'options', jsonb_build_object(
      'scoreCap', coalesce((opts ->> 'scoreCap')::boolean, true),
      'challenges', premium and coalesce((opts ->> 'challenges')::boolean, false),
      'mulligans', premium and coalesce((opts ->> 'mulligans')::boolean, false),
      'hazards', premium and coalesce((opts ->> 'hazards')::boolean, false),
      'gameName', case when premium then game_name else null end));
end $$;

create or replace function public.new_lobby_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text := '';
begin
  for i in 1..6 loop
    code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return code;
end $$;

-- ───────────────────────────── RLS ─────────────────────────────
alter table public.lobbies enable row level security;
alter table public.lobby_players enable row level security;
alter table public.holes enable row level security;
alter table public.scores enable row level security;

create policy "members read lobby" on public.lobbies
  for select to authenticated using (public.is_member(id));

create policy "members read players" on public.lobby_players
  for select to authenticated using (public.is_member(lobby_id));

-- Leave a lobby yourself, or (as host) remove someone else. The host can't remove themselves.
create policy "leave or host removes" on public.lobby_players
  for delete to authenticated using (
    (user_id = auth.uid() and not exists (select 1 from lobbies l where l.id = lobby_id and l.host_id = auth.uid()))
    or (user_id <> auth.uid() and exists (select 1 from lobbies l where l.id = lobby_id and l.host_id = auth.uid()))
  );

create policy "members read holes" on public.holes
  for select to authenticated using (public.is_member(lobby_id));

create policy "members read scores" on public.scores
  for select to authenticated using (public.is_member(lobby_id));

-- No insert/update policies: writes go through the RPCs below.

-- ───────────────────────────── RPCs ─────────────────────────────
create or replace function public.create_lobby()
returns uuid language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
  attempt int := 0;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  loop
    begin
      insert into lobbies (code, host_id, settings)
      values (new_lobby_code(), auth.uid(), default_settings())
      returning id into new_id;
      exit;
    exception when unique_violation then
      attempt := attempt + 1;
      if attempt > 10 then raise; end if;
    end;
  end loop;
  insert into lobby_players (lobby_id, user_id) values (new_id, auth.uid());
  return new_id;
end $$;

create or replace function public.join_lobby(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  normalized text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if normalized !~ '^[A-HJ-NP-Z2-9]{6}$' then raise exception 'INVALID_CODE'; end if;
  select * into l from lobbies where code = normalized for update;
  if not found then raise exception 'LOBBY_NOT_FOUND'; end if;
  -- Rejoining a lobby you're already in always works (e.g. after an app restart).
  if exists (select 1 from lobby_players where lobby_id = l.id and user_id = auth.uid()) then
    return l.id;
  end if;
  if l.status = 'finished' then raise exception 'GAME_FINISHED'; end if;
  if l.status = 'playing' then raise exception 'GAME_IN_PROGRESS'; end if;
  if (select count(*) from lobby_players where lobby_id = l.id) >= 16 then raise exception 'LOBBY_FULL'; end if;
  insert into lobby_players (lobby_id, user_id) values (l.id, auth.uid());
  return l.id;
end $$;

create or replace function public.kick_player(p_lobby uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  l := require_host(p_lobby);
  if p_user = l.host_id then raise exception 'INVALID_STATE'; end if;
  delete from lobby_players where lobby_id = p_lobby and user_id = p_user;
end $$;

create or replace function public.leave_lobby(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  successor uuid;
begin
  select * into l from lobbies where id = p_lobby for update;
  if not found then return; end if;
  delete from lobby_players where lobby_id = p_lobby and user_id = auth.uid();
  if l.host_id = auth.uid() then
    -- Hand the lobby to the longest-standing player; delete it if nobody is left.
    select user_id into successor from lobby_players where lobby_id = p_lobby order by joined_at limit 1;
    if successor is null then
      delete from lobbies where id = p_lobby;
    else
      update lobbies set host_id = successor,
        settings = sanitize_settings(settings, (select is_premium from profiles where id = successor))
      where id = p_lobby;
    end if;
  end if;
end $$;

create or replace function public.update_settings(p_lobby uuid, p_settings jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  clean jsonb;
begin
  l := require_host(p_lobby);
  if l.status not in ('waiting', 'routing') then raise exception 'INVALID_STATE'; end if;
  clean := sanitize_settings(p_settings, lobby_premium(p_lobby));
  -- Changing anything that affects the course discards the reviewed route.
  if l.status = 'routing' and (
       clean -> 'holes' is distinct from l.settings -> 'holes'
    or clean -> 'difficulty' is distinct from l.settings -> 'difficulty'
    or clean -> 'start' is distinct from l.settings -> 'start'
    or clean -> 'walkRadius' is distinct from l.settings -> 'walkRadius'
    or clean -> 'venueMix' is distinct from l.settings -> 'venueMix'
    or clean -> 'minRating' is distinct from l.settings -> 'minRating'
    or (clean -> 'options' ->> 'challenges') is distinct from (l.settings -> 'options' ->> 'challenges')) then
    delete from holes where lobby_id = p_lobby;
    update lobbies set settings = clean, status = 'waiting', candidates = '[]'::jsonb where id = p_lobby;
  else
    update lobbies set settings = clean where id = p_lobby;
  end if;
end $$;

-- Stores the host-reviewed route. Pars are generated client-side by the shared par engine and
-- validated here against the difficulty's allowed range.
create or replace function public.set_route(p_lobby uuid, p_holes jsonb, p_candidates jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  h jsonb;
  min_par int;
  max_par int;
  expected int;
begin
  l := require_host(p_lobby);
  if l.status not in ('waiting', 'routing') then raise exception 'INVALID_STATE'; end if;
  expected := (l.settings ->> 'holes')::int;
  if jsonb_typeof(p_holes) <> 'array' or jsonb_array_length(p_holes) <> expected then
    raise exception 'ROUTE_INCOMPLETE';
  end if;
  select case l.settings ->> 'difficulty' when 'easy' then 2 when 'hard' then 4 else 3 end,
         case l.settings ->> 'difficulty' when 'easy' then 3 when 'hard' then 6 else 5 end
    into min_par, max_par;

  delete from holes where lobby_id = p_lobby;
  for h in select * from jsonb_array_elements(p_holes) loop
    if (h ->> 'par')::int not between min_par and max_par then raise exception 'INVALID_STATE'; end if;
    if (h ->> 'number')::int not between 1 and expected then raise exception 'INVALID_STATE'; end if;
    insert into holes (lobby_id, number, par, venue, challenge, leg)
    values (
      p_lobby, (h ->> 'number')::int, (h ->> 'par')::int, h -> 'venue',
      case when (l.settings -> 'options' ->> 'challenges')::boolean then left(h ->> 'challenge', 200) else null end,
      h -> 'leg');
  end loop;
  update lobbies set status = 'routing',
    candidates = coalesce(p_candidates, '[]'::jsonb)
  where id = p_lobby;
end $$;

create or replace function public.clear_route(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  l := require_host(p_lobby);
  if l.status not in ('waiting', 'routing') then raise exception 'INVALID_STATE'; end if;
  delete from holes where lobby_id = p_lobby;
  update lobbies set status = 'waiting', candidates = '[]'::jsonb where id = p_lobby;
end $$;

create or replace function public.start_game(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  l := require_host(p_lobby);
  if l.status <> 'routing' then raise exception 'ROUTE_INCOMPLETE'; end if;
  if (select count(*) from holes where lobby_id = p_lobby) <> (l.settings ->> 'holes')::int then
    raise exception 'ROUTE_INCOMPLETE';
  end if;
  -- Re-check premium options at tee-off in case the host's Premium lapsed.
  update lobbies set status = 'playing', current_hole = 1, started_at = now(),
    settings = sanitize_settings(settings, lobby_premium(p_lobby))
  where id = p_lobby;
end $$;

-- Players score themselves; the host can score for anyone (dead phone, shy friend…).
create or replace function public.submit_score(
  p_lobby uuid, p_hole int, p_user uuid, p_strokes int, p_penalties int, p_mulligan boolean, p_challenge_done boolean
) returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  select * into l from lobbies where id = p_lobby;
  if not found then raise exception 'LOBBY_NOT_FOUND'; end if;
  if not is_member(p_lobby) then raise exception 'NOT_MEMBER'; end if;
  if p_user <> auth.uid() and l.host_id <> auth.uid() then raise exception 'NOT_HOST'; end if;
  if not exists (select 1 from lobby_players where lobby_id = p_lobby and user_id = p_user) then
    raise exception 'NOT_MEMBER';
  end if;
  if l.status <> 'playing' or p_hole < 1 or p_hole > l.current_hole then raise exception 'INVALID_STATE'; end if;

  insert into scores (lobby_id, hole_number, user_id, strokes, penalties, mulligan, challenge_done, entered_by, updated_at)
  values (
    p_lobby, p_hole, p_user, p_strokes,
    case when (l.settings -> 'options' ->> 'hazards')::boolean then coalesce(p_penalties, 0) else 0 end,
    (l.settings -> 'options' ->> 'mulligans')::boolean and coalesce(p_mulligan, false),
    case when (l.settings -> 'options' ->> 'challenges')::boolean then p_challenge_done else null end,
    auth.uid(), now())
  on conflict (lobby_id, hole_number, user_id) do update set
    strokes = excluded.strokes, penalties = excluded.penalties, mulligan = excluded.mulligan,
    challenge_done = excluded.challenge_done, entered_by = excluded.entered_by, updated_at = now();
exception when unique_violation then
  raise exception 'MULLIGAN_USED';
end $$;

create or replace function public.advance_hole(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  l := require_host(p_lobby);
  if l.status <> 'playing' then raise exception 'INVALID_STATE'; end if;
  if l.current_hole >= (l.settings ->> 'holes')::int then
    update lobbies set status = 'finished', finished_at = now() where id = p_lobby;
  else
    update lobbies set current_hole = current_hole + 1 where id = p_lobby;
  end if;
end $$;

-- New lobby with the same crew and settings. Everyone is carried over and gets a prompt.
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
      insert into lobbies (code, host_id, settings)
      values (new_lobby_code(), auth.uid(), sanitize_settings(l.settings, lobby_premium(p_lobby)))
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

-- One round-trip snapshot of everything a client renders.
create or replace function public.get_lobby_state(p_lobby uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l lobbies;
begin
  select * into l from lobbies where id = p_lobby;
  if not found then raise exception 'LOBBY_NOT_FOUND'; end if;
  if not is_member(p_lobby) then raise exception 'NOT_MEMBER'; end if;
  return jsonb_build_object(
    'lobby', jsonb_build_object(
      'id', l.id, 'code', l.code, 'hostId', l.host_id, 'status', l.status, 'settings', l.settings,
      'currentHole', l.current_hole, 'premium', lobby_premium(l.id), 'candidates', l.candidates,
      'nextLobbyId', l.next_lobby_id, 'createdAt', l.created_at, 'startedAt', l.started_at,
      'finishedAt', l.finished_at),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', p.id, 'displayName', p.display_name, 'avatarColor', p.avatar_color,
        'isHost', p.id = l.host_id, 'joinedAt', lp.joined_at) order by lp.joined_at)
      from lobby_players lp join profiles p on p.id = lp.user_id where lp.lobby_id = l.id), '[]'::jsonb),
    'holes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'number', h.number, 'par', h.par, 'venue', h.venue, 'challenge', h.challenge, 'leg', h.leg)
        order by h.number)
      from holes h where h.lobby_id = l.id), '[]'::jsonb),
    'scores', coalesce((
      select jsonb_agg(jsonb_build_object(
        'holeNumber', s.hole_number, 'userId', s.user_id, 'strokes', s.strokes, 'penalties', s.penalties,
        'mulligan', s.mulligan, 'challengeDone', s.challenge_done, 'enteredBy', s.entered_by,
        'updatedAt', s.updated_at))
      from scores s where s.lobby_id = l.id), '[]'::jsonb)
  );
end $$;

-- Finished games for the profile screen. Ranking applies the score cap and counts unscored holes
-- as the hole maximum (same rule as the results screen); Premium adjustments (challenges,
-- mulligans, hazards) are only applied on the detailed results screen.
create or replace function public.list_history()
returns jsonb language sql stable security definer set search_path = public as $$
  with mine as (
    select l.* from lobbies l
    join lobby_players lp on lp.lobby_id = l.id and lp.user_id = auth.uid()
    where l.status = 'finished'
    order by l.finished_at desc
    limit 50
  ),
  per_hole as (
    select m.id as lobby_id, lp.user_id, h.par, s.strokes,
      case when coalesce((m.settings -> 'options' ->> 'scoreCap')::boolean, true) then
        case m.settings ->> 'difficulty' when 'easy' then h.par + 2 when 'hard' then h.par * 2 else h.par + 3 end
      else h.par * 2 end as max_net
    from mine m
    join lobby_players lp on lp.lobby_id = m.id
    join holes h on h.lobby_id = m.id
    left join scores s on s.lobby_id = m.id and s.user_id = lp.user_id and s.hole_number = h.number
  ),
  totals as (
    select lobby_id, user_id,
      sum(coalesce(least(strokes, max_net), max_net) - par) as to_par,
      count(strokes) as played
    from per_hole
    group by lobby_id, user_id
  ),
  ranked as (
    select t.*, rank() over (partition by t.lobby_id order by (t.played = 0), t.to_par) as rnk
    from totals t
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'lobbyId', m.id, 'code', m.code, 'gameName', m.settings -> 'options' ->> 'gameName',
    'finishedAt', m.finished_at, 'holes', (m.settings ->> 'holes')::int,
    'difficulty', m.settings ->> 'difficulty',
    'playerCount', (select count(*) from lobby_players where lobby_id = m.id),
    'myToPar', (select case when played > 0 then to_par end from ranked r where r.lobby_id = m.id and r.user_id = auth.uid()),
    'myRank', (select rnk from ranked r where r.lobby_id = m.id and r.user_id = auth.uid()),
    'winnerName', (select p.display_name from ranked r join profiles p on p.id = r.user_id
                   where r.lobby_id = m.id and r.rnk = 1 limit 1)
  ) order by m.finished_at desc), '[]'::jsonb)
  from mine m;
$$;

-- Lock down: RPCs are for signed-in users only.
revoke execute on all functions in schema public from anon, public;
grant execute on function
  public.create_lobby(), public.join_lobby(text), public.kick_player(uuid, uuid), public.leave_lobby(uuid),
  public.update_settings(uuid, jsonb), public.set_route(uuid, jsonb, jsonb), public.clear_route(uuid),
  public.start_game(uuid), public.submit_score(uuid, int, uuid, int, int, boolean, boolean),
  public.advance_hole(uuid), public.rematch(uuid), public.get_lobby_state(uuid), public.list_history(),
  public.is_member(uuid), public.lobby_premium(uuid)
to authenticated;

-- ───────────────────────────── realtime ─────────────────────────────
-- Clients subscribe to changes filtered by lobby_id and refetch get_lobby_state().
alter table public.lobby_players replica identity full;
alter table public.scores replica identity full;
alter table public.holes replica identity full;
alter publication supabase_realtime add table public.lobbies, public.lobby_players, public.holes, public.scores;
