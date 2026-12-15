import type { Hole, LatLng } from '@/lib/types';

/**
 * The points the map camera should frame: while playing, the walk into the current hole (from the
 * start for hole 1, otherwise from the previous hole); before or after the round, the whole route.
 */
export function cameraFocus(start: LatLng | null, holes: Hole[], currentHole?: number): LatLng[] {
  const route = [...(start ? [start] : []), ...holes.map((h) => h.venue)];
  if (!currentHole) return route;
  const to = holes[currentHole - 1]?.venue;
  if (!to) return route;
  const from = currentHole === 1 ? start : holes[currentHole - 2]?.venue;
  return from ? [from, to] : [to];
}

/**
 * The lobby is refetched on every realtime change and every 15 s, which hands the map new objects with
 * the same coordinates. Comparing this key instead of the objects keeps the camera still until the
 * route or the current hole really changes.
 */
export const coordsKey = (points: LatLng[]): string => JSON.stringify(points.map((p) => [p.lat, p.lng]));

export const parseCoordsKey = (key: string): LatLng[] =>
  (JSON.parse(key) as [number, number][]).map(([lat, lng]) => ({ lat, lng }));

/** True when every point is the same place, where fitting to bounds would zoom in all the way. */
export const isSinglePlace = (points: LatLng[]): boolean =>
  points.every((p) => p.lat === points[0].lat && p.lng === points[0].lng);
