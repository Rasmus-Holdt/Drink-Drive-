-- profiles: clients may only read the public columns.
-- The old table-level SELECT let any signed-in user (guests too) read every column, including
-- premium_source, which holds 'promo:<CODE>' after a promo redemption — i.e. working promo codes.
-- RLS still allows reading every row (other players' names/avatars), but only these columns.
-- Edge Functions use the service role and are not affected.
revoke select on public.profiles from anon, authenticated;
grant select (id, display_name, avatar_color, avatar_path, is_premium) on public.profiles to authenticated;
