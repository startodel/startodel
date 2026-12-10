export function primaryReviewCount(total: number, secondaryReview: { count: number } | null) {
  return total - (secondaryReview?.count ?? 0);
}

/** The reader's primary destination in the Lesson's Reading Language. */
export type LessonNextStep =
  | { kind: "study"; lessonId: string; title: string }
  | { kind: "awaiting_author"; title?: string }
  | { kind: "plan" };
