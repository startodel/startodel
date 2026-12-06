export interface QuizTurn {
  /** Position in the session's question list. */
  index: number;
  reask: boolean;
  variant: number | null;
}

export function initialQuizQueue(count: number): QuizTurn[] {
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
export function afterQuizAnswer(
  mode: "lesson" | "practice",
  queue: readonly QuizTurn[],
  correct: boolean | null,
  variant: number | null,
): QuizTurn[] {
  const [current, ...remaining] = queue;
  if (mode === "practice" && current && !correct && !current.reask)
    remaining.splice(2, 0, { index: current.index, reask: true, variant });
  return remaining;
}
