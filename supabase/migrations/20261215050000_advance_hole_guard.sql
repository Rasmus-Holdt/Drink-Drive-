-- Drink & Drive? — moving between holes says which hole the host is on
-- A double tap on "Next hole" used to send the game from hole 1 to hole 3. advance_hole now takes the
-- hole the host's screen shows and does nothing if the game has already moved on. previous_hole lets
-- the host step back one hole the same way. Scores are never touched.

drop function if exists public.advance_hole(uuid);

create or replace function public.advance_hole(p_lobby uuid, p_from int)
returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  l := require_host(p_lobby);
  -- A repeat of a move that already happened (or a tap from an outdated screen): nothing to do.
  if l.status = 'finished' then return; end if;
  if l.status <> 'playing' then raise exception 'INVALID_STATE'; end if;
  if l.current_hole <> p_from then return; end if;
  if l.current_hole >= (l.settings ->> 'holes')::int then
    update lobbies set status = 'finished', finished_at = now() where id = p_lobby;
  else
    update lobbies set current_hole = current_hole + 1 where id = p_lobby;
  end if;
end $$;

create or replace function public.previous_hole(p_lobby uuid, p_from int)
returns void language plpgsql security definer set search_path = public as $$
declare l lobbies;
begin
  l := require_host(p_lobby);
  if l.status <> 'playing' then raise exception 'INVALID_STATE'; end if;
  if l.current_hole <> p_from or l.current_hole <= 1 then return; end if;
  update lobbies set current_hole = current_hole - 1 where id = p_lobby;
end $$;

revoke execute on function public.advance_hole(uuid, int), public.previous_hole(uuid, int) from anon, public;
grant execute on function public.advance_hole(uuid, int), public.previous_hole(uuid, int) to authenticated;
