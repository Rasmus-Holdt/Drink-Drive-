import type { Difficulty, GameSettings, WalkRadius, VenueMix } from '../types';

export const FREE_MAX_HOLES = 9;
export const PREMIUM_MAX_HOLES = 18;
export const MIN_HOLES = 3;
export const FREE_MAX_PLAYERS = 4;
export const PREMIUM_MAX_PLAYERS = 16;

/**
 * How many players a lobby takes: more when the host has Premium. Checked when someone joins (see
 * `lobby_max_players()` in the database), so players already in a lobby stay if Premium lapses.
 */
export const maxPlayers = (premium: boolean) => (premium ? PREMIUM_MAX_PLAYERS : FREE_MAX_PLAYERS);

export const MIN_RATING_OPTIONS = [0, 3.5, 4, 4.5] as const;
/** New lobbies skip venues rated below this. Mirrored by default_settings() in the database. */
export const DEFAULT_MIN_RATING = 3.5;
/**
 * New lobbies only pick bars and pubs; the host can switch to Mixed or Alcohol-free in settings.
 * Mirrored by default_settings() in the database and the places function's fallback.
 */
export const DEFAULT_VENUE_MIX: VenueMix = 'bars';
/** Venues also need this many Google reviews (see supabase/functions/places/venues.ts). */
export const MIN_VENUE_REVIEWS = 10;

export const DEFAULT_SETTINGS: GameSettings = {
  holes: 6,
  difficulty: 'medium',
  start: null,
  walkRadius: 'standard',
  venueMix: DEFAULT_VENUE_MIX,
  minRating: DEFAULT_MIN_RATING,
  options: {
    scoreCap: true,
    challenges: false,
    mulligans: false,
    hazards: false,
    gameName: null,
  },
};

/**
 * Par = the number of sips to finish the drink at that hole. More sips allowed is easier, so
 * Easy has the HIGHEST pars and Hard the lowest. Mirrored by `difficulty_par_range()` and
 * `difficulty_cap()` in the database.
 */
export const DIFFICULTY_INFO: Record<
  Difficulty,
  { label: string; tagline: string; parRange: [number, number]; cap: (par: number) => number | null }
> = {
  easy: {
    label: 'Easy',
    tagline: 'Most sips per drink, no rush. Forgiving cap. Great for mixed groups.',
    parRange: [4, 6],
    cap: (par) => par + 2,
  },
  medium: {
    label: 'Medium',
    tagline: 'Balanced pars: a few relaxed holes, a few quick ones.',
    parRange: [3, 5],
    cap: (par) => par + 3,
  },
  hard: {
    label: 'Hard',
    tagline: 'Fewest sips per drink, tougher challenges, harsher penalties.',
    parRange: [2, 3],
    cap: (par) => par + 4,
  },
};

export const WALK_RADIUS_INFO: Record<
  WalkRadius,
  { label: string; detail: string; searchRadius: number; maxLegMeters: number }
> = {
  compact: { label: 'Compact', detail: 'Short hops · ≈ 5 min walks', searchRadius: 900, maxLegMeters: 500 },
  standard: { label: 'Standard', detail: 'Neighbourhood · ≈ 10 min walks', searchRadius: 1600, maxLegMeters: 1000 },
  explorer: { label: 'Explorer', detail: 'Cross-town · ≈ 20 min walks', searchRadius: 3000, maxLegMeters: 2000 },
};

export const VENUE_MIX_INFO: Record<VenueMix, { label: string; detail: string }> = {
  bars: { label: 'Bars & pubs', detail: 'Classic pub golf venues' },
  mixed: { label: 'Mixed', detail: 'Bars, pubs and cafés' },
  alcohol_free: { label: 'Alcohol-free', detail: 'Cafés & coffee shops only' },
};

/**
 * Removes Premium-only settings when the host does not have Premium.
 * The server applies the same rules (see `update_settings` in the migration).
 */
export function sanitizeSettings(settings: GameSettings, premium: boolean): GameSettings {
  const maxHoles = premium ? PREMIUM_MAX_HOLES : FREE_MAX_HOLES;
  const holes = Math.max(MIN_HOLES, Math.min(maxHoles, Math.round(settings.holes)));
  const name = settings.options.gameName?.trim().slice(0, 40) || null;
  return {
    ...settings,
    holes,
    venueMix: settings.venueMix in VENUE_MIX_INFO ? settings.venueMix : DEFAULT_VENUE_MIX,
    minRating: MIN_RATING_OPTIONS.includes(settings.minRating as never) ? settings.minRating : DEFAULT_MIN_RATING,
    options: {
      scoreCap: settings.options.scoreCap,
      challenges: premium && settings.options.challenges,
      mulligans: premium && settings.options.mulligans,
      hazards: premium && settings.options.hazards,
      gameName: premium ? name : null,
    },
  };
}
