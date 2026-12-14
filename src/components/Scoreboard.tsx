import { ScrollView, StyleSheet, View } from 'react-native';

import { formatToPar, type Standing } from '@/lib/game/scoring';
import { colors, fonts, radius, space } from '@/lib/theme';
import type { Hole } from '@/lib/types';
import { Avatar, Row, T } from './ui';

const toParColor = (n: number, played: boolean) =>
  !played ? colors.textFaint : n < 0 ? colors.lime : n === 0 ? colors.text : n <= 2 ? colors.amber : colors.danger;

export function Leaderboard({
  standings,
  meId,
  totalHoles,
  compact,
  limit,
}: {
  standings: Standing[];
  meId?: string;
  totalHoles: number;
  compact?: boolean;
  limit?: number;
}) {
  let rows = standings;
  if (limit && standings.length > limit) {
    rows = standings.slice(0, limit);
    const me = standings.find((s) => s.player.userId === meId);
    if (me && !rows.includes(me)) rows = [...rows.slice(0, limit - 1), me];
  }
  return (
    <View style={styles.board}>
      {rows.map((s, i) => {
        const me = s.player.userId === meId;
        const leader = s.rank === 1 && s.thru > 0;
        return (
          <View key={s.player.userId} style={[styles.row, i > 0 && styles.rowBorder, me && styles.rowMe]}>
            <View style={styles.rank}>
              <T style={{ fontFamily: fonts.mono, fontSize: compact ? 14 : 16, color: leader ? colors.lime : colors.textMuted }}>
                {s.thru === 0 ? '–' : `${s.tied ? 'T' : ''}${s.rank}`}
              </T>
            </View>
            <Avatar name={s.player.displayName} color={s.player.avatarColor} uri={s.player.avatarUrl} size={compact ? 30 : 36} />
            <View style={{ flex: 1, gap: 1 }}>
              <T variant="bodyStrong" numberOfLines={1}>
                {s.player.displayName}
                {me ? <T variant="small"> · you</T> : null}
              </T>
              <T variant="small" color={colors.textFaint}>
                {s.thru === totalHoles ? 'Finished' : `Thru ${s.thru}`} · {s.total} {s.total === 1 ? 'sip' : 'sips'}
              </T>
            </View>
            <T
              style={{
                fontFamily: fonts.mono,
                fontSize: compact ? 20 : 26,
                color: toParColor(s.toPar, s.thru > 0),
                minWidth: 48,
                textAlign: 'right',
              }}
              accessibilityLabel={`${s.thru ? formatToPar(s.toPar) : 'no score'} relative to par`}
            >
              {s.thru ? formatToPar(s.toPar) : '–'}
            </T>
          </View>
        );
      })}
    </View>
  );
}

/** Classic golf scorecard grid: birdies circled in lime, bogeys boxed. */
export function Scorecard({ standings, holes, currentHole }: { standings: Standing[]; holes: Hole[]; currentHole?: number }) {
  const cell = 34;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.cardWrap}>
      <View style={{ padding: space.md }}>
        <Row gap={0}>
          <View style={{ width: 92 }}>
            <T variant="label">Hole</T>
          </View>
          {holes.map((h) => (
            <View key={h.number} style={[styles.cell, { width: cell }]}>
              <T style={{ fontFamily: fonts.mono, fontSize: 12, color: h.number === currentHole ? colors.lime : colors.textMuted }}>{h.number}</T>
            </View>
          ))}
          <View style={[styles.cell, { width: 46 }]}>
            <T variant="label">Tot</T>
          </View>
        </Row>
        <Row gap={0} style={{ marginTop: 4, marginBottom: 6 }}>
          <View style={{ width: 92 }}>
            <T variant="small">Par</T>
          </View>
          {holes.map((h) => (
            <View key={h.number} style={[styles.cell, { width: cell }]}>
              <T style={{ fontFamily: fonts.monoRegular, fontSize: 12, color: colors.textMuted }}>{h.par}</T>
            </View>
          ))}
          <View style={[styles.cell, { width: 46 }]}>
            <T style={{ fontFamily: fonts.monoRegular, fontSize: 12, color: colors.textMuted }}>{holes.reduce((a, h) => a + h.par, 0)}</T>
          </View>
        </Row>
        {standings.map((s) => (
          <Row key={s.player.userId} gap={0} style={styles.cardRow}>
            <View style={{ width: 92, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.player.avatarColor }} />
              <T variant="small" color={colors.text} numberOfLines={1} style={{ flex: 1 }}>
                {s.player.displayName}
              </T>
            </View>
            {holes.map((h) => {
              const r = s.holes.find((x) => x.holeNumber === h.number);
              const shape =
                !r || r.missing ? null : r.toPar <= -1 ? styles.birdie : r.toPar >= 1 ? styles.bogey : null;
              return (
                <View key={h.number} style={[styles.cell, { width: cell }]}>
                  <View style={[styles.mark, shape, r && r.toPar <= -2 && styles.eagle, r && r.toPar >= 2 && styles.double]}>
                    <T style={{ fontFamily: fonts.mono, fontSize: 13, color: r?.missing ? colors.danger : r ? colors.text : colors.textFaint }}>
                      {r ? r.net : '·'}
                    </T>
                  </View>
                </View>
              );
            })}
            <View style={[styles.cell, { width: 46 }]}>
              <T style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.text }}>{s.total || '–'}</T>
            </View>
          </Row>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  board: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 10 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowMe: { backgroundColor: 'rgba(198,255,61,0.05)' },
  rank: { width: 28, alignItems: 'center' },
  cardWrap: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardRow: { paddingVertical: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  cell: { alignItems: 'center', justifyContent: 'center', height: 30 },
  mark: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  birdie: { borderRadius: 13, borderWidth: 1.5, borderColor: colors.lime },
  eagle: { borderWidth: 3 },
  bogey: { borderRadius: 4, borderWidth: 1.5, borderColor: colors.amber },
  double: { borderColor: colors.danger },
});
