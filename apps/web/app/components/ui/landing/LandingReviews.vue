<script setup lang="ts">
import { REVIEW_INTERVAL_DAYS } from "@startodel/core";
defineProps<{ topic: string; level: number }>();
</script>
<template>
  <UiCard class="s-home-reviews">
    <p class="s-eyebrow"><UiIcon name="review" />{{ $t("home.reviews.due") }}</p>
    <UiReviewCard :title="topic" :level="level" :box="0">
      <template #actions>
        <a href="#lesson" class="s-label"
          >{{ $t("home.reviews.lesson") }}<UiIcon name="arrow-right"
        /></a>
      </template>
    </UiReviewCard>
    <p class="s-label">{{ $t("home.reviews.intervals") }}</p>
    <ol :aria-label="$t('home.reviews.intervals')">
      <li
        v-for="(days, box) in REVIEW_INTERVAL_DAYS"
        :key="days"
        :aria-current="box === 0 ? 'true' : undefined"
      >
        <span aria-hidden="true">
          <i v-for="n in 5" :key="n" :class="{ 'is-on': n <= box + 1 }" />
        </span>
        {{ $t("review.days", { n: $n(days) }) }}
      </li>
    </ol>
  </UiCard>
</template>
<style scoped>
.s-home-reviews .s-eyebrow,
.s-home-reviews a {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-home-reviews .s-review {
  padding: var(--s-5) 0;
  border: 0;
  border-radius: 0;
  border-bottom: 1px solid var(--s-line);
  margin-bottom: var(--s-5);
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
}
.s-home-reviews :deep(.s-review__actions) {
  grid-column: 3;
  grid-row: 1;
}
.s-home-reviews :deep(.s-review__title) {
  font-size: clamp(var(--s-text-lg), 5cqi, var(--s-text-2xl));
}
.s-home-reviews a {
  min-height: var(--s-control-lg);
  color: var(--s-stone);
}
.s-home-reviews a:hover {
  text-decoration: underline;
}
.s-home-reviews ol {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--s-2);
  margin-top: var(--s-3);
}
.s-home-reviews li {
  display: grid;
  justify-items: center;
  gap: var(--s-3);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
  padding: var(--s-3) 0;
  text-align: center;
  background: var(--s-surface);
  font: 500 var(--s-text-xs) / 1.4 var(--s-font-mono);
}
.s-home-reviews [aria-current] {
  background: var(--s-raised);
  border-color: var(--s-ink);
}
.s-home-reviews li span {
  display: flex;
  flex-direction: column-reverse;
  gap: 2px;
}
.s-home-reviews li i {
  width: var(--s-6);
  height: 5px;
  border-radius: 1px;
  background: var(--s-line);
}
.s-home-reviews li i.is-on {
  background: var(--s-bar);
}
@container s-main (max-width:24rem) {
  .s-home-reviews.s-card {
    --_pad: var(--s-3);
  }
  .s-home-reviews ol {
    gap: var(--s-1);
  }
  .s-home-reviews .s-review {
    gap: var(--s-3);
  }
  .s-home-reviews :deep(.s-review__actions) {
    display: none;
  }
}
@container s-main (max-width:19rem) {
  .s-home-reviews li {
    letter-spacing: -0.05em;
    word-spacing: -0.2em;
  }
}
</style>
