import type { Hole, StartArea } from '@/lib/types';

export interface GameMapProps {
  start: StartArea | null;
  holes: Hole[];
  /** Highlights this hole and the leg leading to it. */
  currentHole?: number;
  height?: number;
  onSelectHole?: (number: number) => void;
  /** Shown before a route exists (e.g. while choosing the start). */
  emptyLabel?: string;
}
