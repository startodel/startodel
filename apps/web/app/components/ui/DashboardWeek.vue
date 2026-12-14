<script setup lang="ts">
import type { ReviewQueue } from "../../ui-types/review";
import type { LinkTarget } from "../../ui-types/nav";

const props = defineProps<{ reviews: ReviewQueue; reviewsTo: LinkTarget }>();
const { week, today } = useReviewSchedule(() => props.reviews);
const { locale } = useI18n();
// These are already local calendar dates. Avoid converting them to the device zone again.
const date = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }),
);
</script>
<template>
  <header class="s-day">
    <div>
      <h1>{{ $t("ui.today") }}</h1>
      <p class="s-day__date">{{ date.format(Date.parse(today)) }}</p>
    </div>
    <ol class="s-day__week" :aria-label="$t('review.week')">
      <li v-for="day in week" :key="day.day" :class="{ 'is-today': day.today }">
        <UiPopover :title="date.format(Date.parse(day.day))">
          <template #trigger>
            <button
              type="button"
              class="s-day__button"
              :aria-current="day.today ? 'date' : undefined"
            >
              <span class="s-sr">{{
                $t("review.dueOn", { day: date.format(Date.parse(day.day)), count: $n(day.count) })
              }}</span>
              <span aria-hidden="true" class="s-day__weekday">{{ day.label }}</span>
              <span aria-hidden="true" class="s-day__number">{{ day.date }}</span>
              <span aria-hidden="true" class="s-day__count">{{
                day.count ? $n(day.count) : ""
              }}</span>
            </button>
          </template>
          <p class="s-label">{{ $t("count.topics", { count: day.count, n: $n(day.count) }) }}</p>
          <ul v-if="day.count" class="s-day__list">
            <li v-for="item in day.items.slice(0, 4)" :key="item.topicId">{{ item.title }}</li>
          </ul>
          <UiButton :to="reviewsTo" variant="ghost" size="sm" icon-right="arrow-right">{{
            $t("dashboard.allReviews")
          }}</UiButton>
        </UiPopover>
      </li>
    </ol>
  </header>
</template>
<style scoped>
.s-day {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(21.5rem, 52%);
  align-items: center;
  gap: var(--s-6);
  padding-bottom: var(--s-8);
  border-bottom: 1px solid var(--s-divider);
}
.s-day h1 {
  font-size: clamp(var(--s-text-3xl), 5.25cqi, 3.375rem);
  line-height: 1.12;
  letter-spacing: -0.035em;
  font-weight: 550;
}
.s-day__date {
  color: var(--s-stone);
  margin-top: var(--s-2);
  font-size: var(--s-text-lg);
}
.s-day__date::first-letter {
  text-transform: uppercase;
}
.s-day__week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--s-1);
  list-style: none;
}
.s-day__button {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--s-1);
  width: 100%;
  padding: var(--s-2) 0;
  border-radius: var(--s-radius-md);
  font: 500 var(--s-text-xs)/1.4 var(--s-font-mono);
  color: var(--s-muted);
}
.s-day__button:is(:hover, [data-state="open"]) {
  background: var(--s-hover);
}
.s-day__number {
  color: var(--s-ink);
  font: 520 var(--s-text-2xl)/1.1 var(--s-font-read);
  font-variant-numeric: lining-nums;
}
.s-day__weekday {
  text-transform: uppercase;
}
.s-day__count {
  min-height: 1lh;
  font-variant-numeric: tabular-nums;
  color: var(--s-copper);
}
.s-day__week .is-today .s-day__button {
  background: var(--s-selected);
  color: var(--s-copper);
}
.is-today .s-day__button:is(:hover, [data-state="open"]) {
  box-shadow: inset 0 0 0 1px var(--s-copper);
}
.is-today :is(.s-day__number, .s-day__count) {
  color: inherit;
}
.s-day__list {
  list-style: none;
  margin-block: var(--s-2);
}
.s-day__list li {
  padding-block: var(--s-2);
  overflow-wrap: anywhere;
}
.s-day__list li + li {
  border-top: 1px solid var(--s-line);
}
@container s-main (max-width: 49rem) {
  .s-day {
    gap: var(--s-4);
    padding-bottom: var(--s-6);
  }
  .s-day__date {
    font-size: var(--s-text-md);
  }
  .s-day__button {
    border-radius: var(--s-radius-sm);
  }
  .s-day__number {
    font-size: var(--s-text-xl);
  }
}
@container s-main (max-width: 37rem) {
  .s-day {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-3);
    padding-bottom: var(--s-3);
  }
  .s-day__button {
    padding-block: var(--s-1);
  }
  .s-day > div {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--s-1) var(--s-2);
  }
  .s-day__date {
    margin: 0;
    font-size: var(--s-text-sm);
  }
}
@container s-main (max-width: 21rem) {
  .s-day__week {
    gap: 0;
  }
}
</style>
