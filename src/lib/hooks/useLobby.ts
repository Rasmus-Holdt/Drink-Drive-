import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { backend, BackendError, onStaleState } from '../backend';
import type { LobbyState, Player } from '../types';

export interface PresenceEvent {
  id: number;
  kind: 'joined' | 'left';
  player: Player;
}

interface Snapshot {
  state: LobbyState | null;
  error: BackendError | null;
}

interface Subscriber {
  onSnapshot: () => void;
  onEvents: (e: PresenceEvent[]) => void;
}

interface Entry {
  snapshot: Snapshot;
  subscribers: Set<Subscriber>;
  load: () => Promise<void>;
  stop: (() => void) | null;
}

const HEARTBEAT_MS = 15000;
const entries = new Map<string, Entry>();
const EMPTY: Snapshot = { state: null, error: null };
let eventId = 0;

/** Errors after which the cached lobby must not be shown again. */
const gone = (e: BackendError) => e.code === 'NOT_MEMBER' || e.code === 'LOBBY_NOT_FOUND';

/**
 * Coalescing loader: at most one request in flight; events arriving meanwhile trigger exactly one
 * follow-up fetch, so a burst of realtime changes never produces stale or out-of-order state.
 */
function createEntry(lobbyId: string): Entry {
  let inflight: Promise<void> | null = null;
  let queued = false;

  const publish = (snapshot: Snapshot) => {
    entry.snapshot = snapshot;
    entry.subscribers.forEach((s) => s.onSnapshot());
  };

  const load = async (): Promise<void> => {
    if (inflight) {
      queued = true;
      return inflight;
    }
    inflight = (async () => {
      try {
        const next = await backend.getLobbyState(lobbyId);
        const before = entry.snapshot.state?.players;
        if (before) {
          const joined = next.players.filter((p) => !before.some((b) => b.userId === p.userId));
          const left = before.filter((b) => !next.players.some((p) => p.userId === b.userId));
          if (joined.length || left.length) {
            const events = [
              ...joined.map((player) => ({ id: ++eventId, kind: 'joined' as const, player })),
              ...left.map((player) => ({ id: ++eventId, kind: 'left' as const, player })),
            ];
            entry.subscribers.forEach((s) => s.onEvents(events));
          }
        }
        publish({ state: next, error: null });
      } catch (e) {
        const error = e instanceof BackendError ? e : new BackendError('UNKNOWN');
        // Keep showing the last known state through network blips, but never after losing access.
        publish({ state: gone(error) ? null : entry.snapshot.state, error });
      } finally {
        inflight = null;
        if (queued) {
          queued = false;
          void load();
        }
      }
    })();
    return inflight;
  };

  const entry: Entry = { snapshot: EMPTY, subscribers: new Set(), load, stop: null };
  return entry;
}

function acquire(lobbyId: string, sub: Subscriber): Entry {
  let entry = entries.get(lobbyId);
  if (!entry) {
    entry = createEntry(lobbyId);
    entries.set(lobbyId, entry);
  }
  entry.subscribers.add(sub);
  if (!entry.stop) {
    // First screen watching this lobby: one realtime subscription and one heartbeat for all of them.
    const e = entry;
    const unsubscribe = backend.subscribeLobby(lobbyId, () => void e.load());
    const heartbeat = setInterval(() => void e.load(), HEARTBEAT_MS);
    e.stop = () => {
      unsubscribe();
      clearInterval(heartbeat);
    };
  }
  // Refresh in the background; the screen already shows whatever we knew.
  void entry.load();
  return entry;
}

function release(lobbyId: string, sub: Subscriber) {
  const entry = entries.get(lobbyId);
  if (!entry) return;
  entry.subscribers.delete(sub);
  if (entry.subscribers.size) return;
  entry.stop?.();
  entry.stop = null;
  // Keep the last state so coming back is instant, unless access is gone.
  if (!entry.snapshot.state) entries.delete(lobbyId);
}

/**
 * Fetches every lobby on screen now: when the app comes back to the foreground (a locked phone may
 * have missed realtime events for a while) and after a Premium purchase, which unlocks settings.
 */
export function reloadOpenLobbies() {
  entries.forEach((entry) => {
    if (entry.subscribers.size) void entry.load();
  });
}

AppState.addEventListener('change', (state) => {
  if (state === 'active') reloadOpenLobbies();
});
onStaleState(reloadOpenLobbies);

/** Forgets cached lobbies: on sign-out and account deletion (or one lobby after losing access). */
export function clearLobbyCache(lobbyId?: string) {
  for (const [id, entry] of entries) {
    if (lobbyId && id !== lobbyId) continue;
    entry.snapshot = EMPTY;
    entry.subscribers.forEach((s) => s.onSnapshot());
    if (!entry.subscribers.size) entries.delete(id);
  }
}

/**
 * Live lobby state, shared by every screen showing the same lobby. Screens get the last known state
 * immediately and update in the background; one realtime subscription and one slow heartbeat (for
 * anything a flaky mobile connection might miss) serve them all.
 */
export function useLobby(lobbyId: string | undefined) {
  const [events, setEvents] = useState<PresenceEvent[]>([]);

  const subscribe = useCallback(
    (notify: () => void) => {
      if (!lobbyId) return () => {};
      const sub: Subscriber = {
        onSnapshot: notify,
        onEvents: (e) => setEvents((evts) => [...evts.slice(-4), ...e]),
      };
      acquire(lobbyId, sub);
      return () => release(lobbyId, sub);
    },
    [lobbyId],
  );
  const getSnapshot = () => (lobbyId && entries.get(lobbyId)?.snapshot) || EMPTY;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const reload = useCallback(() => (lobbyId ? entries.get(lobbyId)?.load() ?? Promise.resolve() : Promise.resolve()), [lobbyId]);
  // Coming back to a screen (e.g. from Premium or settings) refetches straight away. The first focus
  // is the mount, which already fetches.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) void reload();
      focusedBefore.current = true;
    }, [reload]),
  );
  const dismissEvent = useCallback((id: number) => setEvents((e) => e.filter((x) => x.id !== id)), []);

  return { state: snapshot.state, error: snapshot.error, reload, events, dismissEvent };
}
