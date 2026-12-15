-- Drink & Drive? — lobby size follows the host's Premium
--  * Free lobbies take up to 4 players, Premium lobbies up to 16. Mirrors FREE_MAX_PLAYERS /
--    PREMIUM_MAX_PLAYERS in src/lib/game/rules.ts.
--  * The cap is checked when someone joins. If the host's Premium lapses, everyone already in the
--    lobby stays (and can rejoin after an app restart); only new players are turned away.
--  * A full free lobby raises LOBBY_FULL with hint FREE_LIMIT, so the app can say Premium allows more.

create or replace function public.lobby_max_players(p_lobby uuid)
returns int language sql stable security definer set search_path = public as $$
  select case when lobby_premium(p_lobby) then 16 else 4 end;
$$;

create or replace function public.join_lobby(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  normalized text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if normalized !~ '^[A-HJ-NP-Z2-9]{6}$' then raise exception 'INVALID_CODE'; end if;
  -- The row lock serialises joins to the same lobby, so two people can't both take the last seat.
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
  if (select count(*) from lobby_players where lobby_id = l.id) >= lobby_max_players(l.id) then
    raise exception 'LOBBY_FULL'
      using hint = case when lobby_premium(l.id) then 'PREMIUM_LIMIT' else 'FREE_LIMIT' end;
  end if;
  insert into lobby_players (lobby_id, user_id) values (l.id, auth.uid());
  return l.id;
end $$;

revoke execute on function public.lobby_max_players(uuid) from anon, public;
grant execute on function public.lobby_max_players(uuid) to authenticated;
