/**
 * What of Google's venue and route content may be stored (see venues.ts for the full rules).
 * No backend imports here: both backends use these helpers.
 */
import { legFromPolyline } from './game/route';
import type { HoleInput } from './backend/types';
import type { RouteLeg, Venue } from './types';

/** What may be stored of a venue. */
export function storableVenue(v: Venue): Venue {
  return { placeId: v.placeId, lat: v.lat, lng: v.lng, source: v.source };
}

/** What may be stored of a walking leg: the path (coordinates). Distance/time are derived. */
export function storableLeg(leg: RouteLeg | null): RouteLeg | null {
  if (!leg) return null;
  if (leg.source === 'estimate') return leg; // our own straight-line estimate
  return { polyline: leg.polyline, source: leg.source } as RouteLeg;
}

/** Fills in distance/time for a stored Google leg (measured along its path). */
export function withLegMetrics(leg: RouteLeg | null): RouteLeg | null {
  if (!leg || leg.source !== 'google') return leg;
  return leg.polyline ? legFromPolyline(leg.polyline) : null;
}

export function hasCoords(v: { lat?: number; lng?: number }): boolean {
  return Number.isFinite(v.lat) && Number.isFinite(v.lng);
}

/** A hole as it may be stored: place ID + coordinates, walking path only. */
export function storableHole(h: HoleInput): HoleInput {
  return { ...h, venue: storableVenue(h.venue), leg: storableLeg(h.leg) };
}
