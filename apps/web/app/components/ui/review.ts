import type { Verdict } from "@startodel/core";

/** A ReviewItem with the Topic it schedules. */
export interface ReviewRow {
  topicId: string;
  title: string;
  level: number;
  box: number;
  dueAt: string;
  lastResult: Verdict | null;
  reason: string | null;
  practiceCorrect: number | null;
  practiceTotal: number | null;
  hasQuiz: boolean;
}

/** The Owner's ReviewItems: those due now and those due within a week. */
export interface ReviewQueue {
  due: ReviewRow[];
  upcoming: ReviewRow[];
}
