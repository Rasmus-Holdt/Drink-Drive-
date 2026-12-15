// Which Google places count as a pub-golf hole. No imports, so tests/logic.test.ts can run it.

const BARS = [
  'bar', 'pub', 'wine_bar', 'cocktail_bar', 'irish_pub', 'lounge_bar', 'sports_bar', 'beer_garden', 'brewpub', 'gastropub',
];
const CAFES = ['cafe', 'coffee_shop', 'tea_house'];

/**
 * Matched against the place's *primary* type (includedPrimaryTypes), so a restaurant that also has a
 * bar, or a waffle stall that also sells coffee, is not a hole.
 */
export const VENUE_TYPES: Record<string, string[]> = {
  bars: BARS,
  mixed: [...BARS, ...CAFES],
  alcohol_free: CAFES,
};

/** Used when the request doesn't say. Matches DEFAULT_VENUE_MIX in the app: bars and pubs only. */
export const DEFAULT_MIX = 'bars';

/** With fewer reviews than this, a rating says little (one five-star review from the owner). */
export const MIN_REVIEWS = 10;
/** Used when the request doesn't say. Matches DEFAULT_SETTINGS.minRating in the app. */
export const DEFAULT_MIN_RATING = 3.5;

export interface RatedPlace {
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
}

/** The minimum rating from the request: 0 means any rating, a missing value means the default. */
export function minRatingFrom(value: unknown): number {
  if (value === undefined || value === null || value === '') return DEFAULT_MIN_RATING;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : DEFAULT_MIN_RATING;
}

export function isGoodVenue(p: RatedPlace, minRating: number): boolean {
  if (!p.location) return false;
  if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') return false;
  if ((p.userRatingCount ?? 0) < MIN_REVIEWS) return false;
  return minRating > 0 ? (p.rating ?? 0) >= minRating : true;
}
