import { computed } from "vue";
import { calendarDay, DEFAULT_TIME_ZONE, REVIEW_INTERVAL_DAYS } from "@startodel/core";
import type { ReviewQueue, ReviewRow } from "../ui-types/review";

export function useReviewInterval() {
  const { t, n } = useI18n();
  return (box: number) => t("review.days", { n: n(REVIEW_INTERVAL_DAYS[box]!) });
}

export function useReviewSchedule(source: () => ReviewQueue | undefined) {
  const { locale } = useI18n();
  const initialDay = useState("review-initial-day", () =>
    calendarDay(new Date(), DEFAULT_TIME_ZONE),
  );
  const timeZone = computed(() => source()?.timeZone ?? DEFAULT_TIME_ZONE);
  const today = computed(() => source()?.today ?? initialDay.value);
  const items = computed(() => {
    const reviews = source();
    return reviews ? [...reviews.due, ...reviews.upcoming] : [];
  });
  const boxes = computed(() => {
    const counts = REVIEW_INTERVAL_DAYS.map(() => 0);
    for (const { box } of items.value) counts[box] = counts[box]! + 1;
    return counts;
  });
  const week = computed(() => {
    const weekday = new Intl.DateTimeFormat(locale.value, { weekday: "short", timeZone: "UTC" });
    const start = Date.parse(today.value + "T00:00:00Z");
    const reviews = source();
    const byDay = new Map<string, ReviewRow[]>();
    // The server already includes every overdue Review in today's queue (ADR 0039).
    byDay.set(today.value, [...(reviews?.due ?? [])]);
    for (const item of reviews?.upcoming ?? []) {
      const date = calendarDay(new Date(item.dueAt), timeZone.value);
      const bucket = byDay.get(date);
      if (bucket) bucket.push(item);
      else byDay.set(date, [item]);
    }
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(start + i * 86400000);
      const date = day.toISOString().slice(0, 10);
      const scheduled = byDay.get(date) ?? [];
      return {
        label: weekday.format(day),
        date: String(day.getUTCDate()),
        day: date,
        today: i === 0,
        items: scheduled,
        count: scheduled.length,
      };
    });
  });
  return { boxes, week, today, timeZone };
}
