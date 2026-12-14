/**
 * Google Maps Platform content rules (EEA terms), in one place:
 *  - Store only place IDs (forever) and coordinates (≤ 30 days; the server purges them).
 *  - Venue names/addresses/types are fetched live and kept in memory only (this cache).
 *  - Places content must not be shown "with any map" — on, next to or visually tied to a map —
 *    so screens show either the map (numbered pins only) or names, never both.
 * Cost control (plan option C): only the host's phone asks Google for names.
 */
import { useEffect, useMemo, useState } from 'react';

import { backend } from './backend';
import type { VenueInfo, VenueResult } from './types';

export { hasCoords } from './venueStorage';

// In-memory only: lives as long as the app process. Never persisted.
const cache = new Map<string, VenueInfo>();

export function rememberVenueInfo(results: VenueResult[]) {
  for (const r of results) cache.set(r.placeId, { name: r.name, address: r.address, primaryType: r.primaryType, mapsUri: r.mapsUri });
}

/**
 * Live venue details for the given place IDs. Only fetched when `enabled` (the host), and only for
 * IDs not already in memory. Returns what is known so far.
 */
export function useVenueInfo(lobbyId: string, placeIds: string[], enabled: boolean): Record<string, VenueInfo> {
  const key = placeIds.join(',');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled || !key) return;
    const missing = key.split(',').filter((id) => !cache.has(id));
    if (!missing.length) return;
    let cancelled = false;
    backend
      .venueInfo(lobbyId, missing.slice(0, 40))
      .then((info) => {
        for (const [id, v] of Object.entries(info)) cache.set(id, v);
        if (!cancelled) setVersion((n) => n + 1);
      })
      .catch(() => undefined); // names are a nicety: the game works without them
    return () => {
      cancelled = true;
    };
  }, [lobbyId, key, enabled]);

  return useMemo(() => {
    const out: Record<string, VenueInfo> = {};
    if (!enabled) return out;
    for (const id of key.split(',')) {
      const v = cache.get(id);
      if (v) out[id] = v;
    }
    return out;
    // version: re-read the cache after a fetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, version]);
}
