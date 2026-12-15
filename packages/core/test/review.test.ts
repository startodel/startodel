import { expect, test } from "vite-plus/test";
import {
  calendarDay,
  startOfNextLocalDay,
  isReviewDue,
  lessonMastery,
  practiceVerdict,
  quizAttemptPassed,
  resolveTimeZone,
  scheduleReview,
  schedulePractice,
  startOfCalendarDay,
} from "@startodel/core";

test("a first weak result schedules tomorrow at the same instant", () => {
  expect(scheduleReview(null, "weak", new Date("2026-03-28T12:00:00Z"))).toEqual({
    box: 0,
    dueAt: new Date("2026-03-29T12:00:00Z"),
  });
});

test.each([
  ["partial", 2, "2026-01-02T13:30:00Z"],
  ["weak", 0, "2026-01-02T13:30:00Z"],
  ["strong", 3, "2026-01-17T13:30:00Z"],
] as const)("a level-1 Practice Quiz with a %s Verdict schedules Box %s", (result, box, due) => {
  const now = new Date("2026-01-01T13:30:00Z");
  expect(scheduleReview({ box: 2 }, result, now, 1)).toEqual({ box, dueAt: new Date(due) });
});

test.each([
  [null, 1, 0],
  [0, 1, 0],
  [1, 2, 1],
  [2, 3, 2],
  [3, 4, 3],
  [4, 4, 4],
] as const)(
  "transitions from box %s use the interval of the resulting box",
  (start, strong, partial) => {
    const previous = start === null ? null : { box: start };
    const now = new Date("2026-01-01T13:30:00Z");
    const dates = ["01-02", "01-04", "01-08", "01-17", "02-05"];
    for (const [result, box] of [
      ["strong", strong],
      ["partial", partial],
      ["weak", 0],
    ] as const) {
      expect(scheduleReview(previous, result, now)).toEqual({
        box,
        dueAt: new Date(`2026-${dates[box]}T13:30:00Z`),
      });
    }
  },
);

test.each([
  [0, 0, 0, 0, 0],
  [2, 1, 0, 0, 0],
  [2, 2, 0, 0, 1],
  [2, 2, 2, 1, 1],
  [2, 0, 2, 2, 2],
])(
  "reading %s Lessons (%s read) and %s Quizzes (%s passed) supports level %s",
  (lessons, read, quizzes, passed, level) => {
    expect(lessonMastery(lessons!, read!, quizzes!, passed!)).toBe(level);
  },
);

test.each([
  [79, 100, false],
  [80, 100, true],
  [7, 8, true],
  [4, 5, true],
  [8, 10, true],
  [3, 4, false],
  [2, 3, false],
  [1, 1, true],
  [0, 1, false],
  [7, 9, false],
  [8, 9, true],
] as const)("a Quiz Attempt with %i of %i correct passes: %s", (correct, total, passed) => {
  expect(quizAttemptPassed(correct, total)).toBe(passed);
});

test("unknown responses count toward the total questions in a Quiz Attempt", () => {
  const correct = 4;
  expect(quizAttemptPassed(correct, correct + 1)).toBe(true);
  expect(quizAttemptPassed(correct, correct + 2)).toBe(false);
});

test.each([
  [0, 0],
  [0, -1],
  [-1, 1],
  [2, 1],
  [0.8, 1],
  [1, 1.2],
  [NaN, 1],
  [Infinity, Infinity],
])("an invalid Quiz Attempt score of %s out of %s cannot pass", (correct, total) => {
  expect(quizAttemptPassed(correct!, total!)).toBe(false);
});

test("Practice Quiz scores every question equally, including the halfway boundary", () => {
  expect(practiceVerdict(1, 1)).toBe("strong");
  expect(practiceVerdict(2, 4)).toBe("partial");
  expect(practiceVerdict(2, 3)).toBe("partial");
  expect(practiceVerdict(1, 3)).toBe("weak");
  expect(practiceVerdict(0, 1)).toBe("weak");
  expect(practiceVerdict(0, 3, 3)).toBe("partial");
  expect(practiceVerdict(1, 3, 2)).toBe("partial");
  expect(practiceVerdict(1, 3, 1)).toBe("partial");
  expect(practiceVerdict(0, 3, 1)).toBe("weak");
  expect(() => practiceVerdict(0, 0)).toThrow();
});

test("an invalid time zone falls back to UTC", () => {
  expect(resolveTimeZone(undefined)).toBe("UTC");
  expect(resolveTimeZone("")).toBe("UTC");
  expect(resolveTimeZone("Not/A_Zone")).toBe("UTC");
  expect(resolveTimeZone("x".repeat(81))).toBe("UTC");
  expect(resolveTimeZone("Europe/Berlin")).toBe("Europe/Berlin");
});

test("a Review scheduled later today is already due on that calendar date", () => {
  const now = new Date("2026-12-04T08:20:00Z");
  const dueAt = new Date("2026-12-04T14:00:00Z");
  expect(isReviewDue(dueAt, now, "Europe/Berlin")).toBe(true);
  expect(isReviewDue(dueAt, now, "UTC")).toBe(true);
  expect(calendarDay(dueAt, "Europe/Berlin")).toBe("2026-12-04");
  expect(calendarDay(now, "Europe/Berlin")).toBe("2026-12-04");
});

test("a Review just after local midnight is not due the previous evening", () => {
  const evening = new Date("2026-12-04T07:30:00Z");
  const afterMidnight = new Date("2026-12-04T08:30:00Z");
  expect(calendarDay(evening, "America/Los_Angeles")).toBe("2026-12-03");
  expect(calendarDay(afterMidnight, "America/Los_Angeles")).toBe("2026-12-04");
  expect(isReviewDue(afterMidnight, evening, "America/Los_Angeles")).toBe(false);
  expect(isReviewDue(afterMidnight, evening, "UTC")).toBe(true);
  expect(isReviewDue(evening, afterMidnight, "America/Los_Angeles")).toBe(true);
});

test("today's exclusive bound is the start of tomorrow in the learner's time zone", () => {
  const now = new Date("2026-12-04T08:20:00Z");
  const midnight = new Date("2026-12-04T23:00:00Z");
  expect(startOfNextLocalDay(now, "Europe/Berlin")).toEqual(midnight);
  expect(isReviewDue(new Date("2026-12-04T22:59:59.999Z"), now, "Europe/Berlin")).toBe(true);
  expect(isReviewDue(midnight, now, "Europe/Berlin")).toBe(false);
});

test("the 7-day horizon excludes midnight seven local dates from today", () => {
  const now = new Date("2026-03-27T15:00:00Z");
  expect(startOfNextLocalDay(now, "Europe/Berlin", 6)).toEqual(new Date("2026-04-02T22:00:00Z"));
});

test("calendar day bounds survive Berlin DST transitions", () => {
  const spring = startOfCalendarDay("2026-03-29", "Europe/Berlin");
  const autumn = startOfCalendarDay("2026-10-25", "Europe/Berlin");
  expect(calendarDay(spring, "Europe/Berlin")).toBe("2026-03-29");
  expect(calendarDay(new Date(spring.getTime() - 1), "Europe/Berlin")).toBe("2026-03-28");
  expect(startOfNextLocalDay(spring, "Europe/Berlin")).toEqual(new Date("2026-03-29T22:00:00Z"));
  expect(calendarDay(autumn, "Europe/Berlin")).toBe("2026-10-25");
  expect(calendarDay(new Date(autumn.getTime() - 1), "Europe/Berlin")).toBe("2026-10-24");
  expect(startOfNextLocalDay(autumn, "Europe/Berlin")).toEqual(new Date("2026-10-25T23:00:00Z"));
});

test("extreme offsets still split days at the learner's midnight", () => {
  const instant = new Date("2026-12-04T12:00:00Z");
  expect(calendarDay(instant, "Pacific/Kiritimati")).toBe("2026-12-05");
  expect(calendarDay(instant, "Pacific/Niue")).toBe("2026-12-04");
  expect(isReviewDue(new Date("2026-12-04T14:00:00Z"), instant, "Pacific/Kiritimati")).toBe(true);
  expect(isReviewDue(new Date("2026-12-05T11:00:00Z"), instant, "Pacific/Niue")).toBe(false);
});

test("Later and Done for now defer a new step immediately and preserve the schedule", () => {
  const now = new Date("2026-03-08T23:59:59Z");
  expect(schedulePractice(null, "defer", now)).toEqual({ box: 0, dueAt: now });
  const upcoming = { box: 2 as const, dueAt: new Date("2026-03-12T00:00:00Z") };
  expect(schedulePractice(upcoming, "defer", now)).toEqual(upcoming);
});

test("Exercise assessments advance up to box 4 or restart from the assessment instant", () => {
  const now = new Date("2026-01-01T23:59:00Z");
  let step = schedulePractice(null, { assessment: "got-it" }, now);
  expect(step).toEqual({ box: 1, dueAt: new Date("2026-01-04T23:59:00Z") });
  for (const [box, date] of [
    [2, "01-08"],
    [3, "01-17"],
    [4, "02-05"],
    [4, "02-05"],
  ] as const) {
    step = schedulePractice(step, { assessment: "got-it" }, now);
    expect(step).toEqual({ box, dueAt: new Date(`2026-${date}T23:59:00Z`) });
  }
  for (const assessment of ["partly", "not-yet"] as const) {
    expect(schedulePractice(step, { assessment }, now)).toEqual({
      box: 0,
      dueAt: new Date("2026-01-02T23:59:00Z"),
    });
  }
});

test("a solution preserves earlier dates and shortens the interval without changing the box advance", () => {
  const now = new Date("2026-03-08T00:01:00Z");
  const tomorrow = new Date("2026-03-09T00:01:00Z");
  const earlier = { box: 2 as const, dueAt: new Date("2026-03-08T00:00:00Z") };
  expect(schedulePractice(null, "solution", now)).toEqual({ box: 0, dueAt: tomorrow });
  expect(schedulePractice(earlier, "solution", now)).toEqual(earlier);
  expect(schedulePractice({ box: 2, dueAt: new Date("2026-04-01") }, "solution", now)).toEqual({
    box: 2,
    dueAt: tomorrow,
  });
  expect(schedulePractice(earlier, { assessment: "got-it", solutionViewed: true }, now)).toEqual({
    box: 3,
    dueAt: tomorrow,
  });
});
