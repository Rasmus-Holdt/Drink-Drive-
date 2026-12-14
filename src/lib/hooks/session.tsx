import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { backend } from '../backend';
import type { Profile } from '../types';

interface SessionValue {
  ready: boolean;
  profile: Profile | null;
  refresh: () => Promise<Profile | null>;
  setProfile: (p: Profile | null) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);

  const refresh = useCallback(async () => {
    try {
      const p = await backend.getProfile();
      setProfile(p);
      return p;
    } catch {
      return null;
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    backend
      .getProfile()
      .then(setProfile, () => setProfile(null))
      .finally(() => setReady(true));
    return backend.onAuthChange(() => {
      refresh();
    });
  }, [refresh]);

  return (
    <SessionContext.Provider value={{ ready, profile, refresh, setProfile }}>{children}</SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
