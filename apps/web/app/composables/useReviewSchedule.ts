import { calendarDay, REVIEW_INTERVAL_DAYS } from "@startodel/core";

export function useReviewInterval() {
  const { t, n } = useI18n();
  return (box: number) => t("review.days", { n: n(REVIEW_INTERVAL_DAYS[box]!) });
}

type Scheduled = { dueAt: string; box: number };

export function useReviewSchedule(
  source: () => { due: Scheduled[]; upcoming: Scheduled[] } | undefined,
) {
  const { locale } = useI18n();
  const timeZone = useLearnerTimeZone();
  const today = computed(() => calendarDay(new Date(), timeZone.value));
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
      return {
        label: weekday.format(day),
        date: String(day.getUTCDate()),
        today: i === 0,
        count: items.value.filter(
          (item) => calendarDay(new Date(item.dueAt), timeZone.value) === date,
        ).length,
      };
    });
  });
  return { boxes, week, today };
}
