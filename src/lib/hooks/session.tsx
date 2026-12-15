import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { backend } from '../backend';
import type { Profile } from '../types';
import { clearLobbyCache } from './useLobby';

interface SessionValue {
  ready: boolean;
  /**
   * The profile couldn't be loaded at start-up (no connection). Not the same as signed out: showing
   * the welcome screen here would start a second guest and strand the first one's games.
   */
  offline: boolean;
  profile: Profile | null;
  refresh: () => Promise<Profile | null>;
  setProfile: (p: Profile | null) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [profile, setProfile] = useState<Profile | null>(null);

  const refresh = useCallback(
    () =>
      backend.getProfile().then(
        (p) => {
          setProfile(p);
          setStatus('ready');
          return p;
        },
        () => {
          // Once the app is running, a failed refresh keeps the profile we have.
          setStatus((s) => (s === 'ready' ? 'ready' : 'offline'));
          return null;
        },
      ),
    [],
  );

  useEffect(() => {
    refresh();
    return backend.onAuthChange(() => {
      refresh();
    });
  }, [refresh]);

  // Signing out, deleting the account or switching accounts must not leave lobbies on screen.
  const userId = profile?.id ?? null;
  const lastUser = useRef(userId);
  useEffect(() => {
    if (lastUser.current && lastUser.current !== userId) clearLobbyCache();
    lastUser.current = userId;
  }, [userId]);

  return (
    <SessionContext.Provider value={{ ready: status !== 'loading', offline: status === 'offline', profile, refresh, setProfile }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
