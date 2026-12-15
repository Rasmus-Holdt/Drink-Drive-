import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { challengeStakes } from '@/lib/game/challenges';
import { DIFFICULTY_INFO } from '@/lib/game/rules';
import { formatToPar, netScore, scoreName } from '@/lib/game/scoring';
import { colors, fonts, radius, space } from '@/lib/theme';
import type { GameSettings, Hole, Score, ScoreInput } from '@/lib/types';
import { haptic, IconButton, Row, T } from './ui';

type Draft = Pick<ScoreInput, 'penalties' | 'mulligan' | 'challengeDone'> & { strokes: number | null };

const draftOf = (s: Score | undefined): Draft => ({
  strokes: s?.strokes ?? null,
  penalties: s?.penalties ?? 0,
  mulligan: s?.mulligan ?? false,
  challengeDone: s?.challengeDone ?? null,
});

/**
 * Render with a `key` of hole + player only. Saved changes from elsewhere (e.g. the host edits the
 * score) are copied in whenever nothing is being saved here, so the pad keeps its layout.
 *
 * One-tap scoring: tapping a number saves immediately. Premium extras (challenge, hazards,
 * mulligan) re-save the same hole when changed. Saves are queued and the newest wins, so quick
 * taps can't overtake each other; a failed save rolls back to the last saved value.
 */
export function ScorePad({
  hole,
  settings,
  existing,
  mulliganAvailable,
  onSubmit,
  playerLabel,
}: {
  hole: Hole;
  settings: GameSettings;
  existing: Score | undefined;
  mulliganAvailable: boolean;
  onSubmit: (input: ScoreInput) => Promise<void>;
  playerLabel: string;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(existing));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const { strokes, penalties, mulligan, challengeDone } = draft;

  // Take in saved changes from elsewhere, but never while our own save is on its way.
  const [syncedAt, setSyncedAt] = useState(existing?.updatedAt);
  if (!saving && existing?.updatedAt !== syncedAt) {
    setSyncedAt(existing?.updatedAt);
    setDraft(draftOf(existing));
  }

  const latestSaved = useRef(existing);
  useEffect(() => {
    latestSaved.current = existing;
  }, [existing]);
  const pending = useRef<ScoreInput | null>(null);
  const running = useRef(false);

  const save = async (next: Partial<Draft>) => {
    const merged = { ...draft, ...next };
    setDraft(merged);
    if (!merged.strokes) return;
    pending.current = { ...merged, strokes: merged.strokes };
    setError(null);
    if (running.current) return;
    running.current = true;
    setSaving(true);
    try {
      while (pending.current) {
        const input = pending.current;
        pending.current = null;
        await onSubmit(input);
      }
      haptic('success');
    } catch (e) {
      pending.current = null;
      setDraft(draftOf(latestSaved.current));
      setError((e as Error).message);
      haptic('warning');
    } finally {
      running.current = false;
      setSaving(false);
    }
  };
  const needsSips = strokes === null;

  const cap = settings.options.scoreCap ? DIFFICULTY_INFO[settings.difficulty].cap(hole.par) : null;
  const baseMax = Math.min(cap ?? hole.par + 4, 12);
  const max = showMore ? 20 : Math.max(baseMax, strokes ?? 0);
  const numbers = Array.from({ length: max }, (_, i) => i + 1);

  const preview =
    strokes !== null
      ? netScore(
          {
            holeNumber: hole.number,
            userId: '',
            strokes,
            penalties,
            mulligan,
            challengeDone,
            enteredBy: '',
            updatedAt: '',
          },
          hole,
          settings,
        )
      : null;

  const o = settings.options;

  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
        <T variant="label">Sips · {playerLabel}</T>
        <Row gap={6} style={styles.status}>
          {saving ? (
            <ActivityIndicator size="small" color={colors.lime} />
          ) : existing ? (
            <>
              <Ionicons name="checkmark-circle" size={14} color={colors.lime} />
              <T variant="small" color={colors.lime}>
                Saved
              </T>
            </>
          ) : (
            <T variant="small" color={colors.textFaint}>
              Tap to save
            </T>
          )}
        </Row>
      </Row>

      <View style={styles.grid}>
        {numbers.map((n) => {
          const selected = strokes === n;
          const rel = n - hole.par;
          return (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`${n} sips, ${scoreName(rel, n)}`}
              accessibilityState={{ selected }}
              onPress={() => {
                haptic();
                void save({ strokes: n });
              }}
              style={[styles.num, n === hole.par && styles.numPar, selected && styles.numSelected]}
              testID={`score-${n}`}
            >
              <T style={[styles.numText, selected && { color: colors.onLime }]}>{n}</T>
              <T style={[styles.numLabel, selected && { color: colors.onLime }]} numberOfLines={1}>
                {Math.abs(rel) <= 2 ? scoreName(rel, n).replace('Hole in one', 'Ace') : ''}
              </T>
            </Pressable>
          );
        })}
        {!showMore && (
          <Pressable onPress={() => setShowMore(true)} style={[styles.num, { borderStyle: 'dashed' }]} accessibilityLabel="Show higher scores">
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      {o.challenges && hole.challenge && (
        <View style={styles.extra}>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">Challenge</T>
            <T variant="small">{challengeStakes(settings.difficulty)}</T>
          </View>
          <Row gap={6}>
            <Toggle
              label="Done"
              icon="checkmark"
              active={challengeDone === true}
              disabled={needsSips}
              onPress={() => {
                void save({ challengeDone: challengeDone === true ? null : true });
              }}
            />
            <Toggle
              label="Failed"
              icon="close"
              danger
              active={challengeDone === false}
              disabled={needsSips}
              onPress={() => {
                void save({ challengeDone: challengeDone === false ? null : false });
              }}
            />
          </Row>
        </View>
      )}

      {o.hazards && (
        <View style={styles.extra}>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">Hazards</T>
            <T variant="small">+1 sip each</T>
          </View>
          <Row gap={space.md}>
            <IconButton
              icon="remove"
              label="Remove hazard"
              size={36}
              disabled={needsSips}
              onPress={() => {
                void save({ penalties: Math.max(0, penalties - 1) });
              }}
            />
            <T style={{ fontFamily: fonts.mono, fontSize: 20, color: penalties ? colors.amber : colors.text, minWidth: 20, textAlign: 'center' }}>
              {penalties}
            </T>
            <IconButton
              icon="add"
              label="Add hazard"
              size={36}
              disabled={needsSips}
              onPress={() => {
                void save({ penalties: Math.min(10, penalties + 1) });
              }}
            />
          </Row>
        </View>
      )}

      {o.mulligans && (
        <View style={styles.extra}>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">Mulligan</T>
            <T variant="small">{mulligan || mulliganAvailable ? '−1 sip · one per game' : 'Already used this game'}</T>
          </View>
          <Toggle
            label={mulligan ? 'Used here' : 'Use'}
            icon="refresh"
            active={mulligan}
            disabled={needsSips || (!mulligan && !mulliganAvailable)}
            onPress={() => {
              void save({ mulligan: !mulligan });
            }}
          />
        </View>
      )}

      {/* Always there, so the first score doesn't push the page down. */}
      <Row style={styles.preview}>
        {preview ? (
          <>
            <T variant="small">Hole result</T>
            <Row gap={space.sm}>
              <T variant="bodyStrong">{scoreName(preview.toPar, strokes ?? undefined)}</T>
              <T style={{ fontFamily: fonts.mono, fontSize: 16, color: preview.toPar < 0 ? colors.lime : preview.toPar > 0 ? colors.amber : colors.text }}>
                {preview.net} ({formatToPar(preview.toPar)})
              </T>
              {preview.capped && <T variant="small" color={colors.amber}>capped</T>}
            </Row>
          </>
        ) : (
          <T variant="small" color={colors.textFaint} numberOfLines={2} style={{ flex: 1 }}>
            {(o.challenges && hole.challenge) || o.hazards || o.mulligans
              ? 'Pick sips to save. Challenge, hazards and mulligan save with them.'
              : 'Pick sips to see the hole result.'}
          </T>
        )}
      </Row>
      {error && (
        <T variant="small" color={colors.danger} style={{ marginTop: space.sm }}>
          {error}
        </T>
      )}
    </View>
  );
}

function Toggle({
  label,
  icon,
  active,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const fg = active ? (danger ? colors.text : colors.onLime) : colors.textMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={() => {
        haptic();
        onPress();
      }}
      style={[
        styles.toggle,
        active && { backgroundColor: danger ? colors.danger : colors.lime, borderColor: 'transparent' },
        disabled && { opacity: 0.35 },
      ]}
    >
      <Ionicons name={icon} size={14} color={fg} />
      <T variant="small" color={fg} style={{ fontFamily: fonts.bodyBold }}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  num: {
    width: '22.5%',
    flexGrow: 1,
    maxWidth: '25%',
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numPar: { borderColor: 'rgba(198,255,61,0.45)' },
  numSelected: { backgroundColor: colors.lime, borderColor: colors.lime },
  numText: { fontFamily: fonts.mono, fontSize: 24, color: colors.text, lineHeight: 28 },
  numLabel: { fontFamily: fonts.bodySemi, fontSize: 10, color: colors.textFaint, marginTop: 1 },
  extra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  status: { height: 20 },
  preview: {
    minHeight: 48,
    justifyContent: 'space-between',
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.bgRaised,
  },
});
