<script setup lang="ts">
import { REVIEW_INTERVAL_DAYS } from "@startodel/core";
defineProps<{ applied: boolean }>();
const countArgs = useCountArgs();
</script>
<template>
  <UiLandingBand id="reviews" :title="$t('home.reviews.title')" class="s-home-review">
    <template #intro><p>{{ $t("home.reviews.intro") }}</p></template>
    <figure class="s-home-review__calendar">
      <figcaption class="s-label">{{ $t("home.reviews.intervals") }}</figcaption>
      <ol role="list">
        <li
          v-for="(days, index) in REVIEW_INTERVAL_DAYS"
          :key="days"
          :class="{ 'is-next': applied && index === 0 }"
        >
          <span class="s-num">{{ $n(days) }}</span>
          <span>{{ $t("home.reviews.days", countArgs(days)) }}</span>
        </li>
      </ol>
      <p v-if="applied" class="s-home-review__due" role="status">
        <UiIcon name="review" :size="16" />{{ $t("home.reviews.due") }}
      </p>
    </figure>
  </UiLandingBand>
</template>
<style scoped>
.s-home-review {
  background: var(--s-surface);
}
.s-home-review__calendar {
  display: grid;
  gap: var(--s-4);
}
.s-home-review__calendar ol {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  border-block: 1px solid var(--s-line-strong);
}
.s-home-review__calendar li {
  display: grid;
  gap: var(--s-1);
  padding: var(--s-4) var(--s-2);
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
}
.s-home-review__calendar li + li {
  border-inline-start: 1px solid var(--s-line);
}
.s-home-review__calendar .s-num {
  color: var(--s-ink);
  font-size: clamp(var(--s-text-2xl), 3cqi, var(--s-text-3xl));
  line-height: 1;
}
.s-home-review__calendar li.is-next {
  box-shadow: inset 0 -3px var(--s-copper-fill);
  background: var(--s-copper-soft);
}
.s-home-review__due {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  font-weight: 600;
}
</style>
