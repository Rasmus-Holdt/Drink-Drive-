import { useCallback, useEffect, useMemo, useState } from 'react';

import { backend, BackendError } from '../backend';
import type { LobbyState, Player } from '../types';

export interface PresenceEvent {
  id: number;
  kind: 'joined' | 'left';
  player: Player;
}

interface Sinks {
  setState: (s: LobbyState) => void;
  setError: (e: BackendError | null) => void;
  pushEvents: (e: PresenceEvent[]) => void;
}

/**
 * Coalescing loader: at most one request in flight; events arriving meanwhile trigger exactly one
 * follow-up fetch, so a burst of realtime changes never produces stale or out-of-order state.
 */
function createLoader(lobbyId: string | undefined, sinks: Sinks) {
  let inflight: Promise<void> | null = null;
  let queued = false;
  let prevPlayers: Player[] | null = null;
  let eventId = 0;

  const load = async (): Promise<void> => {
    if (!lobbyId) return;
    if (inflight) {
      queued = true;
      return inflight;
    }
    inflight = (async () => {
      try {
        const next = await backend.getLobbyState(lobbyId);
        if (prevPlayers) {
          const before = prevPlayers;
          const joined = next.players.filter((p) => !before.some((b) => b.userId === p.userId));
          const left = before.filter((b) => !next.players.some((p) => p.userId === b.userId));
          if (joined.length || left.length) {
            sinks.pushEvents([
              ...joined.map((player) => ({ id: ++eventId, kind: 'joined' as const, player })),
              ...left.map((player) => ({ id: ++eventId, kind: 'left' as const, player })),
            ]);
          }
        }
        prevPlayers = next.players;
        sinks.setState(next);
        sinks.setError(null);
      } catch (e) {
        sinks.setError(e instanceof BackendError ? e : new BackendError('UNKNOWN'));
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
  return load;
}

/**
 * Live lobby state. Subscribes to realtime changes and refetches a consistent snapshot on each
 * event; a slow heartbeat covers anything a flaky mobile connection might miss.
 */
export function useLobby(lobbyId: string | undefined) {
  const [state, setState] = useState<LobbyState | null>(null);
  const [error, setError] = useState<BackendError | null>(null);
  const [events, setEvents] = useState<PresenceEvent[]>([]);

  const load = useMemo(
    () =>
      createLoader(lobbyId, {
        setState,
        setError,
        pushEvents: (e) => setEvents((evts) => [...evts.slice(-4), ...e]),
      }),
    [lobbyId],
  );

  useEffect(() => {
    if (!lobbyId) return;
    void load();
    const unsubscribe = backend.subscribeLobby(lobbyId, () => void load());
    const heartbeat = setInterval(() => void load(), 15000);
    return () => {
      unsubscribe();
      clearInterval(heartbeat);
    };
  }, [lobbyId, load]);

  const dismissEvent = useCallback((id: number) => setEvents((e) => e.filter((x) => x.id !== id)), []);

  return { state, error, reload: load, events, dismissEvent };
}
