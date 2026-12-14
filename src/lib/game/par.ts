import type { Difficulty } from '../types';
import { hashString, mulberry32 } from './random';

/**
 * Weighted par distributions per difficulty. Par is the number of sips you get to finish the
 * drink, so a HIGHER par is EASIER (more sips, no rush) and a lower par is harder. The minimum is
 * 2 on purpose: no difficulty ever expects anyone to down a drink in one.
 */
const PAR_WEIGHTS: Record<Difficulty, [par: number, weight: number][]> = {
  easy: [
    [4, 0.3],
    [5, 0.45],
    [6, 0.25],
  ],
  medium: [
    [3, 0.35],
    [4, 0.45],
    [5, 0.2],
  ],
  hard: [
    [2, 0.6],
    [3, 0.4],
  ],
};

export function expectedPar(difficulty: Difficulty): number {
  return PAR_WEIGHTS[difficulty].reduce((sum, [par, w]) => sum + par * w, 0);
}

/**
 * Generates one par per hole. Pars are drawn from the difficulty's distribution and then
 * nudged so the course total lands within ±1 of the expected total — every course of a
 * given difficulty and length is comparable, but no two feel identical.
 */
export function generatePars(holes: number, difficulty: Difficulty, seed: string): number[] {
  const rand = mulberry32(hashString(`${seed}:${difficulty}:${holes}`));
  const table = PAR_WEIGHTS[difficulty];
  const min = table[0][0];
  const max = table[table.length - 1][0];

  const draw = () => {
    let r = rand();
    for (const [par, w] of table) {
      if ((r -= w) <= 0) return par;
    }
    return table[table.length - 1][0];
  };

  const pars = Array.from({ length: holes }, draw);
  const target = Math.round(expectedPar(difficulty) * holes);
  let total = pars.reduce((a, b) => a + b, 0);

  let guard = 0;
  while (Math.abs(total - target) > 1 && guard++ < 200) {
    const i = Math.floor(rand() * holes);
    if (total > target && pars[i] > min) {
      pars[i]--;
      total--;
    } else if (total < target && pars[i] < max) {
      pars[i]++;
      total++;
    }
  }
  return pars;
}
