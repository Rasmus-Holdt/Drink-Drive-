import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Celebration, celebrationFor, type CelebrationEvent } from '@/components/Celebration';
import { LobbyGate } from '@/components/LobbyGate';
import { GameMap } from '@/components/map/GameMap';
import { GoogleMapsAttribution } from '@/components/map/GoogleMapsAttribution';
import { DevModeTag } from '@/components/Screen';
import { Leaderboard, Scorecard } from '@/components/Scoreboard';
import { ScorePad } from '@/components/ScorePad';
import { useToast } from '@/components/Toast';
import { Avatar, Button, GlowBackdrop, haptic, IconButton, Pill, Row, SectionLabel, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { config } from '@/lib/config';
import { confirm } from '@/lib/confirm';
import { challengeStakes } from '@/lib/game/challenges';
import { formatDistance, formatWalk } from '@/lib/game/route';
import { computeStandings, formatToPar, holeIsComplete, netScore, scoreName } from '@/lib/game/scoring';
import { useSession } from '@/lib/hooks/session';
import { useLobby } from '@/lib/hooks/useLobby';
import { lastLobby } from '@/lib/lastLobby';
import { openWalkingDirections, venueTypeLabel } from '@/lib/maps';
import { colors, fonts, radius, space } from '@/lib/theme';
import type { LobbyState, ScoreInput } from '@/lib/types';
import { goHome } from '@/lib/nav';

type Tab = 'play' | 'map' | 'board';

const MOVE_LOCK_MS = 800;

const TABS = [
  ['play', 'Play', 'golf'],
  ['map', 'Map', 'map'],
  ['board', 'Board', 'podium'],
] as const;

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, error, reload } = useLobby(id);
  useEffect(() => {
    if (id) lastLobby.set(id);
  }, [id]);
  // Still showing the last scores we have, but they may be out of date.
  const offline = !!error && (error.code === 'NETWORK' || error.code === 'UNKNOWN');
  return (
    <LobbyGate state={state} error={error} phase="game">
      {(s) => <Game state={s} reload={reload} offline={offline} />}
    </LobbyGate>
  );
}

function Game({ state, reload, offline }: { state: LobbyState; reload: () => Promise<void>; offline: boolean }) {
  const insets = useSafeAreaInsets();
  // On short phones the header and action bar shrink, so the score pad isn't squeezed.
  const compact = useWindowDimensions().height < 700;
  const { profile } = useSession();
  const toast = useToast();
  const { lobby, players, holes, scores } = state;
  const settings = lobby.settings;
  const isHost = profile?.id === lobby.hostId;
  const [tab, setTab] = useState<Tab>('play');
  // Each tab scrolls on its own and keeps its place. A tab stays mounted once opened, so the map
  // isn't rebuilt (and, on web, billed as a new map load) on every switch.
  const [visited, setVisited] = useState<Tab[]>(['play']);
  const scrollers = useRef<Partial<Record<Tab, ScrollViewInstance | null>>>({});
  const offsets = useRef<Record<Tab, number>>({ play: 0, map: 0, board: 0 });
  const showTab = (key: Tab, opts?: { top?: boolean }) => {
    if (opts?.top) {
      offsets.current[key] = 0;
      scrollers.current[key]?.scrollTo({ y: 0, animated: false });
    }
    setVisited((v) => (v.includes(key) ? v : [...v, key]));
    setTab(key);
  };
  // Hidden scroll views can lose their offset (web resets it on display: none); put it back.
  useEffect(() => {
    const y = offsets.current[tab];
    const frame = requestAnimationFrame(() => scrollers.current[tab]?.scrollTo({ y, animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [tab]);
  const [scoringHole, setScoringHole] = useState(lobby.currentHole);
  const [target, setTarget] = useState<string>(profile?.id ?? '');
  const [advancing, setAdvancing] = useState(false);
  const [party, setParty] = useState<CelebrationEvent[]>([]);

  // Follow the host when they move to the next hole, unless you were still on the old hole without
  // a score: then you stay there (so a tap in flight doesn't land on the new hole) and get a banner.
  const prevHole = useRef(lobby.currentHole);
  useEffect(() => {
    if (lobby.currentHole === prevHole.current) return;
    const from = prevHole.current;
    const back = lobby.currentHole < from;
    prevHole.current = lobby.currentHole;
    const unscored = !scores.some((s) => s.holeNumber === from && s.userId === profile?.id);
    const stay = !isHost && !back && scoringHole === from && unscored;
    if (!stay) {
      setScoringHole(lobby.currentHole);
      setTarget(profile?.id ?? '');
    }
    haptic('success');
    toast(back ? `Back to hole ${lobby.currentHole}` : `On to hole ${lobby.currentHole}!`, { icon: 'flag', tone: back ? 'default' : 'success' });
  }, [lobby.currentHole, profile?.id, toast, isHost, scores, scoringHole]);

  // Announce scores as they land. Your own birdie or better fills the screen; someone else's is a
  // banner that doesn't block taps; anything else is a toast. A hole is only celebrated when the
  // player's result for it beats the best seen so far, so re-tapping a score or ticking a hazard
  // doesn't set it off again.
  const seen = useRef<Map<string, string> | null>(null);
  const best = useRef(new Map<string, number>());
  useEffect(() => {
    const sig = (s: (typeof scores)[number]) => `${s.strokes}:${s.penalties}:${s.mulligan}:${s.challengeDone}`;
    const map = new Map(scores.map((s) => [`${s.holeNumber}:${s.userId}`, sig(s)]));
    const celebrations: CelebrationEvent[] = [];
    for (const s of scores) {
      const key = `${s.holeNumber}:${s.userId}`;
      const p = players.find((x) => x.userId === s.userId);
      const hole = holes.find((h) => h.number === s.holeNumber);
      if (!p || !hole) continue;
      const r = netScore(s, hole, settings);
      const before = best.current.get(key);
      if (before === undefined || r.toPar < before) best.current.set(key, r.toPar);
      if (!seen.current || seen.current.get(key) === sig(s)) continue;
      const isMe = p.userId === profile?.id;
      const party = celebrationFor(r.toPar);
      if (party && (before === undefined || r.toPar < before)) {
        if (isMe) celebrations.push({ key: `${key}:${r.toPar}`, player: p, toPar: r.toPar, hole: hole.number, isMe });
        else toast(`${party.title} ${party.line(p.displayName, false)}`, { icon: 'sparkles', tone: 'success' });
        continue;
      }
      if (s.enteredBy !== profile?.id) {
        toast(`${isMe ? 'Host scored you' : p.displayName}: ${scoreName(r.toPar, s.strokes)} on ${hole.number}`, {
          icon: 'golf',
          tone: r.toPar < 0 ? 'success' : 'default',
        });
      }
    }
    seen.current = map;
    if (!celebrations.length) return;
    // Queue from a callback (not the effect body) so the overlay starts on the next frame.
    // Not cancelled on cleanup: these scores are already marked seen, so dropping them would lose them.
    setTimeout(() => setParty((q) => [...q, ...celebrations.filter((e) => !q.some((x) => x.key === e.key))].slice(-3)), 0);
  }, [scores, players, holes, settings, profile?.id, toast]);

  const standings = useMemo(() => computeStandings(players, holes, scores, settings), [players, holes, scores, settings]);
  const current = holes.find((h) => h.number === lobby.currentHole)!;
  const next = holes.find((h) => h.number === lobby.currentHole + 1);
  const scoreHole = holes.find((h) => h.number === scoringHole) ?? current;
  const me = standings.find((s) => s.player.userId === profile?.id);
  const targetPlayer = players.find((p) => p.userId === target) ?? players.find((p) => p.userId === profile?.id)!;
  const existing = scores.find((s) => s.holeNumber === scoreHole.number && s.userId === targetPlayer?.userId);
  const mulliganAvailable = !scores.some((s) => s.userId === targetPlayer?.userId && s.mulligan && s.holeNumber !== scoreHole.number);
  const scoredNow = players.filter((p) => scores.some((s) => s.holeNumber === lobby.currentHole && s.userId === p.userId));
  const complete = holeIsComplete(lobby.currentHole, players, scores);
  const lastHole = lobby.currentHole >= holes.length;

  const submit = (input: ScoreInput) => backend.submitScore(lobby.id, scoreHole.number, targetPlayer.userId, input).then(reload);

  // Locked from the first tap (before any confirm dialog) until the new hole is on screen.
  const moving = useRef(false);
  const advance = async () => {
    if (moving.current) return;
    moving.current = true;
    try {
      await confirmAdvance();
    } finally {
      moving.current = false;
    }
  };

  const confirmAdvance = async () => {
    const from = lobby.currentHole;
    if (!complete) {
      const missing = players.filter((p) => !scoredNow.includes(p)).map((p) => p.displayName);
      const ok = await confirm(
        `${missing.length} still to score`,
        `${missing.join(', ')} ${missing.length === 1 ? "hasn't" : "haven't"} scored hole ${lobby.currentHole}. They can still add it later. Continue?`,
        lastHole ? 'Finish game' : 'Next hole',
      );
      if (!ok) return;
    } else if (lastHole && !(await confirm('Finish the game?', 'Final results will be shown to everyone.', 'Finish'))) {
      return;
    }
    await move(() => backend.advanceHole(lobby.id, from));
  };

  // The buttons stay locked until the new hole has been fetched, and for a moment after, so the second
  // tap of a double tap can't skip a hole even on a fast connection (the server also ignores a move
  // from a hole the game has already left).
  const move = async (action: () => Promise<void>) => {
    setAdvancing(true);
    const started = Date.now();
    try {
      await action();
      await reload();
      await new Promise((r) => setTimeout(r, Math.max(0, MOVE_LOCK_MS - (Date.now() - started))));
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setAdvancing(false);
    }
  };

  const goBack = async () => {
    if (moving.current) return;
    moving.current = true;
    try {
      const from = lobby.currentHole;
      if (!(await confirm(`Back to hole ${from - 1}?`, 'Everyone goes back one hole. Scores stay as they are.', 'Go back'))) return;
      await move(() => backend.previousHole(lobby.id, from));
    } finally {
      moving.current = false;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <GlowBackdrop intensity={0.8} />
      {/* Scoreboard header */}
      <View style={[styles.header, { paddingTop: insets.top + (compact ? space.xs : space.sm) }, compact && { paddingBottom: space.sm }]}>
        <Row style={{ justifyContent: 'space-between' }}>
          <IconButton icon="home-outline" label="Home" onPress={goHome} size={40} />
          <Row gap={6}>
            {config.devMode && <DevModeTag />}
            {lobby.premium && <Pill label="PREMIUM" tone="lime" icon="sparkles" />}
            <Pill label={`LIVE · ${lobby.code}`} tone="solid" />
          </Row>
        </Row>
        <Row style={{ justifyContent: 'space-between', marginTop: compact ? space.xs : space.md, alignItems: 'flex-end' }}>
          <View>
            <T variant="label" color={colors.lime}>
              {settings.options.gameName ?? 'Hole'}
            </T>
            <Row gap={6} style={{ alignItems: 'baseline' }}>
              <T style={[styles.holeBig, compact && styles.holeBigCompact]}>{String(lobby.currentHole).padStart(2, '0')}</T>
              <T style={styles.holeOf}>/ {String(holes.length).padStart(2, '0')}</T>
            </Row>
          </View>
          <Row gap={space.lg}>
            <HeaderStat label="Par" value={String(current.par)} />
            <HeaderStat
              label="You"
              value={me && me.thru ? formatToPar(me.toPar) : '–'}
              color={me && me.thru ? (me.toPar < 0 ? colors.lime : me.toPar > 0 ? colors.amber : colors.text) : colors.textFaint}
            />
            <HeaderStat label="Pos" value={me && me.thru ? `${me.tied ? 'T' : ''}${me.rank}` : '–'} />
          </Row>
        </Row>
        <View style={[styles.progress, compact && { marginTop: space.sm }]}>
          {holes.map((h) => (
            <View
              key={h.number}
              style={[
                styles.progressSeg,
                h.number < lobby.currentHole && { backgroundColor: colors.limeSoft },
                h.number === lobby.currentHole && { backgroundColor: colors.lime },
              ]}
            />
          ))}
        </View>
        {offline && (
          <Row gap={6} style={styles.offline}>
            <Ionicons name="cloud-offline-outline" size={14} color={colors.amber} />
            <T variant="small" color={colors.amber} style={{ flex: 1 }} numberOfLines={1}>
              No connection. Scores may be out of date.
            </T>
          </Row>
        )}
        <View style={[styles.tabs, compact && { marginTop: space.sm }]}>
          {TABS.map(([key, label, icon]) => (
            <Pressable
              key={key}
              onPress={() => {
                haptic();
                showTab(key);
              }}
              style={[styles.tab, tab === key && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
              testID={`tab-${key}`}
            >
              <Ionicons name={icon} size={15} color={tab === key ? colors.onLime : colors.textMuted} />
              <T variant="bodyStrong" color={tab === key ? colors.onLime : colors.textMuted} style={{ fontSize: 14 }}>
                {label}
              </T>
            </Pressable>
          ))}
        </View>
      </View>

      {TABS.map(
        ([key]) =>
          visited.includes(key) && (
            <ScrollView
              key={key}
              ref={(r) => {
                scrollers.current[key] = r;
              }}
              onScroll={(e) => {
                offsets.current[key] = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={64}
              testID={`tab-scroll-${key}`}
              style={[{ flex: 1 }, tab !== key && styles.hidden]}
              contentContainerStyle={{ padding: space.xl, paddingBottom: insets.bottom + 120 }}
              showsVerticalScrollIndicator={false}
            >
              {key === 'play' && (
                <>
                  {/* Current venue */}
                  <View style={styles.venueCard}>
                    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <T variant="label">Now at</T>
                        <T variant="title" numberOfLines={2}>
                          {current.venue.name}
                        </T>
                        <T variant="small" numberOfLines={1}>
                          {venueTypeLabel(current.venue.primaryType)}
                          {current.venue.rating ? ` · ★ ${current.venue.rating.toFixed(1)}` : ''}
                          {current.venue.address ? ` · ${current.venue.address}` : ''}
                        </T>
                      </View>
                      {current.venue.source === 'sample' && <Pill label="SAMPLE" tone="amber" />}
                    </Row>
                    <Row gap={space.sm} style={{ marginTop: space.md }}>
                      <Button
                        label="Directions"
                        icon="navigate"
                        size="sm"
                        variant="secondary"
                        onPress={() => openWalkingDirections(current.venue, holes[lobby.currentHole - 2]?.venue ?? settings.start)}
                      />
                      <Button label="Course map" icon="map-outline" size="sm" variant="ghost" onPress={() => showTab('map', { top: true })} />
                    </Row>
                    {current.venue.source === 'google' && <GoogleMapsAttribution style={{ marginTop: space.sm }} />}
                    {current.challenge && settings.options.challenges && (
                      <View style={styles.challenge}>
                        <Row gap={6}>
                          <Ionicons name="flash" size={14} color={colors.lime} />
                          <T variant="label" color={colors.lime}>
                            Hole {current.number} challenge
                          </T>
                        </Row>
                        <T variant="heading" style={{ marginTop: 4 }}>
                          {current.challenge}
                        </T>
                        <T variant="small" style={{ marginTop: 2 }}>
                          {challengeStakes(settings.difficulty)}
                        </T>
                      </View>
                    )}
                  </View>

                  {/* Score entry */}
                  <SectionLabel>Score</SectionLabel>
                  {!isHost && scoringHole < lobby.currentHole && (
                    <View style={styles.behind}>
                      <T variant="small" color={colors.text} style={{ flex: 1 }}>
                        {scores.some((x) => x.holeNumber === scoringHole && x.userId === profile?.id)
                          ? `Hole ${scoringHole} is saved. The host is on hole ${lobby.currentHole}.`
                          : `The host moved to hole ${lobby.currentHole}. Enter hole ${scoringHole} first.`}
                      </T>
                      <Button label={`Hole ${lobby.currentHole}`} icon="arrow-forward" size="sm" variant="secondary" onPress={() => setScoringHole(lobby.currentHole)} testID="go-to-current-hole" />
                    </View>
                  )}
                  <View style={styles.panel}>
                    {lobby.currentHole > 1 && (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: space.md }}>
                        {holes
                          .filter((h) => h.number <= lobby.currentHole)
                          .map((h) => (
                            <Pressable
                              key={h.number}
                              onPress={() => setScoringHole(h.number)}
                              style={[styles.holeChip, scoringHole === h.number && styles.holeChipActive]}
                              accessibilityLabel={`Score hole ${h.number}`}
                            >
                              <T variant="small" color={scoringHole === h.number ? colors.onLime : colors.textMuted} style={{ fontFamily: fonts.bodyBold }}>
                                H{h.number}
                              </T>
                            </Pressable>
                          ))}
                      </ScrollView>
                    )}
                    {isHost && players.length > 1 && (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, marginBottom: space.md }}>
                        {players.map((p) => {
                          const done = scores.some((s) => s.holeNumber === scoreHole.number && s.userId === p.userId);
                          const selected = targetPlayer.userId === p.userId;
                          return (
                            <Pressable
                              key={p.userId}
                              onPress={() => setTarget(p.userId)}
                              style={[styles.playerChip, selected && { borderColor: colors.lime }]}
                              accessibilityLabel={`Enter score for ${p.displayName}`}
                            >
                              <Avatar name={p.displayName} color={p.avatarColor} uri={p.avatarUrl} size={24} />
                              <T variant="small" color={selected ? colors.text : colors.textMuted} style={{ fontFamily: fonts.bodySemi }}>
                                {p.userId === profile?.id ? 'You' : p.displayName.split(' ')[0]}
                              </T>
                              {done && <Ionicons name="checkmark-circle" size={14} color={colors.lime} />}
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    )}
                    {targetPlayer && (
                      <ScorePad
                        key={`${scoreHole.number}:${targetPlayer.userId}`}
                        hole={scoreHole}
                        settings={settings}
                        existing={existing}
                        mulliganAvailable={mulliganAvailable}
                        onSubmit={submit}
                        playerLabel={`Hole ${scoreHole.number} · par ${scoreHole.par} · ${targetPlayer.userId === profile?.id ? 'you' : targetPlayer.displayName}`}
                      />
                    )}
                  </View>

                  {/* Hole status */}
                  <SectionLabel right={<T variant="small">{scoredNow.length} / {players.length} scored</T>}>{`Hole ${lobby.currentHole}`}</SectionLabel>
                  <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                    {players.map((p) => {
                      const s = scores.find((x) => x.holeNumber === lobby.currentHole && x.userId === p.userId);
                      const r = s ? netScore(s, current, settings) : null;
                      return (
                        <View key={p.userId} style={[styles.statusChip, r && { borderColor: 'rgba(198,255,61,0.35)' }]}>
                          <Avatar name={p.displayName} color={p.avatarColor} uri={p.avatarUrl} size={22} />
                          <T variant="small" color={colors.text} numberOfLines={1} style={{ maxWidth: 90 }}>
                            {p.displayName}
                          </T>
                          <T style={{ fontFamily: fonts.mono, fontSize: 13, color: r ? colors.lime : colors.textFaint }}>{r ? r.net : '…'}</T>
                        </View>
                      );
                    })}
                  </Row>

                  <SectionLabel>Live leaderboard</SectionLabel>
                  <Leaderboard standings={standings} meId={profile?.id} totalHoles={holes.length} compact limit={4} />
                  {players.length > 4 && <Button label="Full board" variant="ghost" size="sm" onPress={() => showTab('board', { top: true })} style={{ alignSelf: 'center', marginTop: space.sm }} />}

                  {next && (
                    <View style={styles.next}>
                      <T variant="label">Up next · hole {next.number} · par {next.par}</T>
                      <T variant="heading" numberOfLines={1}>
                        {next.venue.name}
                      </T>
                      {next.leg && (
                        <T variant="small">
                          {next.leg.source === 'estimate' ? '≈ ' : ''}
                          {formatWalk(next.leg.durationSeconds)} · {formatDistance(next.leg.distanceMeters)}
                        </T>
                      )}
                      {next.venue.source === 'google' && <GoogleMapsAttribution />}
                    </View>
                  )}
                </>
              )}
              {key === 'map' && (
                <>
                  <GameMap start={settings.start} holes={holes} currentHole={lobby.currentHole} height={360} />
                  <View style={{ marginTop: space.lg, gap: space.sm }}>
                    {holes.map((h) => {
                      const status = h.number < lobby.currentHole ? 'done' : h.number === lobby.currentHole ? 'now' : 'todo';
                      return (
                        <Row key={h.number} style={[styles.courseRow, status === 'now' && { borderColor: colors.lime }]} gap={space.md}>
                          <View style={[styles.courseNum, status === 'now' && { backgroundColor: colors.lime }, status === 'done' && { borderColor: colors.textFaint }]}>
                            {status === 'done' ? (
                              <Ionicons name="checkmark" size={16} color={colors.textMuted} />
                            ) : (
                              <T style={{ fontFamily: fonts.mono, fontSize: 14, color: status === 'now' ? colors.onLime : colors.text }}>{h.number}</T>
                            )}
                          </View>
                          <View style={{ flex: 1 }}>
                            <T variant="bodyStrong" numberOfLines={1} color={status === 'done' ? colors.textMuted : colors.text}>
                              {h.venue.name}
                            </T>
                            <T variant="small">
                              Par {h.par}
                              {h.leg ? ` · ${h.leg.source === 'estimate' ? '≈ ' : ''}${formatWalk(h.leg.durationSeconds)}` : ''}
                            </T>
                          </View>
                          <IconButton icon="navigate" label={`Directions to ${h.venue.name}`} size={36} onPress={() => openWalkingDirections(h.venue)} />
                        </Row>
                      );
                    })}
                    {holes.some((h) => h.venue.source === 'google') && <GoogleMapsAttribution />}
                  </View>
                </>
              )}
              {key === 'board' && (
                <>
                  <Leaderboard standings={standings} meId={profile?.id} totalHoles={holes.length} />
                  <SectionLabel>Scorecard</SectionLabel>
                  <Scorecard standings={standings} holes={holes} currentHole={lobby.currentHole} />
                  <T variant="small" color={colors.textFaint} style={{ marginTop: space.md }}>
                    Lime circle = under par · amber box = over par. Lowest total relative to par wins.
                  </T>
                </>
              )}
              <View style={styles.safety}>
                <Ionicons name="walk" size={16} color={colors.textMuted} />
                <T variant="small" style={{ flex: 1 }}>
                  Walk between venues — never drive. Any drink counts; water breaks are always par for the course.
                </T>
              </View>
            </ScrollView>
          ),
      )}

      {/* Host action bar */}
      <View style={[styles.actionBar, { paddingBottom: Math.max(insets.bottom, compact ? space.sm : space.lg) }, compact && { paddingTop: space.sm }]}>
        {isHost ? (
          <Row gap={space.sm}>
            {lobby.currentHole > 1 && (
              <Button label="Back" icon="arrow-back" variant="ghost" onPress={goBack} disabled={advancing} testID="previous-hole" />
            )}
            <Button
              label={lastHole ? 'Finish game' : `Next hole → ${lobby.currentHole + 1}`}
              icon={lastHole ? 'trophy' : 'arrow-forward'}
              variant={complete ? 'primary' : 'secondary'}
              onPress={advance}
              loading={advancing}
              style={{ flex: 1 }}
              testID="advance-hole"
            />
          </Row>
        ) : (
          <Row gap={space.sm} style={{ height: 58, justifyContent: 'center' }}>
            <Ionicons name={complete ? 'hourglass-outline' : 'golf-outline'} size={18} color={colors.lime} />
            <T variant="bodyStrong">
              {complete ? `Everyone's in — waiting for the host to ${lastHole ? 'finish' : 'move on'}` : `Waiting for ${players.length - scoredNow.length} more score${players.length - scoredNow.length === 1 ? '' : 's'}`}
            </T>
          </Row>
        )}
      </View>
      {party[0] && (
        <Celebration key={party[0].key} event={party[0]} onDone={() => setParty((q) => q.slice(1))} />
      )}
    </View>
  );
}

function HeaderStat({ label, value, color = colors.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 40 }}>
      <T variant="label">{label}</T>
      <T style={{ fontFamily: fonts.mono, fontSize: 24, color, lineHeight: 30 }}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  behind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginBottom: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.amberTint,
    borderWidth: 1,
    borderColor: 'rgba(255,181,71,0.3)',
  },
  offline: { marginTop: space.sm, paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.amberTint },
  header: { paddingHorizontal: space.xl, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  holeBig: { fontFamily: fonts.display, fontSize: 54, lineHeight: 58, color: colors.text, letterSpacing: -2 },
  holeBigCompact: { fontSize: 38, lineHeight: 42 },
  holeOf: { fontFamily: fonts.mono, fontSize: 18, color: colors.textFaint },
  progress: { flexDirection: 'row', gap: 4, marginTop: space.md },
  progressSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.surface3 },
  tabs: { flexDirection: 'row', gap: 6, marginTop: space.md, padding: 4, borderRadius: radius.pill, backgroundColor: colors.surface },
  tab: { flex: 1, flexDirection: 'row', gap: 6, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: colors.lime },
  venueCard: { padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  challenge: { marginTop: space.lg, padding: space.md, borderRadius: radius.md, backgroundColor: '#12160B', borderWidth: 1, borderColor: 'rgba(198,255,61,0.3)' },
  panel: { padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  holeChip: { paddingHorizontal: 12, height: 30, borderRadius: radius.pill, backgroundColor: colors.surface2, justifyContent: 'center' },
  holeChipActive: { backgroundColor: colors.lime },
  playerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 10,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 10,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  next: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, gap: 3 },
  courseRow: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  courseNum: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  safety: { flexDirection: 'row', gap: space.sm, marginTop: space.xxl, alignItems: 'center' },
  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    backgroundColor: 'rgba(7,8,10,0.97)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
