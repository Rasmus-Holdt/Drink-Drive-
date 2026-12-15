import { useCallback, useEffect, useRef, useState } from 'react';

import { backend } from '../backend';
import { newSessionToken } from '../places';
import type { LatLng, PlaceSuggestion, StartArea } from '../types';

const DEBOUNCE_MS = 300;
export const MIN_SUGGEST_CHARS = 3;
/** Google ends an unfinished session after a few minutes; start a new one rather than reuse a stale token. */
const SESSION_MAX_AGE_MS = 3 * 60 * 1000;

interface Result {
  query: string;
  suggestions: PlaceSuggestion[];
  error: string | null;
}

/**
 * Place suggestions for a search field: asks 300 ms after the last keystroke, only from 3 characters,
 * and ignores answers that arrive after a newer request was made. All requests up to the picked place
 * share one session token, so Google bills them as one search.
 */
export function usePlaceSuggestions(query: string, near: LatLng | null, enabled: boolean) {
  const [result, setResult] = useState<Result | null>(null);
  const session = useRef<{ token: string; startedAt: number } | null>(null);
  const latest = useRef(0);

  const trimmed = query.trim();
  const active = enabled && trimmed.length >= MIN_SUGGEST_CHARS;
  const nearLat = near?.lat;
  const nearLng = near?.lng;

  useEffect(() => {
    const request = ++latest.current; // every keystroke makes earlier answers stale
    if (!active) return;
    const timer = setTimeout(async () => {
      if (!session.current || Date.now() - session.current.startedAt > SESSION_MAX_AGE_MS) {
        session.current = { token: newSessionToken(), startedAt: Date.now() };
      }
      const bias = nearLat !== undefined && nearLng !== undefined ? { lat: nearLat, lng: nearLng } : undefined;
      try {
        const suggestions = await backend.suggestStartAreas(trimmed, session.current.token, bias);
        if (request === latest.current) setResult({ query: trimmed, suggestions, error: null });
      } catch (e) {
        if (request === latest.current) {
          setResult({ query: trimmed, suggestions: [], error: e instanceof Error ? e.message : 'Suggestions are unavailable.' });
        }
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed, active, nearLat, nearLng]);

  /** Looks up the picked suggestion's coordinates. This ends the session. */
  const pick = useCallback((suggestion: PlaceSuggestion): Promise<StartArea> => {
    const token = session.current?.token ?? newSessionToken();
    session.current = null;
    latest.current++; // drop suggestions still on their way
    return backend.locateSuggestion(suggestion, token);
  }, []);

  /** Forget the current session, e.g. when the user falls back to the Search button. */
  const reset = useCallback(() => {
    session.current = null;
    latest.current++;
    setResult(null);
  }, []);

  return {
    /** The last answer, kept while the next one loads so the list doesn't flicker. */
    suggestions: active && result ? result.suggestions : [],
    loading: active && result?.query !== trimmed,
    error: active && result?.query === trimmed ? result.error : null,
    /** True once an answer for exactly this text came back empty. */
    empty: active && result?.query === trimmed && !result.error && result.suggestions.length === 0,
    pick,
    reset,
  };
}
