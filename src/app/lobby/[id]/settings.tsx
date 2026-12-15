import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Chips, OptionCards, Stepper, ToggleRow } from '@/components/controls';
import { Field } from '@/components/Field';
import { LobbyGate } from '@/components/LobbyGate';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Banner, Button, Card, Divider, Pill, SectionLabel, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { confirm } from '@/lib/confirm';
import { challengeStakes } from '@/lib/game/challenges';
import {
  DIFFICULTY_INFO,
  FREE_MAX_HOLES,
  MIN_HOLES,
  MIN_RATING_OPTIONS,
  MIN_VENUE_REVIEWS,
  PREMIUM_MAX_HOLES,
  sanitizeSettings,
  VENUE_MIX_INFO,
  WALK_RADIUS_INFO,
} from '@/lib/game/rules';
import { useSession } from '@/lib/hooks/session';
import { useLobby } from '@/lib/hooks/useLobby';
import { colors, space } from '@/lib/theme';
import type { Difficulty, GameSettings, LobbyState, VenueMix, WalkRadius } from '@/lib/types';

export default function SettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, error } = useLobby(id);
  return (
    <LobbyGate state={state} error={error} phase="lobby">
      {(s) => <SettingsForm state={s} />}
    </LobbyGate>
  );
}

const COURSE_KEYS = ['holes', 'difficulty', 'walkRadius', 'venueMix', 'minRating'] as const;

function SettingsForm({ state }: { state: LobbyState }) {
  const { profile } = useSession();
  const toast = useToast();
  const { lobby } = state;
  const premium = lobby.premium;
  const isHost = profile?.id === lobby.hostId;
  const [draft, setDraft] = useState<GameSettings>(lobby.settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isHost) router.back();
  }, [isHost]);

  const set = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setOpt = <K extends keyof GameSettings['options']>(key: K, value: GameSettings['options'][K]) =>
    setDraft((d) => ({ ...d, options: { ...d.options, [key]: value } }));
  const upsell = () => router.push('/premium');

  const save = async () => {
    const clean = sanitizeSettings(draft, premium);
    const courseChanged =
      COURSE_KEYS.some((k) => clean[k] !== lobby.settings[k]) || clean.options.challenges !== lobby.settings.options.challenges;
    if (lobby.status === 'routing' && courseChanged) {
      const ok = await confirm('Rebuild the route?', 'These changes affect the course, so the current route will be cleared.', 'Save & clear route', true);
      if (!ok) return;
    }
    setSaving(true);
    try {
      await backend.updateSettings(lobby.id, clean);
      toast('Settings saved', { tone: 'success' });
      router.back();
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const diff = DIFFICULTY_INFO[draft.difficulty];

  return (
    <Screen
      eyebrow="Host controls"
      title="Game settings"
      footer={<Button label="Save settings" icon="checkmark" onPress={save} loading={saving} testID="save-settings" />}
    >
      {premium ? (
        <Pill label="PREMIUM LOBBY" tone="lime" icon="sparkles" />
      ) : (
        <T variant="small">Locked options need the host to have Premium.</T>
      )}

      <SectionLabel>1 · Number of holes</SectionLabel>
      <Stepper
        value={draft.holes}
        min={MIN_HOLES}
        max={PREMIUM_MAX_HOLES}
        softMax={premium ? undefined : FREE_MAX_HOLES}
        onSoftMax={upsell}
        onChange={(v) => set('holes', v)}
        suffix={`venues · ${premium ? `up to ${PREMIUM_MAX_HOLES}` : `free up to ${FREE_MAX_HOLES}, 18 with Premium`}`}
      />

      <SectionLabel>2 · Difficulty</SectionLabel>
      <T variant="small" style={{ marginBottom: space.sm }}>
        Par is how many sips you get to finish your drink. More sips is easier, so Easy has the highest pars. Water and soft drinks count the same.
      </T>
      <OptionCards<Difficulty>
        value={draft.difficulty}
        onChange={(v) => set('difficulty', v)}
        options={(['easy', 'medium', 'hard'] as const).map((d) => ({
          value: d,
          label: `${DIFFICULTY_INFO[d].label}  ·  par ${DIFFICULTY_INFO[d].parRange[0]}–${DIFFICULTY_INFO[d].parRange[1]}`,
          detail: DIFFICULTY_INFO[d].tagline,
        }))}
      />

      <SectionLabel>3 · Route preferences</SectionLabel>
      <T variant="small" style={{ marginBottom: space.sm }}>
        Walking distance between venues
      </T>
      <OptionCards<WalkRadius>
        value={draft.walkRadius}
        onChange={(v) => set('walkRadius', v)}
        columns={3}
        options={(['compact', 'standard', 'explorer'] as const).map((w) => ({
          value: w,
          label: WALK_RADIUS_INFO[w].label,
          detail: WALK_RADIUS_INFO[w].detail.split(' · ')[1],
        }))}
      />
      <T variant="small" style={{ marginBottom: space.sm, marginTop: space.lg }}>
        Venue types
      </T>
      <OptionCards<VenueMix>
        value={draft.venueMix}
        onChange={(v) => set('venueMix', v)}
        options={(['bars', 'mixed', 'alcohol_free'] as const).map((m) => ({
          value: m,
          label: VENUE_MIX_INFO[m].label,
          detail: VENUE_MIX_INFO[m].detail,
          icon: m === 'bars' ? 'beer-outline' : m === 'mixed' ? 'shuffle' : 'cafe-outline',
        }))}
      />
      <T variant="small" style={{ marginBottom: space.sm, marginTop: space.lg }}>
        Minimum Google rating
      </T>
      <Chips<number>
        value={draft.minRating}
        onChange={(v) => set('minRating', v)}
        options={MIN_RATING_OPTIONS.map((r) => ({ value: r, label: r === 0 ? 'Any' : `${r}★+` }))}
      />
      <T variant="small" color={colors.textFaint} style={{ marginTop: space.sm }}>
        Venues also need at least {MIN_VENUE_REVIEWS} Google reviews.
      </T>

      <SectionLabel>4 · Optional rules</SectionLabel>
      <Card>
        <ToggleRow
          icon="shield-checkmark-outline"
          title="Score cap"
          detail={`Max ${diff.cap(diff.parRange[1])} on a par ${diff.parRange[1]} (${diff.label.toLowerCase()}). Unscored holes count as the max. Keeps one rough hole from ending your night.`}
          value={draft.options.scoreCap}
          onChange={(v) => setOpt('scoreCap', v)}
        />
        <Divider />
        <ToggleRow
          icon="flash-outline"
          title="Challenge cards"
          detail={`A social challenge on every hole. ${challengeStakes(draft.difficulty)}`}
          value={draft.options.challenges}
          onChange={(v) => setOpt('challenges', v)}
          locked={!premium}
          onLocked={upsell}
        />
        <Divider />
        <ToggleRow
          icon="refresh-outline"
          title="Mulligans"
          detail="Each player gets one do-over per game: −1 sip on any hole."
          value={draft.options.mulligans}
          onChange={(v) => setOpt('mulligans', v)}
          locked={!premium}
          onLocked={upsell}
        />
        <Divider />
        <ToggleRow
          icon="warning-outline"
          title="Hazards"
          detail="+1 sip penalties for spills, phone checks or whatever the group agrees on."
          value={draft.options.hazards}
          onChange={(v) => setOpt('hazards', v)}
          locked={!premium}
          onLocked={upsell}
        />
      </Card>

      <SectionLabel>Custom game name</SectionLabel>
      {premium ? (
        <Field
          placeholder="e.g. Jamie's Birthday Open"
          value={draft.options.gameName ?? ''}
          onChangeText={(t) => setOpt('gameName', t)}
          maxLength={40}
          hint="Shown on the scoreboard and shareable results."
        />
      ) : (
        <Banner icon="lock-closed" title="Name your tournament with Premium" body="Shown on the live scoreboard and share card." />
      )}

      {!premium && (
        <View style={{ marginTop: space.xl }}>
          <Button label="See Premium" icon="sparkles" variant="secondary" onPress={upsell} />
        </View>
      )}
      <T variant="small" color={colors.textFaint} style={{ marginTop: space.xl }}>
        The starting point is chosen on the next step, when you plan the route.
      </T>
    </Screen>
  );
}
