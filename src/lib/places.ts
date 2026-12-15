import type { PlaceSuggestion } from './types';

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
