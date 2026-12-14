import type { Difficulty } from '../types';
import { hashString, mulberry32, shuffle } from './random';

/**
 * Premium challenge deck. None of these involve drinking more or faster —
 * they're social / silly tasks completed while at the venue.
 */
const DECK: Record<Difficulty, string[]> = {
  easy: [
    'Order using only "please" and "thank you" — and pointing.',
    'Take a group photo with the venue sign in the background.',
    'Compliment something about the venue to the staff.',
    'Everyone tells one fact nobody here knows about them.',
    'Use your non-dominant hand for everything at this hole.',
    'Find something lime green in the venue before you leave.',
    'No phones on the table until everyone has finished.',
    'Learn the name of someone working here.',
  ],
  medium: [
    'Speak only in questions until you finish this hole.',
    'Every sentence must rhyme with the one before it.',
    'Swap seats with a teammate every time someone laughs.',
    'Describe your drink like a sommelier — 30 seconds, no repeats.',
    'Hum a song; the group has to guess it within 3 tries.',
    'No saying anyone\'s name for the whole hole.',
    'Order in your best accent of the group\'s choosing.',
    'Tell the group a 60-second story that includes the word "flamingo".',
  ],
  hard: [
    'No first-person words ("I", "me", "my") for the entire hole.',
    'Every time you speak, start with "Ladies and gentlemen…".',
    'Walk to the next venue without stepping on any cracks — the group judges.',
    'Answer every question with another question. Fail once and it\'s gone.',
    'Narrate your own actions in the third person until you finish.',
    'Get a stranger to teach you a word in another language.',
    'Do the whole hole silently — gestures only.',
    'Invent and perform a 4-line poem about the previous venue.',
  ],
};

export function generateChallenges(holes: number, difficulty: Difficulty, seed: string): string[] {
  const rand = mulberry32(hashString(`${seed}:challenges:${difficulty}`));
  const pool = shuffle(DECK[difficulty], rand);
  return Array.from({ length: holes }, (_, i) => pool[i % pool.length]);
}

/** Stroke adjustment for completing or failing a challenge. Difficulty decides the stakes. */
export function challengeAdjustment(difficulty: Difficulty, done: boolean | null): number {
  if (done === null) return 0;
  switch (difficulty) {
    case 'easy':
      return done ? -1 : 0;
    case 'medium':
      return done ? -1 : 1;
    case 'hard':
      return done ? 0 : 2;
  }
}

export function challengeStakes(difficulty: Difficulty): string {
  switch (difficulty) {
    case 'easy':
      return 'Complete it for −1 sip. No penalty for skipping.';
    case 'medium':
      return 'Complete it for −1. Skip it and take +1.';
    case 'hard':
      return 'No bonus. Fail it and take +2.';
  }
}
