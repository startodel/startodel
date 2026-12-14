import {
  calendarDay,
  isReviewDue,
  startOfCalendarDay,
  DEFAULT_TIME_ZONE,
  REVIEW_INTERVAL_DAYS,
} from "@startodel/core";
import type { ReviewQueue } from "../ui-types/review";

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
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(start + i * 86400000);
      const date = day.toISOString().slice(0, 10);
      // Today counts every due Review, including overdue ones (ADR 0039).
      const scheduled = items.value.filter((item) =>
        i === 0
          ? isReviewDue(
              new Date(item.dueAt),
              startOfCalendarDay(date, timeZone.value),
              timeZone.value,
            )
          : calendarDay(new Date(item.dueAt), timeZone.value) === date,
      );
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
