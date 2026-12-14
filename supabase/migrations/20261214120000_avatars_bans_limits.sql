-- Drink & Drive? — follow-up schema
--  * Par is the number of sips to finish the drink: more sips is EASIER. Easy is now par 4–6,
--    Medium 3–5, Hard 2–3 (never 1: nobody is ever expected to down a drink).
--  * Profile pictures (Supabase Storage bucket `avatars`, one folder per user).
--  * Kicked players are banned from that lobby and can't rejoin with the code.
--  * Per-user rate limits for the Edge Functions.
--  * Game history ranks exactly like the results screen (challenges, mulligans, hazards, and the
--    "an unscored hole never beats a played one" rule).


-- ───────────────────────────── difficulty rules ─────────────────────────────
-- Mirrors DIFFICULTY_INFO in src/lib/game/rules.ts.
create or replace function public.difficulty_par_min(p_difficulty text)
returns int language sql immutable as $$
  select case p_difficulty when 'easy' then 4 when 'hard' then 2 else 3 end;
$$;

create or replace function public.difficulty_par_max(p_difficulty text)
returns int language sql immutable as $$
  select case p_difficulty when 'easy' then 6 when 'hard' then 3 else 5 end;
$$;

create or replace function public.difficulty_cap(p_difficulty text, p_par int)
returns int language sql immutable as $$
  select p_par + case p_difficulty when 'easy' then 2 when 'hard' then 4 else 3 end;
$$;

-- Mirrors challengeAdjustment() in src/lib/game/challenges.ts.
create or replace function public.challenge_adjustment(p_difficulty text, p_done boolean)
returns int language sql immutable as $$
  select case
    when p_done is null then 0
    when p_difficulty = 'easy' then case when p_done then -1 else 0 end
    when p_difficulty = 'hard' then case when p_done then 0 else 2 end
    else case when p_done then -1 else 1 end
  end;
$$;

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


-- ───────────────────────────── profile pictures ─────────────────────────────
-- The path inside the `avatars` bucket, always in the owner's own folder: '<user id>/<file>'.
-- Storing a path (not a URL) means nobody can point their avatar at an outside image.
alter table public.profiles add column avatar_path text
  check (avatar_path is null or (
    char_length(avatar_path) <= 200
    and avatar_path like id::text || '/%'
    and avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]+$'));

grant update (avatar_path) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Public bucket: anyone with the URL can view a picture. Only the owner can write to their folder.
create policy "avatar owner reads own folder" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatar owner uploads to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatar owner updates own folder" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatar owner deletes own folder" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);


-- ───────────────────────────── bans ─────────────────────────────
create table public.lobby_bans (
  lobby_id uuid not null references public.lobbies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  banned_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (lobby_id, user_id)
);

-- Only reachable through the RPCs below.
alter table public.lobby_bans enable row level security;

create or replace function public.kick_player(p_lobby uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  l := require_host(p_lobby);
  if p_user = l.host_id then raise exception 'INVALID_STATE'; end if;
  delete from lobby_players where lobby_id = p_lobby and user_id = p_user;
  insert into lobby_bans (lobby_id, user_id, banned_by) values (p_lobby, p_user, auth.uid())
  on conflict do nothing;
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
  if exists (select 1 from lobby_bans where lobby_id = l.id and user_id = auth.uid()) then
    raise exception 'BANNED';
  end if;
  if l.status = 'finished' then raise exception 'GAME_FINISHED'; end if;
  if l.status = 'playing' then raise exception 'GAME_IN_PROGRESS'; end if;
  if (select count(*) from lobby_players where lobby_id = l.id) >= 16 then raise exception 'LOBBY_FULL'; end if;
  insert into lobby_players (lobby_id, user_id) values (l.id, auth.uid());
  return l.id;
end $$;


-- ───────────────────────────── lobby snapshot (adds avatarPath) ─────────────────────────────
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
        'avatarPath', p.avatar_path, 'isHost', p.id = l.host_id, 'joinedAt', lp.joined_at) order by lp.joined_at)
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


-- ───────────────────────────── history ─────────────────────────────
-- Ranks finished games exactly like computeStandings(..., { fillMissing: true }) on the results
-- screen: net = sips + hazards ± challenge − mulligan (min 1), capped if the cap is on; a hole a
-- player never scored costs the hole maximum, or the worst score anyone took there if higher.
create or replace function public.list_history()
returns jsonb language sql stable security definer set search_path = public as $$
  with mine as (
    select l.* from lobbies l
    join lobby_players lp on lp.lobby_id = l.id and lp.user_id = auth.uid()
    where l.status = 'finished'
    order by l.finished_at desc
    limit 50
  ),
  scored as (
    select s.lobby_id, s.user_id, s.hole_number, s.strokes as raw_strokes,
      case when coalesce((m.settings -> 'options' ->> 'scoreCap')::boolean, true)
        then least(r.raw, difficulty_cap(m.settings ->> 'difficulty', h.par))
        else r.raw end as net
    from mine m
    join scores s on s.lobby_id = m.id
    join lobby_players lp on lp.lobby_id = m.id and lp.user_id = s.user_id
    join holes h on h.lobby_id = m.id and h.number = s.hole_number
    cross join lateral (select greatest(1, s.strokes
        + case when coalesce((m.settings -> 'options' ->> 'hazards')::boolean, false) then s.penalties else 0 end
        + case when coalesce((m.settings -> 'options' ->> 'challenges')::boolean, false)
            then challenge_adjustment(m.settings ->> 'difficulty', s.challenge_done) else 0 end
        - case when coalesce((m.settings -> 'options' ->> 'mulligans')::boolean, false) and s.mulligan then 1 else 0 end
      ) as raw) r
  ),
  worst as (
    select lobby_id, hole_number, max(net) as worst_net from scored group by lobby_id, hole_number
  ),
  per_hole as (
    select m.id as lobby_id, lp.user_id, h.par, sc.net is not null as played,
      coalesce(sc.net, greatest(
        case when coalesce((m.settings -> 'options' ->> 'scoreCap')::boolean, true)
          then difficulty_cap(m.settings ->> 'difficulty', h.par) else h.par * 2 end,
        coalesce(w.worst_net, 0))) as net
    from mine m
    join lobby_players lp on lp.lobby_id = m.id
    join holes h on h.lobby_id = m.id
    left join scored sc on sc.lobby_id = m.id and sc.user_id = lp.user_id and sc.hole_number = h.number
    left join worst w on w.lobby_id = m.id and w.hole_number = h.number
  ),
  totals as (
    select ph.lobby_id, ph.user_id, p.display_name,
      sum(ph.net - ph.par) as to_par, sum(ph.net) as total, count(*) filter (where ph.played) as played
    from per_hole ph join profiles p on p.id = ph.user_id
    group by ph.lobby_id, ph.user_id, p.display_name
  ),
  ranked as (
    select t.*,
      rank() over (partition by t.lobby_id order by (t.played = 0), t.to_par, t.total, t.played desc) as rnk,
      row_number() over (partition by t.lobby_id order by (t.played = 0), t.to_par, t.total, t.played desc, t.display_name) as pos
    from totals t
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'lobbyId', m.id, 'code', m.code, 'gameName', m.settings -> 'options' ->> 'gameName',
    'finishedAt', m.finished_at, 'holes', (m.settings ->> 'holes')::int,
    'difficulty', m.settings ->> 'difficulty',
    'playerCount', (select count(*) from lobby_players where lobby_id = m.id),
    'myToPar', (select case when played > 0 then to_par end from ranked r where r.lobby_id = m.id and r.user_id = auth.uid()),
    'myRank', (select rnk from ranked r where r.lobby_id = m.id and r.user_id = auth.uid()),
    'winnerName', (select display_name from ranked r where r.lobby_id = m.id and r.pos = 1)
  ) order by m.finished_at desc), '[]'::jsonb)
  from mine m;
$$;


-- ───────────────────────────── rate limiting ─────────────────────────────
-- Fixed-window counters, one row per user, bucket and window. Edge Functions call
-- consume_rate_limit() with the caller's JWT before doing any paid Google work.
create table public.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null check (char_length(bucket) between 1 and 40),
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (user_id, bucket, window_start)
);

alter table public.rate_limits enable row level security;

create or replace function public.consume_rate_limit(p_bucket text, p_limit int, p_window_seconds int)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  win timestamptz;
  used int;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_limit < 1 or p_window_seconds < 1 then raise exception 'INVALID_STATE'; end if;
  win := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into rate_limits as r (user_id, bucket, window_start, hits)
  values (auth.uid(), p_bucket, win, 1)
  on conflict (user_id, bucket, window_start) do update set hits = r.hits + 1
  returning hits into used;
  -- Housekeeping: old windows for this user are no longer needed.
  delete from rate_limits where user_id = auth.uid() and window_start < now() - interval '1 day';
  return used <= p_limit;
end $$;


-- ───────────────────────────── grants ─────────────────────────────
revoke execute on all functions in schema public from anon, public;
grant execute on function
  public.create_lobby(), public.join_lobby(text), public.kick_player(uuid, uuid), public.leave_lobby(uuid),
  public.update_settings(uuid, jsonb), public.set_route(uuid, jsonb, jsonb), public.clear_route(uuid),
  public.start_game(uuid), public.submit_score(uuid, int, uuid, int, int, boolean, boolean),
  public.advance_hole(uuid), public.rematch(uuid), public.get_lobby_state(uuid), public.list_history(),
  public.is_member(uuid), public.lobby_premium(uuid), public.consume_rate_limit(text, int, int)
to authenticated;
