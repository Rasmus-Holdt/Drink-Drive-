import type { GameSettings, Hole, Player, Score } from '../types';
import { challengeAdjustment } from './challenges';
import { DIFFICULTY_INFO } from './rules';

export interface HoleResult {
  holeNumber: number;
  par: number;
  raw: number;
  net: number;
  toPar: number;
  capped: boolean;
  /** True when the player never scored this hole (final results count it as the hole maximum). */
  missing: boolean;
  score: Score;
}

export interface Standing {
  player: Player;
  rank: number;
  tied: boolean;
  total: number;
  toPar: number;
  thru: number;
  holes: HoleResult[];
  mulliganUsed: boolean;
}

/** Net strokes for one hole after penalties, challenge result, mulligan and cap. */
export function netScore(score: Score, hole: Hole, settings: GameSettings): HoleResult {
  const adj =
    (settings.options.hazards ? score.penalties : 0) +
    (settings.options.challenges ? challengeAdjustment(settings.difficulty, score.challengeDone) : 0) -
    (settings.options.mulligans && score.mulligan ? 1 : 0);
  const raw = Math.max(1, score.strokes + adj);
  const cap = settings.options.scoreCap ? DIFFICULTY_INFO[settings.difficulty].cap(hole.par) : null;
  const net = cap !== null ? Math.min(raw, cap) : raw;
  return {
    holeNumber: hole.number,
    par: hole.par,
    raw,
    net,
    toPar: net - hole.par,
    capped: cap !== null && raw > cap,
    missing: false,
    score,
  };
}

/** The most a hole can cost by the rules: the cap when it's on, otherwise double par. */
export function holeMaximum(hole: Hole, settings: GameSettings): number {
  return (settings.options.scoreCap ? DIFFICULTY_INFO[settings.difficulty].cap(hole.par) : null) ?? hole.par * 2;
}

/** Golf ordering: lowest relative-to-par first, then fewer strokes, then more holes played. */
export function computeStandings(
  players: Player[],
  holes: Hole[],
  scores: Score[],
  settings: GameSettings,
  /** Final results: holes a player never scored count as the hole maximum, so skipping can't win. */
  opts: { fillMissing?: boolean; throughHole?: number } = {},
): Standing[] {
  const holeByNumber = new Map(holes.map((h) => [h.number, h]));
  // Worst net score anyone actually took on each hole: an unscored hole never costs less than
  // that, so skipping can't beat playing even when the score cap is off.
  const worstNet = new Map<number, number>();
  if (opts.fillMissing) {
    for (const s of scores) {
      const hole = holeByNumber.get(s.holeNumber);
      if (!hole || !players.some((p) => p.userId === s.userId)) continue;
      const net = netScore(s, hole, settings).net;
      worstNet.set(hole.number, Math.max(worstNet.get(hole.number) ?? 0, net));
    }
  }
  const rows = players.map((player) => {
    const results: HoleResult[] = [];
    for (const s of scores) {
      if (s.userId !== player.userId) continue;
      const hole = holeByNumber.get(s.holeNumber);
      if (hole) results.push(netScore(s, hole, settings));
    }
    if (opts.fillMissing) {
      for (const hole of holes) {
        if (opts.throughHole !== undefined && hole.number > opts.throughHole) continue;
        if (results.some((r) => r.holeNumber === hole.number)) continue;
        const max = Math.max(holeMaximum(hole, settings), worstNet.get(hole.number) ?? 0);
        results.push({
          holeNumber: hole.number,
          par: hole.par,
          raw: max,
          net: max,
          toPar: max - hole.par,
          capped: false,
          missing: true,
          score: {
            holeNumber: hole.number,
            userId: player.userId,
            strokes: max,
            penalties: 0,
            mulligan: false,
            challengeDone: null,
            enteredBy: '',
            updatedAt: '',
          },
        });
      }
    }
    results.sort((a, b) => a.holeNumber - b.holeNumber);
    return {
      player,
      holes: results,
      total: results.reduce((a, r) => a + r.net, 0),
      toPar: results.reduce((a, r) => a + r.toPar, 0),
      thru: results.filter((r) => !r.missing).length,
      mulliganUsed: results.some((r) => r.score.mulligan),
    };
  });

  rows.sort(
    (a, b) =>
      (a.thru === 0 ? 1 : 0) - (b.thru === 0 ? 1 : 0) ||
      a.toPar - b.toPar ||
      a.total - b.total ||
      b.thru - a.thru ||
      a.player.displayName.localeCompare(b.player.displayName),
  );

  const key = (r: (typeof rows)[number]) => `${r.thru === 0}|${r.toPar}|${r.total}|${r.thru}`;
  // Note: with fillMissing, toPar/total already include penalties for unscored holes.
  return rows.map((row, i) => {
    let rank = i + 1;
    let j = i;
    while (j > 0 && key(rows[j - 1]) === key(row)) j--;
    rank = j + 1;
    const tied = rows.some((other, k) => k !== i && key(other) === key(row));
    return { ...row, rank, tied };
  });
}

export function formatToPar(n: number): string {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `${n}`;
}

/** `rawStrokes` is what the player actually took — a net 1 from bonuses is not a hole in one. */
export function scoreName(toPar: number, rawStrokes?: number): string {
  if (rawStrokes === 1) return 'Hole in one';
  if (toPar <= -3) return 'Albatross';
  if (toPar === -2) return 'Eagle';
  if (toPar === -1) return 'Birdie';
  if (toPar === 0) return 'Par';
  if (toPar === 1) return 'Bogey';
  if (toPar === 2) return 'Double';
  return `+${toPar}`;
}

export function holeIsComplete(holeNumber: number, players: Player[], scores: Score[]): boolean {
  return players.every((p) => scores.some((s) => s.holeNumber === holeNumber && s.userId === p.userId));
}

export function formatDuration(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m.toString().padStart(2, '0')}m` : `${m} min`;
}

export interface AdvancedStats {
  birdiesOrBetter: number;
  pars: number;
  bogeys: number;
  worse: number;
  bestHole: HoleResult | null;
  worstHole: HoleResult | null;
  avgVsPar: number;
  hazards: number;
  challengesDone: number;
  challengesTotal: number;
  /** Longest streak of holes at par or better. */
  bestStreak: number;
}

export function advancedStats(standing: Standing): AdvancedStats {
  const h = standing.holes.filter((r) => !r.missing);
  let streak = 0;
  let bestStreak = 0;
  for (const r of h) {
    streak = r.toPar <= 0 ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
  }
  const sorted = [...h].sort((a, b) => a.toPar - b.toPar || a.holeNumber - b.holeNumber);
  return {
    birdiesOrBetter: h.filter((r) => r.toPar < 0).length,
    pars: h.filter((r) => r.toPar === 0).length,
    bogeys: h.filter((r) => r.toPar === 1).length,
    worse: h.filter((r) => r.toPar > 1).length,
    bestHole: sorted[0] ?? null,
    worstHole: sorted[sorted.length - 1] ?? null,
    avgVsPar: h.length ? h.reduce((a, r) => a + r.toPar, 0) / h.length : 0,
    hazards: h.reduce((a, r) => a + r.score.penalties, 0),
    challengesDone: h.filter((r) => r.score.challengeDone === true).length,
    challengesTotal: h.filter((r) => r.score.challengeDone !== null).length,
    bestStreak,
  };
}
