import { z } from "zod";

export const DEFAULT_GRILL_SIZE = 15;
export const LEVEL_ONE_PRACTICE_RETRY_DAYS = 1;
export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 16, 35] as const;
export const MASTERY_LABELS = ["don't know", "read", "apply", "explain", "internals"] as const;

const scale = z.literal([0, 1, 2, 3, 4]);
export const MasteryLevel = scale;
export type MasteryLevel = z.infer<typeof MasteryLevel>;
export const Verdict = z.enum(["strong", "partial", "weak"]);
export type Verdict = z.infer<typeof Verdict>;
export const MAX_EXERCISE_ANSWER_LENGTH = 10_000;
export const ExerciseAnswer = z.string().max(MAX_EXERCISE_ANSWER_LENGTH).regex(/\S/);
export const MAX_EXERCISE_REVIEW_NOTE_LENGTH = 5000;
export const ExerciseReviewNote = z.string().max(MAX_EXERCISE_REVIEW_NOTE_LENGTH).nullable();
export const ExerciseSubmissionId = z.uuid();
export class ExerciseClosed extends RangeError {
  constructor() {
    super("This Exercise is closed. Reopen it read-only.");
  }
}

export class ExerciseSubmissionConflict extends RangeError {
  constructor() {
    super("submissionId already used for a different Lesson, Block or Step.");
  }
}
export type ExerciseVersionStatus = "current" | "outdated" | "unknown";
export const ExerciseAssessment = z.enum(["got-it", "partly", "not-yet"]);
export type ExerciseAssessment = z.infer<typeof ExerciseAssessment>;
export const ExerciseAssessmentMethod = z.enum(["self", "agent_review", "test_execution"]);
export type ExerciseAssessmentMethod = z.infer<typeof ExerciseAssessmentMethod>;
export const AnswerSource = z.enum(["ui", "mcp"]);
export type AnswerSource = z.infer<typeof AnswerSource>;
export const ReviewSchedule = z.object({ box: scale, dueAt: z.date() });
export type ReviewSchedule = z.infer<typeof ReviewSchedule>;

function afterDays(now: Date, days: number) {
  return new Date(now.getTime() + days * 86_400_000);
}

export function scheduleReview(
  previous: { box: number } | null,
  result: Verdict,
  now: Date,
  practiceMastery?: MasteryLevel,
): ReviewSchedule {
  const current = scale.parse(previous?.box ?? 0);
  let box = current;
  if (result === "strong") box = scale.parse(Math.min(current + 1, 4));
  if (result === "weak") box = 0;
  const days =
    practiceMastery === 1 && result !== "strong"
      ? LEVEL_ONE_PRACTICE_RETRY_DAYS
      : REVIEW_INTERVAL_DAYS[box];
  return { box, dueAt: afterDays(now, days) };
}

export const PracticeLevel = scale;
export type PracticeLevel = z.infer<typeof PracticeLevel>;
export type PracticeEvent =
  | "defer"
  | "solution"
  | { assessment: ExerciseAssessment; solutionViewed?: boolean };

export function schedulePractice(
  previous: ReviewSchedule | null,
  event: PracticeEvent,
  now: Date,
): ReviewSchedule {
  if (event === "defer") return previous ?? { box: 0, dueAt: now };
  if (event === "solution") {
    const dueAt = afterDays(now, REVIEW_INTERVAL_DAYS[0]);
    return previous && previous.dueAt <= dueAt ? previous : { box: previous?.box ?? 0, dueAt };
  }
  const next = scheduleReview(previous, event.assessment === "got-it" ? "strong" : "weak", now);
  return event.solutionViewed
    ? { box: next.box, dueAt: afterDays(now, REVIEW_INTERVAL_DAYS[0]) }
    : next;
}

export const QUIZ_PASS_NUMERATOR = 4;
export const QUIZ_PASS_DENOMINATOR = 5;

export function quizAttemptPassed(correct: number, total: number): boolean {
  return (
    Number.isInteger(correct) &&
    Number.isInteger(total) &&
    total > 0 &&
    correct <= total &&
    correct * QUIZ_PASS_DENOMINATOR >= total * QUIZ_PASS_NUMERATOR
  );
}

/** The highest level supported by the Topic's current reading and Quiz evidence. */
export function lessonMastery(lessons: number, read: number, quizzes: number, passed: number) {
  if (quizzes > 0 && passed === quizzes) return 2;
  if (lessons > 0 && read === lessons) return 1;
  return 0;
}

export function practiceVerdict(correct: number, total: number, unknown = 0): Verdict {
  if (
    !Number.isInteger(total) ||
    !Number.isInteger(correct) ||
    total < 1 ||
    correct < 0 ||
    !Number.isInteger(unknown) ||
    unknown < 0 ||
    correct > total - unknown
  )
    throw new RangeError("Expected a score for a nonempty Practice Quiz");
  if (correct === total) return "strong";
  const chosen = total - unknown;
  if (correct === chosen) return "partial";
  return correct * 2 >= chosen ? "partial" : "weak";
}

export const DEFAULT_TIME_ZONE = "UTC";
const MAX_TIME_ZONE_LENGTH = 80;

/** Accept an IANA time zone, or fall back to UTC when the value is missing or invalid. */
export function resolveTimeZone(value: string | null | undefined): string {
  const timeZone = value?.trim();
  if (!timeZone || timeZone.length > MAX_TIME_ZONE_LENGTH) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format();
    return timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** The calendar date of `at` in `timeZone`, as YYYY-MM-DD. */
export function calendarDay(at: Date, timeZone: string): string {
  const zone = resolveTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)!.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function addUtcDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year!, month! - 1, date! + days));
  return next.toISOString().slice(0, 10);
}

/** The first instant whose calendar date in `timeZone` is `day` (YYYY-MM-DD). */
export function startOfCalendarDay(day: string, timeZone: string): Date {
  const zone = resolveTimeZone(timeZone);
  const utcMidnight = Date.parse(`${day}T00:00:00Z`);
  let lo = utcMidnight - 14 * 36e5;
  let hi = utcMidnight + 14 * 36e5;
  while (calendarDay(new Date(lo), zone) >= day) lo -= 36e5;
  while (calendarDay(new Date(hi), zone) < day) hi += 36e5;
  while (lo + 1 < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (calendarDay(new Date(mid), zone) >= day) hi = mid;
    else lo = mid;
  }
  return new Date(hi);
}

/** Exclusive upper bound of the local calendar day `daysAhead` after `at`. */
export function startOfNextLocalDay(at: Date, timeZone: string, daysAhead = 0): Date {
  const zone = resolveTimeZone(timeZone);
  const nextDay = addUtcDays(calendarDay(at, zone), daysAhead + 1);
  return startOfCalendarDay(nextDay, zone);
}

/** True when `dueAt` falls on or before the local calendar date of `now`. */
export function isReviewDue(dueAt: Date, now: Date, timeZone: string): boolean {
  return dueAt < startOfNextLocalDay(now, timeZone);
}
