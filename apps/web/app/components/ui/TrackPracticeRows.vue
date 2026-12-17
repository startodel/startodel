<script setup lang="ts">
import type { TrackExerciseSummary } from "../../ui-types/exercise";
import type { LinkTarget } from "../../ui-types/nav";

defineProps<{
  rows: (TrackExerciseSummary & { number: number })[];
  exerciseTo: (id: string) => LinkTarget;
  lessonTo: (id: string) => LinkTarget;
}>();
</script>
<template>
  <ol class="s-practice-rows">
    <li v-for="row in rows" :key="row.id" :value="row.number">
      <span class="s-label">{{ $n(row.number, { minimumIntegerDigits: 2 }) }}</span>
      <span v-if="row.locked" class="s-muted">{{ row.title }}</span>
      <NuxtLinkLocale v-else class="s-practice-rows__link" :to="exerciseTo(row.id)">
        {{ row.title }}
      </NuxtLinkLocale>
      <span v-if="row.locked" class="s-label">
        <UiIcon name="lock" />{{ $t("trackPractice.needsLessons") }}
      </span>
      <span v-else-if="row.outcome === 'solved'" class="s-label is-solved">
        <UiIcon name="check" />{{ $t("exercisePractice.solved") }}
      </span>
      <span v-else-if="row.outcome === 'solved-with-help'" class="s-label is-assisted">
        <UiIcon name="eye" />{{ $t("trackExercise.helped") }}
      </span>
      <span v-else class="s-label"
        >{{ $t("trackExercise.available") }}<UiIcon name="arrow-right"
      /></span>
      <p v-if="row.locked" class="s-practice-rows__reason">
        <span v-if="row.outcome === 'solved'">{{ $t("trackPractice.solvedBefore") }}</span>
        <span v-else-if="row.outcome === 'solved-with-help'">{{
          $t("trackPractice.helpedBefore")
        }}</span>
        {{ $t("trackExercise.remaining") }}
        <NuxtLinkLocale
          v-for="lesson in row.remaining"
          :key="lesson.id"
          class="s-link"
          :to="lessonTo(lesson.id)"
        >
          {{ lesson.title }}
        </NuxtLinkLocale>
      </p>
    </li>
  </ol>
</template>
<style scoped>
.s-practice-rows {
  list-style: none;
}
.s-practice-rows li {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--s-1) var(--s-4);
  align-items: baseline;
  padding: var(--s-4) var(--s-2);
  border-top: 1px solid var(--s-line);
  font-weight: 550;
}
.s-practice-rows__link {
  color: var(--s-ink);
}
.s-practice-rows__link::after {
  position: absolute;
  inset: 0;
  content: "";
}
.s-practice-rows__link:hover {
  color: var(--s-copper);
}
.s-practice-rows__reason {
  grid-column: 2/-1;
  font-weight: 400;
  color: var(--s-muted);
}
.s-practice-rows__reason .s-link {
  display: block;
  width: fit-content;
}
.s-practice-rows .s-label {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
.s-practice-rows .is-solved {
  color: var(--s-sage);
}
.s-practice-rows .is-assisted {
  color: var(--s-ochre);
}
@container s-main (max-width:44rem) {
  .s-practice-rows li {
    grid-template-columns: auto minmax(0, 1fr);
    padding: var(--s-3) var(--s-1);
  }
  .s-practice-rows .s-label:not(:first-child) {
    grid-column: 2;
  }
  .s-practice-rows__reason .s-link {
    padding-block: var(--s-2);
  }
}
</style>
