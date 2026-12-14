import type { LatLng, RouteLeg, Venue } from '../types';

const EARTH_RADIUS_M = 6371000;
/** Typical urban walking speed (m/s). */
export const WALK_SPEED = 1.3;
/** Streets aren't straight lines: a common detour factor for urban walking. */
const DETOUR_FACTOR = 1.3;

export function haversine(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(s));
}

function pathLength(start: LatLng, seq: LatLng[]): number {
  let d = 0;
  let prev = start;
  for (const p of seq) {
    d += haversine(prev, p);
    prev = p;
  }
  return d;
}

/** 2-opt improvement for an open path with a fixed start point. */
export function twoOpt<T extends LatLng>(start: LatLng, seq: T[]): T[] {
  let best = [...seq];
  let bestLen = pathLength(start, best);
  let improved = true;
  let iterations = 0;
  while (improved && iterations++ < 100) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let k = i + 1; k < best.length; k++) {
        const candidate = [...best.slice(0, i), ...best.slice(i, k + 1).reverse(), ...best.slice(k + 1)];
        const len = pathLength(start, candidate);
        if (len + 0.5 < bestLen) {
          best = candidate;
          bestLen = len;
          improved = true;
        }
      }
    }
  }
  return best;
}

export interface PlannedRoute<V extends Venue = Venue> {
  venues: V[];
  /** Venues that were found but not used — offered as replacements. */
  alternates: V[];
  totalMeters: number;
  /** Legs longer than the walk-radius preference. */
  longLegs: number;
}

/**
 * Picks `count` venues and orders them into a compact walking route.
 *
 * Strategy: try every candidate within reach of the start as the first stop, greedily extend
 * with the nearest unused venue (preferring legs within `maxLegMeters`), then polish the order
 * with 2-opt. The shortest resulting path wins.
 */
export function planRoute<V extends Venue>(start: LatLng, candidates: V[], count: number, maxLegMeters: number): PlannedRoute<V> {
  const unique = dedupe(candidates);
  if (unique.length < count) {
    throw new Error(`Only ${unique.length} suitable venues found — need ${count}. Try a wider walk radius or fewer holes.`);
  }

  const firstStops = [...unique].sort((a, b) => haversine(start, a) - haversine(start, b)).slice(0, 6);
  let best: V[] | null = null;
  let bestLen = Infinity;

  for (const first of firstStops) {
    const chosen: V[] = [first];
    const pool = unique.filter((v) => v !== first);
    while (chosen.length < count) {
      const last = chosen[chosen.length - 1];
      pool.sort((a, b) => haversine(last, a) - haversine(last, b));
      const within = pool.findIndex((v) => haversine(last, v) <= maxLegMeters);
      const pick = pool.splice(within >= 0 ? within : 0, 1)[0];
      chosen.push(pick);
    }
    const ordered = twoOpt(start, chosen);
    const len = pathLength(start, ordered);
    if (len < bestLen) {
      best = ordered;
      bestLen = len;
    }
  }

  const venues = best!;
  const used = new Set(venues.map((v) => v.placeId));
  let longLegs = 0;
  let prev: LatLng = start;
  for (const v of venues) {
    if (haversine(prev, v) > maxLegMeters) longLegs++;
    prev = v;
  }
  return {
    venues,
    alternates: unique.filter((v) => !used.has(v.placeId)),
    totalMeters: bestLen,
    longLegs,
  };
}

function dedupe<V extends Venue>(venues: V[]): V[] {
  const seen = new Set<string>();
  return venues.filter((v) => (seen.has(v.placeId) ? false : (seen.add(v.placeId), true)));
}

/** Straight-line walking estimate — used only in dev mode, always labelled as an estimate. */
/** Distance and walking time measured along a Google walking path (we don't store Google's own). */
export function legFromPolyline(polyline: string): RouteLeg {
  const path = decodePolyline(polyline);
  let meters = 0;
  for (let i = 1; i < path.length; i++) meters += haversine(path[i - 1], path[i]);
  return {
    distanceMeters: Math.round(meters),
    durationSeconds: Math.round(meters / WALK_SPEED),
    polyline,
    source: 'google',
  };
}

export function estimateLeg(a: LatLng, b: LatLng): RouteLeg {
  const meters = haversine(a, b) * DETOUR_FACTOR;
  return {
    distanceMeters: Math.round(meters),
    durationSeconds: Math.round(meters / WALK_SPEED),
    polyline: null,
    source: 'estimate',
  };
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

export function formatWalk(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m walk` : `${mins} min walk`;
}

/** Decodes a Google encoded polyline. */
export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    for (const axis of [0, 1]) {
      let result = 0;
      let shift = 0;
      let b: number;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}
