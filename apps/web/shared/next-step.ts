export function primaryReviewCount(total: number, secondaryReview: { count: number } | null) {
  return total - (secondaryReview?.count ?? 0);
}

/** The primary Next Step presented in the Lesson's Reading Language. */
export type LessonNextStep =
  | { kind: "study"; lessonId: string; title: string; trackSlug: string }
  | { kind: "review"; title: string; href: string }
  | { kind: "awaiting_author"; title: string; trackSlug: string }
  | { kind: "grill"; id: string; title: string }
  | { kind: "first-track" | "onboarding" | "plan" };
