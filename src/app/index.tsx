import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark, Logo } from '@/components/Logo';
import { DevModeTag } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Avatar, Button, Card, GlowBackdrop, Pill, Row, T, useAnimValue } from '@/components/ui';
import { backend } from '@/lib/backend';
import { config } from '@/lib/config';
import { useSession } from '@/lib/hooks/session';
import { lastLobby } from '@/lib/lastLobby';
import { colors, fonts, radius, space } from '@/lib/theme';
import type { LobbyState } from '@/lib/types';

const STEPS = [
  { n: '01', title: 'Round up the crew', body: 'Drop a 6-letter code in the group chat. Everyone joins from their own phone.' },
  { n: '02', title: 'Walk the course', body: 'Real bars near you, stitched into one walking route. Every venue is a hole.' },
  { n: '03', title: 'Talk trash. Take the crown.', body: 'Par = sips per drink. Live leaderboard, trophies at the end. Any drink counts.' },
];

export default function Home() {
  const insets = useSafeAreaInsets();
  const { profile } = useSession();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [active, setActive] = useState<LobbyState | null>(null);

  // Offer to jump back into an unfinished game.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const id = await lastLobby.get();
        if (!id || !profile) return setActive(null);
        try {
          const s = await backend.getLobbyState(id);
          if (!cancelled) setActive(s.lobby.status === 'finished' ? null : s);
        } catch {
          if (!cancelled) setActive(null);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [profile]),
  );

  const create = async () => {
    if (!profile) return router.push({ pathname: '/welcome', params: { next: 'create' } });
    setCreating(true);
    try {
      const id = await backend.createLobby();
      await lastLobby.set(id);
      router.push(`/lobby/${id}`);
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setCreating(false);
    }
  };

  const join = () => {
    if (!profile) return router.push({ pathname: '/welcome', params: { next: 'join' } });
    router.push('/join');
  };

  const resumePath = active
    ? active.lobby.status === 'playing'
      ? `/game/${active.lobby.id}`
      : `/lobby/${active.lobby.id}`
    : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <GlowBackdrop intensity={1.4} />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.xxl, paddingHorizontal: space.xl }}
        showsVerticalScrollIndicator={false}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={space.sm}>{config.devMode ? <DevModeTag /> : <View />}</Row>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Profile"
            onPress={() => router.push(profile ? '/profile' : { pathname: '/welcome', params: { next: 'profile' } })}
            style={styles.profileBtn}
          >
            {profile ? (
              <Avatar name={profile.displayName} color={profile.avatarColor} uri={profile.avatarUrl} size={36} />
            ) : (
              <Ionicons name="person" size={18} color={colors.text} />
            )}
          </Pressable>
        </Row>

        <Hero />

        {active && resumePath && (
          <Pressable onPress={() => router.push(resumePath as never)} accessibilityRole="button">
            <Card glow style={{ marginBottom: space.lg }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ gap: 2, flex: 1 }}>
                  <T variant="label" color={colors.lime}>
                    {active.lobby.status === 'playing' ? `Live · Hole ${active.lobby.currentHole}` : 'Lobby open'}
                  </T>
                  <T variant="heading">
                    {active.lobby.settings.options.gameName ?? `Lobby ${active.lobby.code}`}
                  </T>
                  <T variant="small">{active.players.length} {active.players.length === 1 ? 'player' : 'players'} · tap to jump back in</T>
                </View>
                <Ionicons name="arrow-forward-circle" size={34} color={colors.lime} />
              </Row>
            </Card>
          </Pressable>
        )}

        <View style={{ gap: space.md }}>
          <Button label="Create lobby" icon="add-circle" onPress={create} loading={creating} testID="create-lobby" />
          <Button label="Join with code" icon="enter-outline" variant="secondary" onPress={join} testID="join-lobby" />
        </View>

        <View style={{ marginTop: space.xxl, gap: space.md }}>
          {STEPS.map((s) => (
            <Row key={s.n} gap={space.lg} style={{ alignItems: 'flex-start' }}>
              <T style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.lime, marginTop: 2 }}>{s.n}</T>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="heading">{s.title}</T>
                <T variant="small">{s.body}</T>
              </View>
            </Row>
          ))}
        </View>

        <Pressable onPress={() => router.push('/premium')} accessibilityRole="button" accessibilityLabel="Premium">
          <View style={styles.premium}>
            <View style={{ flex: 1, gap: 6 }}>
              <Row gap={6}>
                <Ionicons name="sparkles" size={14} color={colors.lime} />
                <T variant="label" color={colors.lime}>
                  {profile?.isPremium ? 'Premium active' : 'Premium'}
                </T>
              </Row>
              <T variant="title">
                {profile?.isPremium ? 'Your whole lobby is upgraded.' : 'One host. Whole lobby upgraded.'}
              </T>
              <T variant="small">16-player lobbies, challenge cards, mulligans, hazards, 18-hole courses and deep stats.</T>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.textMuted} />
          </View>
        </Pressable>

        <View style={styles.safety}>
          <Ionicons name="walk" size={20} color={colors.lime} />
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="bodyStrong">Drink & drive? Never. Walk it.</T>
            <T variant="small">
              Every route is a walking route. Alcohol is never required — water, soda and mocktails score exactly the
              same. Get home by foot, public transport or taxi.
            </T>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function Hero() {
  const float = useAnimValue(0);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(float, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  return (
    <View style={{ marginTop: space.lg, marginBottom: space.xxl, alignItems: 'center' }}>
      <View style={styles.heroHalo} pointerEvents="none" />
      <Animated.View
        style={{
          transform: [
            { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) },
            { rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] }) },
          ],
        }}
      >
        <BrandMark size={200} />
      </Animated.View>
      <Pill label="PUB GOLF · MULTIPLAYER" tone="lime" style={{ marginTop: space.md }} />
      <View style={{ marginTop: space.md }}>
        <Logo align="center" />
      </View>
      <T variant="body" color={colors.textMuted} style={{ marginTop: space.lg, maxWidth: 330, textAlign: 'center' }}>
        Tee off at the bar. Walk to the next one. Lowest score takes the crown, and the answer is always{' '}
        <T variant="bodyStrong" color={colors.lime}>
          walk
        </T>
        .
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  profileBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroHalo: {
    position: 'absolute',
    top: 10,
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: 'rgba(198,255,61,0.05)',
    shadowColor: colors.lime,
    shadowOpacity: 0.55,
    shadowRadius: 60,
    shadowOffset: { width: 0, height: 0 },
  },
  premium: {
    marginTop: space.xxl,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(198,255,61,0.3)',
    backgroundColor: '#10140A',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  safety: {
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    gap: space.md,
  },
});
