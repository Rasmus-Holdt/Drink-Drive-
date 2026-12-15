import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { Field } from '@/components/Field';
import { LobbyGate } from '@/components/LobbyGate';
import { GameMap } from '@/components/map/GameMap';
import { GoogleMapsAttribution } from '@/components/map/GoogleMapsAttribution';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Banner, Button, Card, Pill, Row, SectionLabel, T } from '@/components/ui';
import { backend, type HoleInput } from '@/lib/backend';
import { config } from '@/lib/config';
import { confirm } from '@/lib/confirm';
import { generateChallenges } from '@/lib/game/challenges';
import { generatePars } from '@/lib/game/par';
import { formatDistance, formatWalk, haversine, planRoute } from '@/lib/game/route';
import { DIFFICULTY_INFO, WALK_RADIUS_INFO } from '@/lib/game/rules';
import { useSession } from '@/lib/hooks/session';
import { useLobby } from '@/lib/hooks/useLobby';
import { usePlaceSuggestions } from '@/lib/hooks/usePlaceSuggestions';
import { rememberPosition, useKnownPosition } from '@/lib/location';
import { venueTypeLabel } from '@/lib/maps';
import { isGoogleStart, MY_LOCATION_LABEL, suggestionLabel } from '@/lib/places';
import { colors, fonts, radius, space } from '@/lib/theme';
import type { Hole, LatLng, LobbyState, PlaceSuggestion, StartArea, Venue } from '@/lib/types';

export default function RouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, error, reload } = useLobby(id);
  return (
    <LobbyGate state={state} error={error} phase="lobby">
      {(s) => <RoutePlanner state={s} reload={reload} />}
    </LobbyGate>
  );
}

const LOCATION_TIMEOUT_MS = 10000;

/** The promise's value, or null if it takes longer than `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

type Busy = null | 'locating' | 'searching' | 'picking' | 'generating' | 'replacing' | 'starting' | 'pars';

function RoutePlanner({ state, reload }: { state: LobbyState; reload: () => void }) {
  const { profile } = useSession();
  const toast = useToast();
  const { lobby, holes } = state;
  const settings = lobby.settings;
  const isHost = profile?.id === lobby.hostId;
  const start = settings.start;
  const [busy, setBusy] = useState<Busy>(null);
  const [query, setQuery] = useState('');
  const [areas, setAreas] = useState<StartArea[] | null>(null);
  const [replacing, setReplacing] = useState<number | null>(null);
  // Tapping a pin opens that hole far below the map: scroll it into view.
  const scroller = useRef<ScrollViewInstance>(null);
  const holesTop = useRef(0);
  const holeTops = useRef<Record<number, number>>({});
  const showHole = (n: number) => {
    setReplacing(n);
    const y = holeTops.current[n];
    if (y !== undefined) scroller.current?.scrollTo({ y: Math.max(0, holesTop.current + y - space.lg), animated: true });
  };
  const [routeError, setRouteError] = useState<{ title: string; message: string } | null>(null);
  const [editingStart, setEditingStart] = useState(!start);
  const [picking, setPicking] = useState<string | null>(null);
  const choosingStart = isHost && (editingStart || !start);
  // Suggestions lean towards where the user is (only if location access was already granted), else
  // towards the current start.
  const here = useKnownPosition(choosingStart);
  const suggest = usePlaceSuggestions(query, here ?? start, choosingStart && !areas);

  const totals = useMemo(
    () => ({
      par: holes.reduce((a, h) => a + h.par, 0),
      meters: holes.reduce((a, h) => a + (h.leg?.distanceMeters ?? 0), 0),
      seconds: holes.reduce((a, h) => a + (h.leg?.durationSeconds ?? 0), 0),
      estimated: holes.some((h) => h.leg?.source === 'estimate'),
      sample: holes.some((h) => h.venue.source === 'sample'),
    }),
    [holes],
  );

  // Each action says what failed, and the message goes away when the host tries again.
  const fail = (title: string) => (e: unknown) => {
    const message = e instanceof Error ? e.message : 'Something went wrong.';
    setRouteError({ title, message });
    toast(message, { tone: 'error' });
  };
  const attempt = () => setRouteError(null);

  // ── Start area ──
  const chooseStart = async (area: StartArea) => {
    attempt();
    if (
      holes.length &&
      !(await confirm('Change the starting point?', 'The current route will be removed. You can generate a new one from here.', 'Change start'))
    )
      return;
    try {
      await backend.updateSettings(lobby.id, { ...settings, start: area });
      setAreas(null);
      setQuery('');
      setEditingStart(false);
      reload();
    } catch (e) {
      fail("Couldn't set the starting point")(e);
    }
  };

  const useMyLocation = async () => {
    attempt();
    setBusy('locating');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        toast('Location permission denied — search for a place instead.', { tone: 'error' });
        return;
      }
      // A fix can take forever indoors: give up after a while and use the last known position.
      const pos =
        (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), LOCATION_TIMEOUT_MS)) ??
        (await Location.getLastKnownPositionAsync());
      if (!pos) {
        toast("Couldn't find your location. Search for a place instead.", { tone: 'error' });
        return;
      }
      const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      rememberPosition(here);
      await chooseStart({ ...here, label: MY_LOCATION_LABEL });
    } catch {
      toast("Couldn't get your location. Try searching instead.", { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const onQueryChange = (text: string) => {
    setQuery(text);
    setAreas(null); // typing again brings the suggestions back
  };

  const pickSuggestion = async (suggestion: PlaceSuggestion) => {
    attempt();
    setBusy('picking');
    setPicking(suggestion.placeId);
    try {
      await chooseStart(await suggest.pick(suggestion));
    } catch (e) {
      fail("Couldn't find that place")(e);
    } finally {
      setPicking(null);
      setBusy(null);
    }
  };

  // The Search button / Enter stay as a fallback: a full text search instead of suggestions.
  const searchAreas = async () => {
    suggest.reset();
    attempt();
    setBusy('searching');
    try {
      setAreas(await backend.searchStartArea(query, start ?? undefined));
    } catch (e) {
      fail("Couldn't search for places")(e);
    } finally {
      setBusy(null);
    }
  };

  // ── Route generation ──
  const buildHoles = async (venues: Venue[], from: LatLng, pars: number[], challenges: (string | null)[]): Promise<HoleInput[]> => {
    const legs = await backend.walkingRoute([from, ...venues]);
    return venues.map((venue, i) => ({ number: i + 1, par: pars[i], venue, challenge: challenges[i] ?? null, leg: legs[i] ?? null }));
  };

  const generate = async () => {
    if (!start) return;
    if (holes.length && !(await confirm('Generate a new route?', 'The current route will be replaced.', 'Regenerate'))) return;
    setBusy('generating');
    attempt();
    try {
      const walk = WALK_RADIUS_INFO[settings.walkRadius];
      const candidates = await backend.searchVenues({
        lat: start.lat,
        lng: start.lng,
        radius: walk.searchRadius,
        mix: settings.venueMix,
        minRating: settings.minRating,
      });
      const plan = planRoute(start, candidates, settings.holes, walk.maxLegMeters);
      const seed = `${lobby.id}:${Date.now()}`;
      const pars = generatePars(settings.holes, settings.difficulty, seed);
      const challenges = settings.options.challenges ? generateChallenges(settings.holes, settings.difficulty, seed) : [];
      const input = await buildHoles(plan.venues, start, pars, challenges);
      await backend.setRoute(lobby.id, input, plan.alternates);
      if (plan.longLegs > 0) toast(`${plan.longLegs} leg(s) are longer than your walk preference — few venues nearby.`);
      reload();
    } catch (e) {
      fail("Couldn't build the route")(e);
    } finally {
      setBusy(null);
    }
  };

  const rerollPars = async () => {
    if (!start) return;
    setBusy('pars');
    attempt();
    try {
      const pars = generatePars(holes.length, settings.difficulty, `${lobby.id}:${Date.now()}`);
      await backend.setRoute(
        lobby.id,
        holes.map((h, i) => ({ ...h, par: pars[i] })),
        lobby.candidates,
      );
      reload();
    } catch (e) {
      fail("Couldn't re-roll the pars")(e);
    } finally {
      setBusy(null);
    }
  };

  const replaceVenue = async (holeNumber: number, venue: Venue) => {
    if (!start) return;
    setBusy('replacing');
    attempt();
    try {
      const old = holes[holeNumber - 1].venue;
      const venues = holes.map((h) => (h.number === holeNumber ? venue : h.venue));
      const input = await buildHoles(
        venues,
        start,
        holes.map((h) => h.par),
        holes.map((h) => h.challenge),
      );
      const alternates = [...lobby.candidates.filter((c) => c.placeId !== venue.placeId), old];
      await backend.setRoute(lobby.id, input, alternates);
      setReplacing(null);
      toast(`Hole ${holeNumber} is now ${venue.name}`, { tone: 'success' });
      reload();
    } catch (e) {
      fail("Couldn't swap the venue")(e);
    } finally {
      setBusy(null);
    }
  };

  const teeOff = async () => {
    setBusy('starting');
    attempt();
    try {
      await backend.startGame(lobby.id);
      // LobbyGate moves everyone (including us) to the game screen.
      reload();
    } catch (e) {
      fail("Couldn't tee off")(e);
      setBusy(null);
    }
  };

  const footer = isHost ? (
    holes.length ? (
      <Row gap={space.sm}>
        <Button label="Rebuild" icon="refresh" variant="secondary" onPress={generate} disabled={!!busy} style={{ flex: 1 }} />
        <Button label="Tee off" icon="flag" onPress={teeOff} loading={busy === 'starting'} disabled={!!busy && busy !== 'starting'} style={{ flex: 1.3 }} testID="tee-off" />
      </Row>
    ) : (
      <Button
        label={busy === 'generating' ? 'Finding venues…' : 'Generate walking route'}
        icon="sparkles"
        onPress={generate}
        loading={busy === 'generating'}
        disabled={!start || (!!busy && busy !== 'generating')}
        testID="generate-route"
      />
    )
  ) : undefined;

  return (
    <Screen eyebrow={`${settings.holes} holes · ${DIFFICULTY_INFO[settings.difficulty].label}`} title={holes.length ? 'Review the course' : 'Plan the route'} footer={footer} scrollRef={scroller}>
      {/* Start */}
      <SectionLabel
        right={
          isHost && start && !editingStart ? (
            <Pressable onPress={() => setEditingStart(true)} hitSlop={8}>
              <T variant="small" color={colors.lime}>
                Change
              </T>
            </Pressable>
          ) : undefined
        }
      >
        Starting point
      </SectionLabel>
      {start && !editingStart ? (
        <Card>
          <Row gap={space.md}>
            <View style={styles.goBadge}>
              <T style={{ fontFamily: fonts.display, fontSize: 10, color: colors.bg }}>GO</T>
            </View>
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={2}>
                {start.label}
              </T>
              <T variant="small">
                {start.lat.toFixed(4)}, {start.lng.toFixed(4)}
              </T>
            </View>
          </Row>
          {isGoogleStart(start) && <GoogleMapsAttribution style={{ marginTop: space.sm }} />}
        </Card>
      ) : isHost ? (
        <Card>
          <Button label="Use my location" icon="locate" variant="secondary" size="md" onPress={useMyLocation} loading={busy === 'locating'} />
          <T variant="small" style={{ textAlign: 'center', marginVertical: space.md }}>
            or search a neighbourhood, street or landmark
          </T>
          <Row gap={space.sm}>
            <View style={{ flex: 1 }}>
              <Field
                placeholder={config.devMode ? 'e.g. Copenhagen' : 'e.g. Soho, London'}
                value={query}
                onChangeText={onQueryChange}
                autoComplete="off"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={searchAreas}
                testID="start-search"
              />
            </View>
            <Button label="Search" size="md" onPress={searchAreas} loading={busy === 'searching'} disabled={!config.devMode && query.trim().length < 2} />
          </Row>
          {config.devMode && (
            <T variant="small" color={colors.amber} style={{ marginTop: space.sm }}>
              Dev mode: searches a fixed list of sample areas.
            </T>
          )}
          {!areas && (suggest.suggestions.length > 0 || suggest.loading || suggest.empty || suggest.error) && (
            <View style={{ marginTop: space.md, gap: space.xs }} testID="start-suggestions">
              {suggest.suggestions.map((s) => (
                <Pressable
                  key={s.placeId}
                  onPress={() => pickSuggestion(s)}
                  disabled={!!busy}
                  style={styles.areaRow}
                  accessibilityRole="button"
                  accessibilityLabel={suggestionLabel(s)}
                >
                  <Ionicons name="location" size={16} color={colors.lime} />
                  <View style={{ flex: 1 }}>
                    <T variant="bodyStrong" numberOfLines={1}>
                      {s.mainText}
                    </T>
                    {s.secondaryText ? (
                      <T variant="small" numberOfLines={1}>
                        {s.secondaryText}
                      </T>
                    ) : null}
                  </View>
                  {picking === s.placeId && <ActivityIndicator color={colors.lime} />}
                </Pressable>
              ))}
              {suggest.loading && suggest.suggestions.length === 0 && (
                <Row gap={space.sm}>
                  <ActivityIndicator size="small" color={colors.lime} />
                  <T variant="small">Looking up places…</T>
                </Row>
              )}
              {suggest.empty && <T variant="small">No suggestions. Press Search to look wider.</T>}
              {suggest.error && <T variant="small">Suggestions are unavailable right now. Press Search instead.</T>}
              {!config.devMode && suggest.suggestions.length > 0 && <GoogleMapsAttribution />}
            </View>
          )}
          {areas && (
            <View style={{ marginTop: space.md, gap: space.xs }}>
              {areas.length === 0 && <T variant="small">No places found. Try another search.</T>}
              {areas.map((a) => (
                <Pressable key={`${a.lat},${a.lng}`} onPress={() => chooseStart(a)} style={styles.areaRow} accessibilityRole="button">
                  <Ionicons name="location" size={16} color={colors.lime} />
                  <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>
                    {a.label}
                  </T>
                </Pressable>
              ))}
              {!config.devMode && areas.length > 0 && <GoogleMapsAttribution />}
            </View>
          )}
          {start && (
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setEditingStart(false)} style={{ marginTop: space.sm }} />
          )}
        </Card>
      ) : (
        <Banner icon="hourglass-outline" title="The host is choosing a starting point" />
      )}

      {/* Map */}
      <SectionLabel>Course map</SectionLabel>
      <GameMap
        start={start}
        holes={holes}
        height={280}
        onSelectHole={isHost ? showHole : undefined}
        emptyLabel={
          isHost
            ? start
              ? 'Generate a route to see the course'
              : 'Choose a starting point first'
            : start
              ? 'The host is planning the route'
              : 'The host is choosing a starting point'
        }
      />

      {routeError && <Banner tone="danger" icon="alert-circle" title={routeError.title} body={routeError.message} style={{ marginTop: space.md }} />}

      {busy === 'generating' && (
        <Row gap={space.md} style={{ marginTop: space.lg }}>
          <ActivityIndicator color={colors.lime} />
          <T variant="small">Searching {config.devMode ? 'sample' : 'Google Places'} venues and planning a walking route…</T>
        </Row>
      )}

      {holes.length > 0 && (
        <>
          <Row gap={space.sm} style={{ marginTop: space.lg, flexWrap: 'wrap' }}>
            <Stat label="Total par" value={String(totals.par)} />
            <Stat label="Walking" value={formatDistance(totals.meters)} sub={totals.estimated ? 'estimate' : undefined} />
            <Stat label="Time on foot" value={formatWalk(totals.seconds).replace(' walk', '')} />
          </Row>
          {(totals.sample || totals.estimated) && (
            <Banner
              tone="amber"
              icon="flask-outline"
              title="Sample data — dev mode"
              body="These venues are generated samples, not real places, and walking times are straight-line estimates. Connect Supabase + Google Maps for live venues and walking routes."
              style={{ marginTop: space.md }}
            />
          )}

          <SectionLabel
            right={
              isHost ? (
                <Pressable onPress={rerollPars} hitSlop={8} disabled={!!busy}>
                  <T variant="small" color={colors.lime}>
                    {busy === 'pars' ? 'Rolling…' : 'Re-roll pars'}
                  </T>
                </Pressable>
              ) : undefined
            }
          >
            Holes
          </SectionLabel>
          <View style={{ gap: space.sm }} onLayout={(e) => (holesTop.current = e.nativeEvent.layout.y)}>
            {holes.map((h) => (
              <HoleRow
                key={h.number}
                onLayout={(y) => (holeTops.current[h.number] = y)}
                hole={h}
                isHost={isHost}
                replacing={replacing === h.number}
                onToggleReplace={() => setReplacing(replacing === h.number ? null : h.number)}
                alternates={lobby.candidates}
                onReplace={(v) => replaceVenue(h.number, v)}
                busy={busy === 'replacing'}
              />
            ))}
            {holes.some((h) => h.venue.source === 'google') && <GoogleMapsAttribution />}
          </View>
          {isHost && (
            <T variant="small" color={colors.textFaint} style={{ marginTop: space.lg }}>
              Pars are generated from the {DIFFICULTY_INFO[settings.difficulty].label.toLowerCase()} difficulty (par {DIFFICULTY_INFO[settings.difficulty].parRange.join('–')}). Tap a venue to swap it for another nearby option.
            </T>
          )}
        </>
      )}
      {!isHost && holes.length === 0 && (
        <T variant="small" style={{ marginTop: space.lg }}>
          The route will appear here once the host generates it.
        </T>
      )}
      {isHost && holes.length > 0 && (
        <Button label="Back to lobby" variant="ghost" size="sm" onPress={() => router.back()} style={{ marginTop: space.lg }} />
      )}
    </Screen>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.stat}>
      <T variant="label">{label}</T>
      <T style={{ fontFamily: fonts.mono, fontSize: 20, color: colors.text, marginTop: 4 }}>{value}</T>
      {sub ? (
        <T variant="small" color={colors.amber}>
          {sub}
        </T>
      ) : null}
    </View>
  );
}

function HoleRow({
  hole,
  isHost,
  replacing,
  onToggleReplace,
  alternates,
  onReplace,
  busy,
  onLayout,
}: {
  onLayout: (y: number) => void;
  hole: Hole;
  isHost: boolean;
  replacing: boolean;
  onToggleReplace: () => void;
  alternates: Venue[];
  onReplace: (v: Venue) => void;
  busy: boolean;
}) {
  const nearby = useMemo(
    () => [...alternates].sort((a, b) => haversine(hole.venue, a) - haversine(hole.venue, b)).slice(0, 5),
    [alternates, hole.venue],
  );
  const v = hole.venue;
  return (
    <View style={[styles.holeCard, replacing && { borderColor: colors.lime }]} onLayout={(e) => onLayout(e.nativeEvent.layout.y)}>
      <Pressable onPress={isHost ? onToggleReplace : undefined} disabled={!isHost} accessibilityRole={isHost ? 'button' : undefined}>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={styles.holeNum}>
            <T style={{ fontFamily: fonts.mono, fontSize: 16, color: colors.lime }}>{hole.number}</T>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <T variant="bodyStrong" numberOfLines={1}>
              {v.name}
            </T>
            <T variant="small" numberOfLines={1}>
              {venueTypeLabel(v.primaryType)}
              {v.rating ? ` · ★ ${v.rating.toFixed(1)}` : ''}
              {v.ratingCount ? ` (${v.ratingCount})` : ''}
            </T>
            <Row gap={6} style={{ flexWrap: 'wrap', marginTop: 2 }}>
              {hole.leg && (
                <Pill
                  icon="walk"
                  label={`${hole.leg.source === 'estimate' ? '≈ ' : ''}${formatWalk(hole.leg.durationSeconds)} · ${formatDistance(hole.leg.distanceMeters)}`}
                />
              )}
              {v.source === 'sample' && <Pill label="SAMPLE" tone="amber" />}
            </Row>
            {hole.challenge && (
              <T variant="small" color={colors.lime} style={{ marginTop: 4 }}>
                ⚡ {hole.challenge}
              </T>
            )}
          </View>
          <View style={{ alignItems: 'center' }}>
            <T variant="label">Par</T>
            <T style={{ fontFamily: fonts.mono, fontSize: 24, color: colors.text }}>{hole.par}</T>
          </View>
        </Row>
      </Pressable>
      {replacing && (
        <View style={{ marginTop: space.md, gap: space.xs }}>
          <T variant="label" color={colors.lime}>
            Swap for a nearby venue
          </T>
          {nearby.length === 0 && <T variant="small">No other venues found nearby. Try a wider walk radius.</T>}
          {nearby.map((alt) => (
            <Pressable key={alt.placeId} disabled={busy} onPress={() => onReplace(alt)} style={styles.altRow} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" numberOfLines={1}>
                  {alt.name}
                </T>
                <T variant="small" numberOfLines={1}>
                  {venueTypeLabel(alt.primaryType)}
                  {alt.rating ? ` · ★ ${alt.rating.toFixed(1)}` : ''} · {formatDistance(haversine(hole.venue, alt))} away
                </T>
              </View>
              {busy ? <ActivityIndicator color={colors.lime} /> : <Ionicons name="swap-horizontal" size={18} color={colors.lime} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  goBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7, backgroundColor: colors.text },
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
  },
  stat: {
    flex: 1,
    minWidth: 96,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  holeCard: {
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  holeNum: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  altRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
  },
});

