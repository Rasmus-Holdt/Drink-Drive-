import { decodePolyline } from '@/lib/game/route';
import type { Hole, LatLng } from '@/lib/types';

/** How a hole pin and the leg into it are drawn: the current hole stands out, finished ones fade. */
export type HoleLook = 'active' | 'done' | 'next';

export const holeLook = (number: number, currentHole?: number): HoleLook =>
  currentHole === number ? 'active' : currentHole !== undefined && number < currentHole ? 'done' : 'next';

export interface MapLeg {
  number: number;
  path: LatLng[];
  /** No walking polyline (dev-mode estimate): drawn as a dashed straight line. */
  estimate: boolean;
  look: HoleLook;
}

/** The walking leg into each hole, from the start for hole 1 and from the previous hole after that. */
export function routeLegs(start: LatLng | null, holes: Hole[], currentHole?: number): MapLeg[] {
  return holes.map((h, i) => {
    const prev = i === 0 ? start : holes[i - 1].venue;
    const path = h.leg?.polyline ? decodePolyline(h.leg.polyline) : prev ? [prev, h.venue] : [h.venue];
    return { number: h.number, path, estimate: !h.leg?.polyline, look: holeLook(h.number, currentHole) };
  });
}

/** Leg colours, shared by every map so web and phone look the same. */
export const LEG_STYLE: Record<HoleLook, { color: string; opacity: number; width: number }> = {
  active: { color: '#C6FF3D', opacity: 1, width: 5 },
  done: { color: '#FFFFFF', opacity: 0.25, width: 3 },
  next: { color: '#C6FF3D', opacity: 0.45, width: 3 },
};

/**
 * A darker, wider line drawn under every leg so the route stays readable on bright satellite imagery.
 * Pins get a dark ring for the same reason.
 */
export const LEG_CASING = { color: '#07080A', opacity: 0.8, extraWidth: 4 } as const;
export const PIN_RING = 'rgba(7,8,10,0.85)';

/** Shown before there is anything to frame: the user's position if we already know it, else the world. */
export const WORLD_VIEW = { center: { lat: 30, lng: 0 }, zoom: 2 } as const;
export const NEARBY_ZOOM = 13;
