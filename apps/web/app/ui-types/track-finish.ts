/** Open optional Exercises. Solved and solved-with-help are closed and do not gate reading. */
export function openExerciseCount(exercises?: readonly { outcome: string }[]) {
  return exercises?.filter((exercise) => exercise.outcome === "not-started").length ?? 0;
}
