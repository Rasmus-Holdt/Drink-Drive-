-- Drink & Drive? — clients may only read the public columns of profiles
-- The table-level SELECT let every signed-in user (guests too) read every column, including
-- premium_source, which holds 'promo:<CODE>' after a promo redemption, i.e. working promo codes.
-- RLS still lets players read each other's rows (names, colours, pictures), but only these columns.
-- Edge Functions use the service role and are not affected.
revoke select on public.profiles from anon, authenticated;
grant select (id, display_name, avatar_color, avatar_path, is_premium) on public.profiles to authenticated;
