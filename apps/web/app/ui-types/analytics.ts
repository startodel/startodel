import type { VerifiedPracticeProgress } from "@startodel/core";
import type { LinkTarget } from "./nav";

/** The headline numbers of a Track for its author. */
export interface LearnerCounts {
  learners: number;
  started: number;
  active7: number;
  active30: number;
  /** Learners who have read every Lesson. */
  completed: number;
}
/** Optional differences in learner counts from the previous period. */
export type LearnerChange = Partial<
  Record<"started" | "active7" | "active30" | "completion", number>
>;

export interface FunnelStep {
  id: string;
  title: string;
  /** How many learners reached this step. */
  learners: number;
  to?: LinkTarget;
}

/** Why a Lesson or a Topic counts as a weak spot. `dropoff` and `accuracy` are shares from 0 to 1. */
export interface DropOffSignal {
  type: "dropoff" | "accuracy" | "comments" | "dontknow" | "confident-wrong";
  value: number;
}
export interface DropOffItem {
  id: string;
  /** Ordinals from 1. Without `lesson` the weak spot is the whole Topic. */
  ref: { topic: number; lesson?: number };
  title: string;
  to?: LinkTarget;
  signals: DropOffSignal[];
  /** One plain sentence that reads the signals. */
  reading: string;
}

export interface MasteryTopic {
  id: string;
  title: string;
  /** Learners at each Mastery level, 0 to 4. */
  counts: number[];
  median: number;
  /** Shares from 0 to 1. Null where the Topic has no Quiz or no Exercise. */
  quizAccuracy: number | null;
  exerciseCompletion: number | null;
  practice: VerifiedPracticeProgress;
  to?: LinkTarget;
}

export interface CohortLearner {
  id: string;
  handle: string;
  avatarUrl?: string | null;
  /** Lessons read, out of `lessons`. */
  read: number;
  lessons: number;
  /** The median Mastery level over the Topics of the Track. */
  mastery: number | null;
  revokedAt?: string | null;
  leftAt?: string | null;
  lastActiveAt: string | null;
  to?: LinkTarget;
}

/** A share from 0 to 1 as a whole percent in the active locale. */
export function usePercent() {
  const { n } = useI18n();
  return (share: number) => n(Math.round(share * 100)) + "%";
}

type AuthorData = ReturnType<typeof import("@startodel/db").forUser>;
export type TrackAnalytics = NonNullable<Awaited<ReturnType<AuthorData["getTrackAnalytics"]>>>;
export type LearnerAnalytics = NonNullable<Awaited<ReturnType<AuthorData["getLearnerAnalytics"]>>>;
