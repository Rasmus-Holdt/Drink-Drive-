import { useIsFocused } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { lastLobby } from '@/lib/lastLobby';
import { goHome, goToPhase } from '@/lib/nav';
import type { BackendError } from '@/lib/backend';
import { colors, space } from '@/lib/theme';
import type { LobbyState, LobbyStatus } from '@/lib/types';
import { Screen } from './Screen';
import { Button, Loading, T } from './ui';

export type Phase = 'lobby' | 'game' | 'results';

const phaseFor = (status: LobbyStatus): Phase =>
  status === 'playing' ? 'game' : status === 'finished' ? 'results' : 'lobby';

const pathFor = (phase: Phase, id: string) =>
  phase === 'game' ? `/game/${id}` : phase === 'results' ? `/results/${id}` : `/lobby/${id}`;

/**
 * Handles loading/errors for any lobby-bound screen and moves everyone to the right screen when
 * the host changes the game phase (tee off → game, last hole → results).
 */
export function LobbyGate({
  state,
  error,
  phase,
  allow,
  children,
}: {
  state: LobbyState | null;
  error: BackendError | null;
  phase: Phase;
  /** Extra phases this screen may stay on (e.g. results viewable from history). */
  allow?: Phase[];
  children: (state: LobbyState) => ReactNode;
}) {
  const focused = useIsFocused();
  const actual = state ? phaseFor(state.lobby.status) : null;
  const mismatch = actual && actual !== phase && !allow?.includes(actual);
  const lobbyId = state?.lobby.id;

  // Only the screen on top moves people on. A lobby screen left underneath the game must not, or
  // every refetch would swap the game screen out (tab, scroll and Home/rematch all reset).
  const moved = useRef(false);
  useEffect(() => {
    if (!focused || !mismatch || !actual || !lobbyId || moved.current) return;
    moved.current = true;
    goToPhase(pathFor(actual, lobbyId) as never);
  }, [focused, mismatch, actual, lobbyId]);

  useEffect(() => {
    if (error?.code === 'NOT_MEMBER' || error?.code === 'LOBBY_NOT_FOUND') lastLobby.clear();
  }, [error]);

  if (error && (error.code === 'NOT_MEMBER' || error.code === 'LOBBY_NOT_FOUND') ) {
    return (
      <Screen back={false} title={error.code === 'NOT_MEMBER' ? "You're out of this lobby" : 'Lobby closed'}>
        <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
          {error.code === 'NOT_MEMBER'
            ? 'The host removed you, or you left from another device.'
            : 'This lobby no longer exists — the host may have closed it.'}
        </T>
        <View style={{ marginTop: space.xl }}>
          <Button label="Back home" icon="home" onPress={goHome} />
        </View>
      </Screen>
    );
  }
  if (!state || mismatch) {
    return (
      <Screen back={!state}>
        <View style={{ height: 320 }}>
          <Loading label={error ? error.message : 'Loading lobby…'} />
        </View>
      </Screen>
    );
  }
  return <>{children(state)}</>;
}
