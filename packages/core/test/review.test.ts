import { expect, test } from "vite-plus/test";
import {
  calendarDay,
  endOfCalendarDay,
  isReviewDue,
  lessonMastery,
  practiceVerdict,
  resolveTimeZone,
  scheduleReview,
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

test("the inclusive end of today covers later instants on the same local date", () => {
  const now = new Date("2026-12-04T08:20:00Z");
  const later = new Date("2026-12-04T22:00:00Z");
  const tomorrowBerlin = new Date("2026-12-04T23:30:00Z");
  const end = endOfCalendarDay(now, "Europe/Berlin");
  expect(later <= end).toBe(true);
  expect(tomorrowBerlin <= end).toBe(false);
  expect(calendarDay(end, "Europe/Berlin")).toBe("2026-12-04");
  expect(calendarDay(new Date(end.getTime() + 1), "Europe/Berlin")).toBe("2026-12-05");
});

test("the 7-day horizon ends at the last instant of today plus six local days", () => {
  const now = new Date("2026-12-04T15:00:00Z");
  const horizon = endOfCalendarDay(now, "UTC", 6);
  expect(calendarDay(horizon, "UTC")).toBe("2026-12-10");
  expect(isReviewDue(new Date("2026-12-10T23:00:00Z"), horizon, "UTC")).toBe(true);
  expect(new Date("2026-12-11T00:00:00Z") <= horizon).toBe(false);
});

test("calendar day bounds survive Berlin DST transitions", () => {
  const spring = startOfCalendarDay("2026-03-29", "Europe/Berlin");
  const autumn = startOfCalendarDay("2026-10-25", "Europe/Berlin");
  expect(calendarDay(spring, "Europe/Berlin")).toBe("2026-03-29");
  expect(calendarDay(new Date(spring.getTime() - 1), "Europe/Berlin")).toBe("2026-03-28");
  expect(calendarDay(endOfCalendarDay(spring, "Europe/Berlin"), "Europe/Berlin")).toBe(
    "2026-03-29",
  );
  expect(calendarDay(autumn, "Europe/Berlin")).toBe("2026-10-25");
  expect(calendarDay(new Date(autumn.getTime() - 1), "Europe/Berlin")).toBe("2026-10-24");
  expect(calendarDay(endOfCalendarDay(autumn, "Europe/Berlin"), "Europe/Berlin")).toBe(
    "2026-10-25",
  );
});

test("extreme offsets still split days at the learner's midnight", () => {
  const instant = new Date("2026-12-04T12:00:00Z");
  expect(calendarDay(instant, "Pacific/Kiritimati")).toBe("2026-12-05");
  expect(calendarDay(instant, "Pacific/Niue")).toBe("2026-12-04");
  expect(isReviewDue(new Date("2026-12-04T14:00:00Z"), instant, "Pacific/Kiritimati")).toBe(true);
  expect(isReviewDue(new Date("2026-12-05T11:00:00Z"), instant, "Pacific/Niue")).toBe(false);
});
