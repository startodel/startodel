export interface PracticeTurn {
  /** Position in the session's shuffled question list. */
  index: number;
  reask: boolean;
  variant: number | null;
}

export function initialPracticeQueue(count: number): PracticeTurn[] {
  return Array.from({ length: count }, (_, index) => ({ index, reask: false, variant: null }));
}

/** Variant indices arrive in preference order. Only original turns can schedule a Re-ask. */
export function afterPracticeAnswer(
  queue: readonly PracticeTurn[],
  correct: boolean,
  variants: readonly number[],
): PracticeTurn[] {
  const [current, ...remaining] = queue;
  if (current && !correct && !current.reask)
    remaining.splice(2, 0, { index: current.index, reask: true, variant: variants[0] ?? null });
  return remaining;
}
