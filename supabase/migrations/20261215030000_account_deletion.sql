-- Account deletion (delete-account Edge Function → auth.admin.deleteUser → profiles cascade).
-- Deleting a user must remove *their* data without breaking or wiping other players' games.

-- 1. scores.entered_by had no ON DELETE action, so deleting a host who had typed in someone
--    else's score failed with a foreign-key violation. Keep the score, forget who typed it.
alter table public.scores alter column entered_by drop not null;
alter table public.scores drop constraint scores_entered_by_fkey;
alter table public.scores add constraint scores_entered_by_fkey
  foreign key (entered_by) references public.profiles (id) on delete set null;

-- 2. A kick ban outlives the host who issued it.
alter table public.lobby_bans alter column banned_by drop not null;
alter table public.lobby_bans drop constraint lobby_bans_banned_by_fkey;
alter table public.lobby_bans add constraint lobby_bans_banned_by_fkey
  foreign key (banned_by) references public.profiles (id) on delete set null;

-- 3. lobbies.host_id cascades: deleting a host deleted the whole lobby, with every other player's
--    holes, scores and history. Before a profile is deleted, hand each of its lobbies to the
--    longest-standing other player (like leave_lobby); delete only lobbies nobody else is in.
--    A trigger (not just the Edge Function) so a deletion from the dashboard is safe too.
create or replace function public.handoff_lobbies_before_profile_delete()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  l lobbies;
  successor uuid;
begin
  for l in select * from lobbies where host_id = old.id for update loop
    select user_id into successor from lobby_players
      where lobby_id = l.id and user_id <> old.id order by joined_at limit 1;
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

revoke all on function public.handoff_lobbies_before_profile_delete() from public, anon, authenticated;

create trigger handoff_lobbies_before_profile_delete
  before delete on public.profiles
  for each row execute function public.handoff_lobbies_before_profile_delete();
