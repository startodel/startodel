<script setup lang="ts">
import { calendarDay } from "@startodel/core";
import type { LinkTarget } from "../../ui-types/nav";
import type { ReviewRow } from "../../ui-types/review";
/** Due Reviews as a short list: the interval, the Topic and the date, late ones marked. */
const props = defineProps<{
  items: Pick<ReviewRow, "topicId" | "title" | "box" | "dueAt" | "level" | "hasQuiz">[];
  /** The current calendar day, as YYYY-MM-DD. */
  today: string;
  to: LinkTarget;
}>();
const timeZone = useLearnerTimeZone();
const formatInterval = useReviewInterval();
const displayDate = useDisplayDate("medium", timeZone);
const isOverdue = (dueAt: string) => calendarDay(new Date(dueAt), timeZone.value) < props.today;
</script>
<template>
  <ul class="s-due">
    <li v-for="item in items" :key="item.topicId">
      <NuxtLinkLocale :to="to" class="s-due__row">
        <span class="s-label">{{ formatInterval(item.box) }}</span>
        <span class="s-due__title">{{ item.title }}</span>
        <span class="s-due__when" :class="{ 'is-late': isOverdue(item.dueAt) }">{{
          displayDate(item.dueAt)
        }}</span>
        <span v-if="item.level === 1 && item.hasQuiz" class="s-due__hint">{{
          $t("review.levelTwoHint")
        }}</span>
      </NuxtLinkLocale>
    </li>
  </ul>
</template>
<style scoped>
.s-due {
  list-style: none;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  overflow: hidden;
}
.s-due li + li {
  border-top: 1px solid var(--s-line);
}
.s-due__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  gap: 0 var(--s-3);
  padding: var(--s-3) var(--s-4);
  color: var(--s-ink);
  text-decoration: none;
}
.s-due__row:hover {
  background: var(--s-surface);
}
.s-due__title {
  font-weight: 600;
  line-height: 1.3;
}
.s-due__hint,
.s-due__when {
  grid-column: 2;
  font-size: var(--s-text-xs);
  color: var(--s-ink-3);
}
.s-due__when.is-late {
  color: var(--s-brass);
  font-weight: 600;
}
</style>
