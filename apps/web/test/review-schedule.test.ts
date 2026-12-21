import { ref, shallowRef } from "vue";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { useReviewSchedule } from "../app/composables/useReviewSchedule";
import type { ReviewQueue, ReviewRow } from "../app/ui-types/review";

function row(title: string, dueAt: string, box = 0): ReviewRow {
  return {
    topicId: title,
    title,
    dueAt,
    box,
    level: 1,
    hasQuiz: true,
    reason: null,
    lastResult: null,
    practiceCorrect: null,
    practiceTotal: null,
  };
}

function setup(initial?: ReviewQueue) {
  const queue = shallowRef(initial);
  const locale = ref("en");
  vi.stubGlobal("useI18n", () => ({ locale }));
  vi.stubGlobal("useState", (_key: string, init: () => string) => ref(init()));
  return { queue, locale, ...useReviewSchedule(() => queue.value) };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("Today uses the due queue; upcoming reviews are grouped once in local date and server order", () => {
  const due = [row("overdue", "2026-03-19T13:00:00Z"), row("today", "2026-03-28T22:59:59Z", 1)];
  const upcoming = [
    row("midnight", "2026-03-28T23:00:00Z", 1),
    row("end of short day", "2026-03-29T21:59:59Z", 2),
    row("next day", "2026-03-29T22:00:00Z", 3),
    row("last day", "2026-04-03T21:59:59Z", 4),
  ];
  const { week, boxes, locale } = setup({
    today: "2026-03-28",
    timeZone: "Europe/Berlin",
    due,
    upcoming,
  });
  const localDates = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
  const days = week.value;
  expect(days.map((d) => d.items.map((item) => item.title))).toEqual([
    ["overdue", "today"],
    ["midnight", "end of short day"],
    ["next day"],
    [],
    [],
    [],
    ["last day"],
  ]);
  expect(days.map((d) => d.count)).toEqual([2, 2, 1, 0, 0, 0, 1]);
  expect(days.filter((d) => d.today).map((d) => d.day)).toEqual(["2026-03-28"]);
  expect(boxes.value).toEqual([1, 2, 1, 1, 1]);
  expect(days[0]!.label).toBe("Sat");
  expect(localDates.mock.calls.length).toBeLessThanOrEqual(upcoming.length);
  locale.value = "ru";
  expect(week.value[0]!.label).toBe("сб");
});

test("calendar dates follow the queue zone and fall back to UTC before data arrives", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));
  const { week, boxes, queue, timeZone, today } = setup();
  expect(timeZone.value).toBe("UTC");
  expect(today.value).toBe("2026-12-31");
  expect(week.value.map((d) => d.count)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  expect(boxes.value).toEqual([0, 0, 0, 0, 0]);
  queue.value = {
    today: "2027-01-01",
    timeZone: "Pacific/Kiritimati",
    due: [],
    upcoming: [row("Saturday at midnight", "2027-01-01T10:00:00Z")],
  };
  expect(week.value[1]).toMatchObject({ day: "2027-01-02", label: "Sat", count: 1 });
  queue.value = {
    today: "2026-10-31",
    timeZone: "America/New_York",
    due: [],
    upcoming: [
      row("first 01:30", "2026-11-01T05:30:00Z"),
      row("second 01:30", "2026-11-01T06:30:00Z"),
    ],
  };
  expect(week.value[1]!.items.map((item) => item.title)).toEqual(["first 01:30", "second 01:30"]);
});
