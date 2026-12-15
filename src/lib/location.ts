import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { LatLng } from './types';

let cached: { at: number; position: Promise<LatLng | null> } | null = null;
const MAX_AGE_MS = 5 * 60 * 1000;

/**
 * The device's position, but only if location access was already granted. Never shows a permission
 * prompt: used to centre an empty map and to bias place suggestions, where asking would be intrusive.
 */
export function knownPosition(): Promise<LatLng | null> {
  if (cached && Date.now() - cached.at < MAX_AGE_MS) return cached.position;
  const position = (async () => {
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted) return null;
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: MAX_AGE_MS })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
      return { lat: pos.coords.latitude, lng: pos.coords.longitude };
    } catch {
      return null;
    }
  })();
  cached = { at: Date.now(), position };
  return position;
}

/** Remembers a position the app just read with permission (e.g. "Use my location"). */
export function rememberPosition(position: LatLng) {
  cached = { at: Date.now(), position: Promise.resolve(position) };
}

export function useKnownPosition(enabled = true): LatLng | null {
  const [position, setPosition] = useState<LatLng | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    knownPosition().then((p) => alive && setPosition(p));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return position;
}
