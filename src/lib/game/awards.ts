import type { GameSettings, Hole, Player, Score } from '../types';
import { computeStandings, type Standing } from './scoring';

export type AwardId = 'sniper' | 'on_fire' | 'clutch' | 'comeback' | 'challenge_boss' | 'hazard_magnet' | 'wooden_spoon';

export interface Award {
  id: AwardId;
  /** Ionicons name. */
  icon: 'locate' | 'flame' | 'stopwatch' | 'trending-up' | 'flash' | 'warning' | 'restaurant';
  title: string;
  winners: Player[];
  detail: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Players with the highest value, if it reaches `min` and at most two people share it. */
function best(rows: [Standing, number][], min: number): { winners: Player[]; value: number } | null {
  const value = Math.max(...rows.map(([, v]) => v));
  if (!Number.isFinite(value) || value < min) return null;
  const winners = rows.filter(([, v]) => v === value).map(([s]) => s.player);
  return winners.length <= 2 ? { winners, value } : null;
}

/**
 * End-of-game trophies for bragging rights. All of them are about how you played the course
 * (scores, streaks, challenges), never about how much anyone drank.
 */
export function computeAwards(players: Player[], holes: Hole[], scores: Score[], settings: GameSettings): Award[] {
  const final = computeStandings(players, holes, scores, settings, { fillMissing: true }).filter((s) => s.thru > 0);
  if (final.length < 2 || holes.length === 0) return [];
  const played = (s: Standing) => s.holes.filter((r) => !r.missing);
  const awards: Award[] = [];

  const sniper = best(final.map((s) => [s, played(s).filter((r) => r.toPar < 0).length]), 1);
  if (sniper)
    awards.push({ id: 'sniper', icon: 'locate', title: 'Sniper', winners: sniper.winners, detail: `${plural(sniper.value, 'birdie')} or better` });

  const streak = (s: Standing) => {
    let run = 0;
    let top = 0;
    for (const r of [...s.holes].sort((a, b) => a.holeNumber - b.holeNumber)) {
      run = !r.missing && r.toPar <= 0 ? run + 1 : 0;
      top = Math.max(top, run);
    }
    return top;
  };
  const fire = best(final.map((s) => [s, streak(s)]), 3);
  if (fire)
    awards.push({ id: 'on_fire', icon: 'flame', title: 'On Fire', winners: fire.winners, detail: `${fire.value} holes in a row at par or better` });

  const last = Math.max(...holes.map((h) => h.number));
  const lastHole = final
    .map((s) => [s, s.holes.find((r) => r.holeNumber === last && !r.missing)] as const)
    .filter((x): x is readonly [Standing, NonNullable<(typeof x)[1]>] => Boolean(x[1]));
  if (lastHole.length >= 2) {
    const low = Math.min(...lastHole.map(([, r]) => r.toPar));
    const who = lastHole.filter(([, r]) => r.toPar === low);
    if (who.length === 1 && low <= 0)
      awards.push({ id: 'clutch', icon: 'stopwatch', title: 'Clutch', winners: [who[0][0].player], detail: `Best score on the final hole` });
  }

  if (holes.length >= 4) {
    const half = Math.floor(holes.length / 2);
    const mid = computeStandings(
      players,
      holes.filter((h) => h.number <= half),
      scores.filter((x) => x.holeNumber <= half),
      settings,
      { fillMissing: true },
    );
    const midRank = new Map(mid.map((s) => [s.player.userId, s.rank]));
    const climb = best(final.map((s) => [s, (midRank.get(s.player.userId) ?? s.rank) - s.rank]), 2);
    if (climb)
      awards.push({ id: 'comeback', icon: 'trending-up', title: 'Comeback', winners: climb.winners, detail: `Climbed ${plural(climb.value, 'place')} after the turn` });
  }

  if (settings.options.challenges) {
    const boss = best(final.map((s) => [s, played(s).filter((r) => r.score.challengeDone === true).length]), 2);
    if (boss)
      awards.push({ id: 'challenge_boss', icon: 'flash', title: 'Challenge Boss', winners: boss.winners, detail: `${plural(boss.value, 'challenge')} completed` });
  }

  if (settings.options.hazards) {
    const magnet = best(final.map((s) => [s, played(s).reduce((a, r) => a + r.score.penalties, 0)]), 2);
    if (magnet)
      awards.push({ id: 'hazard_magnet', icon: 'warning', title: 'Hazard Magnet', winners: magnet.winners, detail: `${plural(magnet.value, 'hazard')}. Respect.` });
  }

  const bottom = final[final.length - 1];
  if (final.length >= 3 && bottom.rank > 1 && !bottom.tied)
    awards.push({ id: 'wooden_spoon', icon: 'restaurant', title: 'Wooden Spoon', winners: [bottom.player], detail: "There's always the rematch" });

  return awards;
}
