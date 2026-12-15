-- Drink & Drive? — players keep their order after a rematch
-- rematch() copied everyone in with the same joined_at, so the player list and the next host were
-- random. The rematch now keeps the old game's order, and every ordering by joined_at also sorts on
-- user_id so ties are stable. Otherwise the functions are unchanged.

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
  -- Keep the old game's order (it decides who hosts next): one microsecond apart, not all at now().
  insert into lobby_players (lobby_id, user_id, joined_at)
    select new_id, user_id, now() + (row_number() over (order by joined_at, user_id)) * interval '1 microsecond'
    from lobby_players where lobby_id = p_lobby;
  update lobbies set next_lobby_id = new_id where id = p_lobby;
  return new_id;
end $$;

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
        'avatarPath', p.avatar_path, 'isHost', p.id = l.host_id, 'joinedAt', lp.joined_at) order by lp.joined_at, lp.user_id)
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
    select user_id into successor from lobby_players where lobby_id = p_lobby order by joined_at, user_id limit 1;
    if successor is null then
      delete from lobbies where id = p_lobby;
    else
      update lobbies set host_id = successor,
        settings = sanitize_settings(settings, (select is_premium from profiles where id = successor))
      where id = p_lobby;
    end if;
  end if;
end $$;

create or replace function public.handoff_lobbies_before_profile_delete()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  successor uuid;
begin
  for l in select * from lobbies where host_id = old.id for update loop
    select user_id into successor from lobby_players
      where lobby_id = l.id and user_id <> old.id order by joined_at, user_id limit 1;
    if successor is null then
      delete from lobbies where id = l.id;
    elsif l.status in ('waiting', 'routing') then
      update lobbies set host_id = successor,
        settings = sanitize_settings(settings, (select is_premium from profiles where id = successor))
      where id = l.id;
    else
      -- A game in progress or finished keeps the settings it was played with.
      update lobbies set host_id = successor where id = l.id;
    end if;
  end loop;
  return old;
end $$;
