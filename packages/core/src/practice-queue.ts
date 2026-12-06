export interface PracticeTurn {
  /** Position in the session's shuffled question list. */
  index: number;
  reask: boolean;
  variant: number | null;
}

export function initialPracticeQueue(count: number): PracticeTurn[] {
  return Array.from({ length: count }, (_, index) => ({ index, reask: false, variant: null }));
}

/** Shuffle a copy using the session's random (or seeded) index selection. */
export function shufflePractice<T>(items: readonly T[], drawIndex: (limit: number) => number): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = drawIndex(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled;
}

/** Only an original turn can schedule a Re-ask, so any offered variant is unused. */
export function afterPracticeAnswer(
  queue: readonly PracticeTurn[],
  correct: boolean | null,
  variant: number | null,
): PracticeTurn[] {
  const [current, ...remaining] = queue;
  if (current && !correct && !current.reask)
    remaining.splice(2, 0, { index: current.index, reask: true, variant });
  return remaining;
}
