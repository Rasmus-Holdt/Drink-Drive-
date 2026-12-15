-- Drink & Drive? — new lobbies skip venues rated below 3.5 by default
-- Mirrors DEFAULT_MIN_RATING in src/lib/game/rules.ts. "Any" (0) can still be picked in settings.
-- Existing lobbies keep the rating they have. The places function also requires 10+ reviews.

create or replace function public.default_settings()
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'holes', 6, 'difficulty', 'medium', 'start', null, 'walkRadius', 'standard',
    'venueMix', 'mixed', 'minRating', 3.5,
    'options', jsonb_build_object('scoreCap', true, 'challenges', false, 'mulligans', false,
                                  'hazards', false, 'gameName', null)
  );
$$;

-- Unchanged except that a missing or invalid minRating now falls back to 3.5 instead of 0.
create or replace function public.sanitize_settings(s jsonb, premium boolean)
returns jsonb language plpgsql immutable as $$
declare
  max_holes int := case when premium then 18 else 9 end;
  holes int := greatest(3, least(max_holes, coalesce((s ->> 'holes')::int, 6)));
  difficulty text := coalesce(s ->> 'difficulty', 'medium');
  walk text := coalesce(s ->> 'walkRadius', 'standard');
  mix text := coalesce(s ->> 'venueMix', 'mixed');
  min_rating numeric := coalesce((s ->> 'minRating')::numeric, 3.5);
  opts jsonb := coalesce(s -> 'options', '{}'::jsonb);
  game_name text := nullif(left(trim(coalesce(opts ->> 'gameName', '')), 40), '');
  start jsonb := s -> 'start';
begin
  if difficulty not in ('easy', 'medium', 'hard') then difficulty := 'medium'; end if;
  if walk not in ('compact', 'standard', 'explorer') then walk := 'standard'; end if;
  if mix not in ('bars', 'mixed', 'alcohol_free') then mix := 'mixed'; end if;
  if min_rating not in (0, 3.5, 4, 4.5) then min_rating := 3.5; end if;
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
