import { config } from './config';
import type { PlaceSuggestion, StartArea } from './types';

/** Label of a start picked with "Use my location": the device's own position, not Google data. */
export const MY_LOCATION_LABEL = 'My location';

/** A start found by search or suggestion shows a Google place name, so it needs "Google Maps" credit. */
export function isGoogleStart(start: StartArea | null): boolean {
  return Boolean(start) && !config.devMode && start?.label !== MY_LOCATION_LABEL;
}

/** "Ribe Domkirke · Torvet 15, Ribe" — the same shape as a text-search result's label. */
export function suggestionLabel(s: PlaceSuggestion): string {
  return [s.mainText, s.secondaryText].filter(Boolean).join(' · ');
}

/** A fresh Places session token (UUID v4). Doesn't need to be secret, only unique. */
export function newSessionToken(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
