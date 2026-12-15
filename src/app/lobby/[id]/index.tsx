import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { LobbyGate } from '@/components/LobbyGate';
import { GoogleMapsAttribution } from '@/components/map/GoogleMapsAttribution';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Avatar, Banner, Button, Card, IconButton, Pill, Row, SectionLabel, T, useAnimValue } from '@/components/ui';
import { backend, isDevBackend } from '@/lib/backend';
import { confirm } from '@/lib/confirm';
import { DIFFICULTY_INFO, FREE_MAX_PLAYERS, maxPlayers, PREMIUM_MAX_PLAYERS, VENUE_MIX_INFO, WALK_RADIUS_INFO } from '@/lib/game/rules';
import { useSession } from '@/lib/hooks/session';
import { useLobby } from '@/lib/hooks/useLobby';
import { lastLobby } from '@/lib/lastLobby';
import { isGoogleStart } from '@/lib/places';
import { colors, fonts, space } from '@/lib/theme';
import type { LobbyState } from '@/lib/types';

export default function LobbyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, error, events, dismissEvent, reload } = useLobby(id);
  const toast = useToast();
  const { profile } = useSession();

  useEffect(() => {
    if (id) lastLobby.set(id);
  }, [id]);

  // Live join/leave notifications.
  useEffect(() => {
    for (const e of events) {
      if (e.player.userId !== profile?.id) {
        toast(`${e.player.displayName} ${e.kind === 'joined' ? 'joined' : 'left'}`, {
          icon: e.kind === 'joined' ? 'person-add' : 'person-remove',
          tone: e.kind === 'joined' ? 'success' : 'default',
        });
      }
      dismissEvent(e.id);
    }
  }, [events, dismissEvent, toast, profile?.id]);

  return (
    <LobbyGate state={state} error={error} phase="lobby">
      {(s) => <LobbyRoom state={s} onChanged={reload} />}
    </LobbyGate>
  );
}

function LobbyRoom({ state, onChanged }: { state: LobbyState; onChanged: () => void }) {
  const { profile } = useSession();
  const toast = useToast();
  const { lobby, players, holes } = state;
  const isHost = profile?.id === lobby.hostId;
  const [busy, setBusy] = useState<string | null>(null);
  const s = lobby.settings;
  const max = maxPlayers(lobby.premium);
  // Can be over the cap when the host's Premium lapsed: those players stay, nobody new gets in.
  const full = players.length >= max;

  const invite = `Join my Drink & Drive? pub golf game! Code: ${lobby.code}\n\nOpen the app → Join with code.`;

  const copy = async () => {
    await Clipboard.setStringAsync(lobby.code);
    toast('Code copied', { tone: 'success', icon: 'copy' });
  };

  const share = async () => {
    try {
      if (Platform.OS === 'web' && !(typeof navigator !== 'undefined' && 'share' in navigator)) {
        await Clipboard.setStringAsync(invite);
        toast('Invite copied to clipboard', { tone: 'success', icon: 'copy' });
        return;
      }
      await Share.share({ message: invite });
    } catch {
      // user dismissed the share sheet
    }
  };

  const kick = async (userId: string, name: string) => {
    if (!(await confirm(`Remove ${name}?`, 'They will be taken out of the lobby and can’t rejoin it with the code.', 'Remove', true))) return;
    setBusy(userId);
    try {
      await backend.kickPlayer(lobby.id, userId);
      toast(`${name} removed`);
      onChanged();
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const leave = async () => {
    const msg = isHost
      ? players.length > 1
        ? 'The longest-standing player becomes host.'
        : 'You are the only player — the lobby will close.'
      : 'You can rejoin with the code while the game hasn\'t started.';
    if (!(await confirm('Leave lobby?', msg, 'Leave', true))) return;
    try {
      await backend.leaveLobby(lobby.id);
      await lastLobby.clear();
      router.replace('/');
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    }
  };

  const addTestPlayer = async () => {
    if (!isDevBackend(backend)) return;
    try {
      await backend.addTestPlayer(lobby.id);
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    }
  };

  const footer = isHost ? (
    lobby.status === 'routing' ? (
      <Button label="Review route & tee off" icon="flag" onPress={() => router.push(`/lobby/${lobby.id}/route`)} testID="review-route" />
    ) : (
      <Row gap={space.sm}>
        <Button label="Settings" icon="options" variant="secondary" onPress={() => router.push(`/lobby/${lobby.id}/settings`)} style={{ flex: 1 }} testID="open-settings" />
        <Button label="Plan route" icon="map" onPress={() => router.push(`/lobby/${lobby.id}/route`)} style={{ flex: 1.4 }} testID="plan-route" />
      </Row>
    )
  ) : (
    <WaitingForHost routeReady={lobby.status === 'routing'} />
  );

  return (
    <Screen
      eyebrow={isHost ? 'You are the host' : 'Lobby'}
      title={s.options.gameName ?? 'Game lobby'}
      onBack={() => router.replace('/')}
      right={<IconButton icon="exit-outline" label="Leave lobby" onPress={leave} />}
      footer={footer}
    >
      <Card style={styles.codeCard} glow>
        <T variant="label" color={colors.lime}>
          Lobby code
        </T>
        <Pressable onPress={copy} accessibilityLabel={`Lobby code ${lobby.code.split('').join(' ')}. Tap to copy.`}>
          <T style={styles.code} testID="lobby-code">
            {lobby.code}
          </T>
        </Pressable>
        <Row gap={space.sm}>
          <Button label="Copy" icon="copy-outline" variant="secondary" size="sm" onPress={copy} />
          <Button label="Share invite" icon="share-outline" variant="secondary" size="sm" onPress={share} />
        </Row>
      </Card>

      {lobby.premium && (
        <Banner
          tone="lime"
          icon="sparkles"
          title="Premium lobby"
          body="The host has Premium — everyone here gets Premium features for this game."
          style={{ marginTop: space.lg }}
        />
      )}

      <SectionLabel
        right={
          <T variant="small" color={full ? colors.amber : undefined} testID="player-count">
            {players.length} / {max}
          </T>
        }
      >
        Players
      </SectionLabel>
      <Card padded={false}>
        {players.map((p, i) => (
          <View key={p.userId} style={[styles.player, i > 0 && styles.playerBorder]}>
            <Avatar name={p.displayName} color={p.avatarColor} uri={p.avatarUrl} size={38} />
            <View style={{ flex: 1 }}>
              <Row gap={6}>
                <T variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {p.displayName}
                </T>
                {p.userId === profile?.id && <T variant="small">(you)</T>}
              </Row>
            </View>
            {p.isHost ? (
              <Pill label="HOST" tone="lime" icon="flag" />
            ) : isHost ? (
              <IconButton icon="close" label={`Remove ${p.displayName}`} tone="danger" size={34} onPress={() => kick(p.userId, p.displayName)} />
            ) : null}
            {busy === p.userId && <T variant="small">…</T>}
          </View>
        ))}
        {players.length < 2 && (
          <View style={[styles.player, styles.playerBorder]}>
            <View style={styles.placeholder}>
              <Ionicons name="person-add-outline" size={16} color={colors.textFaint} />
            </View>
            <T variant="small" color={colors.textFaint} style={{ flex: 1 }}>
              Share the code — friends appear here the moment they join.
            </T>
          </View>
        )}
      </Card>
      {full && (
        <View style={{ marginTop: space.sm, gap: space.sm }}>
          <Banner
            tone="amber"
            icon="people"
            title="The lobby is full"
            body={
              lobby.premium
                ? `Premium lobbies have room for ${PREMIUM_MAX_PLAYERS} players.`
                : isHost
                  ? `Free lobbies have room for ${FREE_MAX_PLAYERS} players. Get Premium to invite up to ${PREMIUM_MAX_PLAYERS}.`
                  : `Free lobbies have room for ${FREE_MAX_PLAYERS} players. The host can get Premium for up to ${PREMIUM_MAX_PLAYERS}.`
            }
          />
          {isHost && !lobby.premium && (
            <Button label="Get Premium" icon="sparkles" variant="secondary" size="sm" onPress={() => router.push('/premium')} style={{ alignSelf: 'flex-start' }} />
          )}
        </View>
      )}
      {isHost && isDevBackend(backend) && !full && (
        <Button
          label="Add test player (dev mode)"
          icon="person-add-outline"
          variant="ghost"
          size="sm"
          onPress={addTestPlayer}
          style={{ marginTop: space.sm, alignSelf: 'flex-start' }}
        />
      )}

      <SectionLabel
        right={
          isHost && lobby.status === 'waiting' ? (
            <Pressable onPress={() => router.push(`/lobby/${lobby.id}/settings`)} hitSlop={8}>
              <T variant="small" color={colors.lime}>
                Edit
              </T>
            </Pressable>
          ) : undefined
        }
      >
        Game setup
      </SectionLabel>
      <Card>
        <SetupRow icon="golf" label="Holes" value={`${s.holes} venues`} />
        <SetupRow icon="speedometer" label="Difficulty" value={DIFFICULTY_INFO[s.difficulty].label} />
        <SetupRow icon="walk" label="Walking" value={WALK_RADIUS_INFO[s.walkRadius].label} />
        <SetupRow icon="cafe" label="Venues" value={VENUE_MIX_INFO[s.venueMix].label} />
        <SetupRow icon="navigate" label="Start" value={s.start?.label ?? 'Not set yet'} muted={!s.start} />
        <SetupRow
          icon="map"
          label="Route"
          value={lobby.status === 'routing' ? `Ready · ${holes.length} holes · par ${holes.reduce((a, h) => a + h.par, 0)}` : 'Not generated yet'}
          muted={lobby.status !== 'routing'}
          last
        />
        {(isGoogleStart(s.start) || holes.some((h) => h.venue.source === 'google')) && (
          <GoogleMapsAttribution style={{ marginTop: space.sm }} />
        )}
        {(s.options.challenges || s.options.mulligans || s.options.hazards) && (
          <Row gap={6} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
            {s.options.challenges && <Pill label="Challenges" tone="lime" icon="flash" />}
            {s.options.mulligans && <Pill label="Mulligans" tone="lime" icon="refresh" />}
            {s.options.hazards && <Pill label="Hazards" tone="lime" icon="warning" />}
          </Row>
        )}
      </Card>
    </Screen>
  );
}

function SetupRow({ icon, label, value, muted, last }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; muted?: boolean; last?: boolean }) {
  return (
    <Row style={[{ paddingVertical: 9 }, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]} gap={space.md}>
      <Ionicons name={icon} size={16} color={colors.textMuted} />
      <T variant="small" style={{ width: 82 }}>
        {label}
      </T>
      <T variant="bodyStrong" color={muted ? colors.textFaint : colors.text} style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
        {value}
      </T>
    </Row>
  );
}

function WaitingForHost({ routeReady }: { routeReady: boolean }) {
  const pulse = useAnimValue(0);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Row gap={space.md} style={{ height: 58, justifyContent: 'center' }}>
      <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          style={{
            position: 'absolute',
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: colors.lime,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
          }}
        />
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.lime }} />
      </View>
      <T variant="bodyStrong">{routeReady ? 'Route is set — waiting for the host to tee off' : 'Waiting for the host to set up the course'}</T>
    </Row>
  );
}

const styles = StyleSheet.create({
  codeCard: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl, marginTop: space.md },
  code: { fontFamily: fonts.mono, fontSize: 46, letterSpacing: 8, color: colors.text, lineHeight: 56 },
  player: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  playerBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  placeholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
