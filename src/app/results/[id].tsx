import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { LobbyGate } from '@/components/LobbyGate';
import { BrandMark } from '@/components/Logo';
import { Screen } from '@/components/Screen';
import { Leaderboard, Scorecard } from '@/components/Scoreboard';
import { useToast } from '@/components/Toast';
import { Avatar, Button, Card, Pill, Row, SectionLabel, T, useAnimValue } from '@/components/ui';
import { backend } from '@/lib/backend';
import { computeAwards, type Award } from '@/lib/game/awards';
import { advancedStats, computeStandings, formatDuration, formatToPar, scoreName, type Standing } from '@/lib/game/scoring';
import { formatDistance } from '@/lib/game/route';
import { DIFFICULTY_INFO } from '@/lib/game/rules';
import { useSession } from '@/lib/hooks/session';
import { useLobby } from '@/lib/hooks/useLobby';
import { lastLobby } from '@/lib/lastLobby';
import { colors, fonts, radius, space } from '@/lib/theme';
import type { LobbyState } from '@/lib/types';

export default function ResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, error } = useLobby(id);
  useEffect(() => {
    if (state?.lobby.status === 'finished') lastLobby.clear();
  }, [state?.lobby.status]);
  return (
    <LobbyGate state={state} error={error} phase="results">
      {(s) => <Results state={s} />}
    </LobbyGate>
  );
}

function Results({ state }: { state: LobbyState }) {
  const { profile } = useSession();
  const toast = useToast();
  const { lobby, players, holes, scores } = state;
  const settings = lobby.settings;
  const isHost = profile?.id === lobby.hostId;
  const [busy, setBusy] = useState(false);

  const standings = useMemo(
    () => computeStandings(players, holes, scores, settings, { fillMissing: true }),
    [players, holes, scores, settings],
  );
  const awards = useMemo(() => computeAwards(players, holes, scores, settings), [players, holes, scores, settings]);
  const played = standings.filter((s) => s.thru > 0);
  const winners = played.filter((s) => s.rank === 1);
  const winner = winners[0];
  const duration = lobby.startedAt && lobby.finishedAt ? new Date(lobby.finishedAt).getTime() - new Date(lobby.startedAt).getTime() : 0;
  const totalPar = holes.reduce((a, h) => a + h.par, 0);
  const walked = holes.reduce((a, h) => a + (h.leg?.distanceMeters ?? 0), 0);
  const estimated = holes.some((h) => h.leg?.source === 'estimate');

  const shareText = [
    `⛳ Drink & Drive? — ${settings.options.gameName ?? `${holes.length}-hole course`}`,
    winner ? `🏆 ${winners.map((w) => w.player.displayName).join(' & ')} ${winners.length > 1 ? 'tie' : 'wins'} at ${formatToPar(winner.toPar)}` : '',
    '',
    ...played.map((s) => `${s.tied ? 'T' : ''}${s.rank}. ${s.player.displayName}  ${formatToPar(s.toPar)} (${s.total})`),
    '',
    ...awards.map((a) => `🏅 ${a.title}: ${a.winners.map((w) => w.displayName).join(' & ')}`),
    '',
    `${holes.length} holes · par ${totalPar} · ${formatDuration(duration)} · ${formatDistance(walked)} on foot`,
    'We walked it. 🚶',
  ]
    .filter((l, i, a) => !(l === '' && a[i - 1] === ''))
    .join('\n');

  const share = async () => {
    try {
      if (Platform.OS === 'web' && !(typeof navigator !== 'undefined' && 'share' in navigator)) {
        await Clipboard.setStringAsync(shareText);
        toast('Results copied to clipboard', { tone: 'success', icon: 'copy' });
        return;
      }
      await Share.share({ message: shareText });
    } catch {
      // dismissed
    }
  };

  const rematch = async () => {
    setBusy(true);
    try {
      const id = await backend.rematch(lobby.id);
      await lastLobby.set(id);
      router.replace(`/lobby/${id}`);
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const joinRematch = async () => {
    if (!lobby.nextLobbyId) return;
    await lastLobby.set(lobby.nextLobbyId);
    router.replace(`/lobby/${lobby.nextLobbyId}`);
  };

  return (
    <Screen
      onBack={() => router.replace('/')}
      right={<Pill label="FINAL" tone="solid" icon="flag" />}
      footer={
        <>
          {isHost ? (
            <Button label={lobby.nextLobbyId ? 'Go to rematch lobby' : 'Start another game'} icon="refresh" onPress={lobby.nextLobbyId ? joinRematch : rematch} loading={busy} testID="rematch" />
          ) : lobby.nextLobbyId ? (
            <Button label="Join the rematch" icon="enter" onPress={joinRematch} testID="join-rematch" />
          ) : (
            <Button label="New game" icon="add-circle" variant="secondary" onPress={() => router.replace('/')} />
          )}
          <Button label="Share results" icon="share-outline" variant="secondary" onPress={share} />
        </>
      }
    >
      <WinnerHero standings={winners} settingsName={settings.options.gameName} />

      <Row gap={space.sm} style={{ marginTop: space.lg, flexWrap: 'wrap' }}>
        <Stat icon="time-outline" label="Duration" value={formatDuration(duration)} />
        <Stat icon="golf-outline" label="Course" value={`${holes.length} · par ${totalPar}`} />
        <Stat icon="walk-outline" label={estimated ? 'Walked ≈' : 'Walked'} value={formatDistance(walked)} />
        <Stat icon="speedometer-outline" label="Difficulty" value={DIFFICULTY_INFO[settings.difficulty].label} />
      </Row>

      {played.length >= 2 && <Podium standings={played.slice(0, 3)} />}

      {awards.length > 0 && (
        <>
          <SectionLabel>Trophy cabinet</SectionLabel>
          <View style={styles.awards}>
            {awards.map((a, i) => (
              <AwardCard key={a.id} award={a} index={i} />
            ))}
          </View>
        </>
      )}

      <SectionLabel>Final leaderboard</SectionLabel>
      <Leaderboard standings={standings} meId={profile?.id} totalHoles={holes.length} />

      <SectionLabel>Scorecard</SectionLabel>
      <Scorecard standings={standings} holes={holes} />
      {standings.some((s) => s.holes.some((r) => r.missing)) && (
        <T variant="small" color={colors.textFaint} style={{ marginTop: space.sm }}>
          Unscored holes (shown in red) count as that hole&apos;s maximum.
        </T>
      )}

      <SectionLabel right={lobby.premium ? <Pill label="PREMIUM" tone="lime" icon="sparkles" /> : undefined}>Player stats</SectionLabel>
      {lobby.premium ? (
        <View style={{ gap: space.sm }}>
          {played.map((s) => (
            <PlayerStats key={s.player.userId} standing={s} challenges={settings.options.challenges} hazards={settings.options.hazards} />
          ))}
        </View>
      ) : (
        <Pressable onPress={() => router.push('/premium')} accessibilityRole="button">
          <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
            <Ionicons name="lock-closed" size={22} color={colors.lime} />
            <T variant="heading">Advanced stats are Premium</T>
            <T variant="small" style={{ textAlign: 'center' }}>
              Birdie counts, best streaks, best & worst holes and challenge records — for everyone in the lobby when the host has Premium.
            </T>
          </Card>
        </Pressable>
      )}
    </Screen>
  );
}

function WinnerHero({ standings, settingsName }: { standings: Standing[]; settingsName: string | null }) {
  const anim = useAnimValue(0);
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 900, easing: Easing.out(Easing.back(1.6)), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [anim]);
  const w = standings[0];
  return (
    <View style={styles.hero}>
      <LinearGradient
        colors={['rgba(198,255,61,0.28)', 'rgba(198,255,61,0.04)', 'transparent']}
        style={StyleSheet.absoluteFill}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
      />
      <T variant="label" color={colors.lime}>
        {settingsName ?? 'Course complete'}
      </T>
      {w ? (
        <Animated.View style={{ alignItems: 'center', opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }}>
          <Ionicons name="trophy" size={34} color={colors.gold} style={{ marginTop: space.lg }} />
          <Row gap={-10} style={{ marginTop: space.md }}>
            {standings.map((s) => (
              <View key={s.player.userId} style={styles.winnerRing}>
                <Avatar name={s.player.displayName} color={s.player.avatarColor} uri={s.player.avatarUrl} size={84} />
              </View>
            ))}
          </Row>
          <T variant="label" style={{ marginTop: space.lg }}>
            {standings.length > 1 ? 'Shared victory' : 'Winner'}
          </T>
          <T variant="display" style={{ textAlign: 'center', marginTop: 4 }}>
            {standings.map((s) => s.player.displayName).join(' & ')}
          </T>
          <T style={{ fontFamily: fonts.mono, fontSize: 42, lineHeight: 50, color: colors.lime, marginTop: space.sm }}>{formatToPar(w.toPar)}</T>
          <T variant="small">
            {w.total} {w.total === 1 ? 'sip' : 'sips'} over {w.holes.length} {w.holes.length === 1 ? 'hole' : 'holes'}
          </T>
        </Animated.View>
      ) : (
        <View style={{ alignItems: 'center', marginTop: space.lg, gap: space.sm }}>
          <BrandMark size={56} />
          <T variant="title">No scores were recorded</T>
        </View>
      )}
    </View>
  );
}

function Podium({ standings }: { standings: Standing[] }) {
  const order = [standings[1], standings[0], standings[2]].filter(Boolean) as Standing[];
  const heights: Record<number, number> = { 1: 96, 2: 70, 3: 52 };
  const medal: Record<number, string> = { 1: colors.gold, 2: colors.silver, 3: colors.bronze };
  return (
    <Row gap={space.sm} style={{ alignItems: 'flex-end', marginTop: space.xl }}>
      {order.map((s) => {
        const place = Math.min(3, s.rank);
        return (
          <View key={s.player.userId} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <Avatar name={s.player.displayName} color={s.player.avatarColor} uri={s.player.avatarUrl} size={40} />
            <T variant="small" color={colors.text} numberOfLines={1}>
              {s.player.displayName}
            </T>
            <View style={[styles.step, { height: heights[place], borderColor: medal[place] }]}>
              <T style={{ fontFamily: fonts.display, fontSize: 22, color: medal[place] }}>{s.rank}</T>
              <T style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.text }}>{formatToPar(s.toPar)}</T>
            </View>
          </View>
        );
      })}
    </Row>
  );
}

function AwardCard({ award, index }: { award: Award; index: number }) {
  const anim = useAnimValue(0);
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 500,
      delay: 300 + index * 120,
      easing: Easing.out(Easing.back(1.8)),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [anim, index]);
  const spoon = award.id === 'wooden_spoon';
  return (
    <Animated.View
      style={[
        styles.award,
        spoon && { borderColor: colors.border, backgroundColor: colors.surface },
        { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] },
      ]}
    >
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={[styles.awardIcon, spoon && { backgroundColor: colors.surface3 }]}>
          <Ionicons name={award.icon} size={18} color={spoon ? colors.textMuted : colors.onLime} />
        </View>
        <Row gap={-8}>
          {award.winners.map((w) => (
            <Avatar key={w.userId} name={w.displayName} color={w.avatarColor} uri={w.avatarUrl} size={30} ring />
          ))}
        </Row>
      </Row>
      <View style={{ transform: [{ skewX: '-8deg' }], marginTop: space.md }}>
        <T style={{ fontFamily: fonts.display, fontSize: 16, lineHeight: 19, color: spoon ? colors.textMuted : colors.lime }} numberOfLines={2}>
          {award.title.toUpperCase()}
        </T>
      </View>
      <T variant="bodyStrong" numberOfLines={1} style={{ marginTop: 2 }}>
        {award.winners.map((w) => w.displayName).join(' & ')}
      </T>
      <T variant="small" numberOfLines={2}>
        {award.detail}
      </T>
    </Animated.View>
  );
}

function Stat({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Row gap={6}>
        <Ionicons name={icon} size={13} color={colors.textMuted} />
        <T variant="label">{label}</T>
      </Row>
      <T style={{ fontFamily: fonts.mono, fontSize: 17, color: colors.text, marginTop: 4 }}>{value}</T>
    </View>
  );
}

function PlayerStats({ standing, challenges, hazards }: { standing: Standing; challenges: boolean; hazards: boolean }) {
  const a = advancedStats(standing);
  return (
    <Card>
      <Row gap={space.md}>
        <Avatar name={standing.player.displayName} color={standing.player.avatarColor} uri={standing.player.avatarUrl} size={32} />
        <T variant="heading" style={{ flex: 1 }} numberOfLines={1}>
          {standing.player.displayName}
        </T>
        <T style={{ fontFamily: fonts.mono, fontSize: 18, color: colors.text }}>{formatToPar(standing.toPar)}</T>
      </Row>
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Mini label="Birdie+" value={a.birdiesOrBetter} color={colors.lime} />
        <Mini label="Pars" value={a.pars} />
        <Mini label="Bogeys" value={a.bogeys} color={colors.amber} />
        <Mini label="Worse" value={a.worse} color={colors.danger} />
      </Row>
      <View style={{ marginTop: space.md, gap: 4 }}>
        {a.bestHole && (
          <T variant="small">
            Best hole: <T variant="small" color={colors.text}>#{a.bestHole.holeNumber} · {scoreName(a.bestHole.toPar, a.bestHole.score.strokes)}</T>
            {a.worstHole && a.worstHole !== a.bestHole ? (
              <>
                {'  ·  '}Toughest: <T variant="small" color={colors.text}>#{a.worstHole.holeNumber} ({formatToPar(a.worstHole.toPar)})</T>
              </>
            ) : null}
          </T>
        )}
        <T variant="small">
          Avg vs par: <T variant="small" color={colors.text}>{a.avgVsPar >= 0 ? '+' : ''}{a.avgVsPar.toFixed(2)}</T>
          {'  ·  '}Par-or-better streak: <T variant="small" color={colors.text}>{a.bestStreak}</T>
        </T>
        {(challenges || hazards) && (
          <T variant="small">
            {challenges ? <>Challenges: <T variant="small" color={colors.text}>{a.challengesDone}/{a.challengesTotal}</T></> : null}
            {challenges && hazards ? '  ·  ' : ''}
            {hazards ? <>Hazards: <T variant="small" color={colors.text}>{a.hazards}</T></> : null}
            {standing.mulliganUsed ? '  ·  Mulligan used' : ''}
          </T>
        )}
      </View>
    </Card>
  );
}

function Mini({ label, value, color = colors.text }: { label: string; value: number; color?: string }) {
  return (
    <View style={styles.mini}>
      <T style={{ fontFamily: fonts.mono, fontSize: 20, color }}>{value}</T>
      <T variant="label" style={{ fontSize: 9 }}>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  awards: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  award: {
    flexGrow: 1,
    flexBasis: '46%',
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(198,255,61,0.35)',
    backgroundColor: '#10140A',
  },
  awardIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  hero: {
    alignItems: 'center',
    paddingVertical: space.xl,
    paddingHorizontal: space.lg,
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(198,255,61,0.3)',
    backgroundColor: colors.surface,
  },
  winnerRing: {
    padding: 4,
    borderRadius: 50,
    borderWidth: 2,
    borderColor: colors.lime,
    backgroundColor: colors.bg,
    shadowColor: colors.lime,
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
  },
  stat: {
    flexGrow: 1,
    flexBasis: '45%',
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  step: {
    width: '100%',
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  mini: { flex: 1, alignItems: 'center', paddingVertical: space.sm, borderRadius: radius.sm, backgroundColor: colors.surface2 },
});
