import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { challengeStakes } from '@/lib/game/challenges';
import { DIFFICULTY_INFO } from '@/lib/game/rules';
import { formatToPar, netScore, scoreName } from '@/lib/game/scoring';
import { colors, fonts, radius, space } from '@/lib/theme';
import type { GameSettings, Hole, Score, ScoreInput } from '@/lib/types';
import { haptic, IconButton, Row, T } from './ui';

/**
 * Render with a `key` that changes with hole, player and the saved score's updatedAt so the pad
 * resets whenever the score changes elsewhere (e.g. the host edits it).
 *
 * One-tap scoring: tapping a number saves immediately. Premium extras (challenge, hazards,
 * mulligan) re-save the same hole when changed.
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
  const [strokes, setStrokes] = useState<number | null>(existing?.strokes ?? null);
  const [penalties, setPenalties] = useState(existing?.penalties ?? 0);
  const [mulligan, setMulligan] = useState(existing?.mulligan ?? false);
  const [challengeDone, setChallengeDone] = useState<boolean | null>(existing?.challengeDone ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);

  const save = async (next: Partial<ScoreInput>) => {
    const input: ScoreInput = {
      strokes: next.strokes ?? strokes ?? 0,
      penalties: next.penalties ?? penalties,
      mulligan: next.mulligan ?? mulligan,
      challengeDone: next.challengeDone !== undefined ? next.challengeDone : challengeDone,
    };
    if (!input.strokes) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(input);
      haptic('success');
    } catch (e) {
      setError((e as Error).message);
      haptic('warning');
    } finally {
      setSaving(false);
    }
  };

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
        <Row gap={6}>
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
                setStrokes(n);
                save({ strokes: n });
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
              onPress={() => {
                const v = challengeDone === true ? null : true;
                setChallengeDone(v);
                save({ challengeDone: v });
              }}
            />
            <Toggle
              label="Failed"
              icon="close"
              danger
              active={challengeDone === false}
              onPress={() => {
                const v = challengeDone === false ? null : false;
                setChallengeDone(v);
                save({ challengeDone: v });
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
              onPress={() => {
                const v = Math.max(0, penalties - 1);
                setPenalties(v);
                save({ penalties: v });
              }}
            />
            <T style={{ fontFamily: fonts.mono, fontSize: 20, color: penalties ? colors.amber : colors.text, minWidth: 20, textAlign: 'center' }}>
              {penalties}
            </T>
            <IconButton
              icon="add"
              label="Add hazard"
              size={36}
              onPress={() => {
                const v = Math.min(10, penalties + 1);
                setPenalties(v);
                save({ penalties: v });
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
            disabled={!mulligan && !mulliganAvailable}
            onPress={() => {
              const v = !mulligan;
              setMulligan(v);
              save({ mulligan: v });
            }}
          />
        </View>
      )}

      {preview && (
        <Row style={styles.preview}>
          <T variant="small">Hole result</T>
          <Row gap={space.sm}>
            <T variant="bodyStrong">{scoreName(preview.toPar, strokes ?? undefined)}</T>
            <T style={{ fontFamily: fonts.mono, fontSize: 16, color: preview.toPar < 0 ? colors.lime : preview.toPar > 0 ? colors.amber : colors.text }}>
              {preview.net} ({formatToPar(preview.toPar)})
            </T>
            {preview.capped && <T variant="small" color={colors.amber}>capped</T>}
          </Row>
        </Row>
      )}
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
  preview: {
    justifyContent: 'space-between',
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.bgRaised,
  },
});
