<script setup lang="ts">
import type { TrackExerciseSummary } from "../../ui-types/exercise";
import type { LinkTarget } from "../../ui-types/nav";

defineProps<{
  rows: (TrackExerciseSummary & { number: number })[];
  expanded: string[];
  exerciseTo: (id: string) => LinkTarget;
  lessonTo: (id: string) => LinkTarget;
}>();
defineEmits<{ toggle: [id: string, open: boolean] }>();
const countArgs = useCountArgs();
</script>
<template>
  <ol class="s-practice-rows">
    <li v-for="row in rows" :key="row.id" :value="row.number">
      <details
        v-if="row.locked && row.outcome === 'not-started'"
        :open="expanded.includes(row.id)"
        @toggle="$emit('toggle', row.id, ($event.currentTarget as HTMLDetailsElement).open)"
      >
        <summary class="s-practice-row">
          <span class="s-label">{{ $n(row.number, { minimumIntegerDigits: 2 }) }}</span>
          <span>{{ row.title }}</span>
          <span class="s-label">
            <UiIcon name="lock" />
            <span>{{ $t("trackPractice.lessons", countArgs(row.remaining.length)) }}</span>
            <UiIcon name="chevron-down" />
          </span>
        </summary>
        <div class="s-practice-rows__reason">
          <span class="s-muted">{{ $t("trackExercise.remaining") }}</span>
          <NuxtLinkLocale
            v-for="lesson in row.remaining"
            :key="lesson.id"
            class="s-link"
            :to="lessonTo(lesson.id)"
          >
            <UiIcon name="lesson" />{{ lesson.title }}<UiIcon name="arrow-right" />
          </NuxtLinkLocale>
        </div>
      </details>
      <div v-else class="s-practice-row" :class="{ 'is-available': row.outcome === 'not-started' }">
        <span class="s-label">{{ $n(row.number, { minimumIntegerDigits: 2 }) }}</span>
        <span v-if="row.locked">{{ row.title }}</span>
        <NuxtLinkLocale
          v-else
          class="s-practice-rows__link"
          :data-task="row.id"
          :to="exerciseTo(row.id)"
        >
          {{ row.title }}
        </NuxtLinkLocale>
        <span v-if="row.outcome === 'solved'" class="s-label is-solved">
          <span>{{ $t("trackPractice.solved") }}</span><UiIcon name="check" />
        </span>
        <span v-else-if="row.outcome === 'solved-with-help'" class="s-label is-assisted">
          <span>{{ $t("trackExercise.helped") }}</span><UiIcon name="eye" />
        </span>
        <span v-else class="s-label is-ready">
          <span>{{ $t("trackExercise.available") }}</span><UiIcon name="arrow-right" />
        </span>
      </div>
    </li>
  </ol>
</template>
<style scoped>
.s-practice-rows {
  --_inset: var(--s-4);
  --_number: var(--s-4);
  list-style: none;
}
.s-practice-rows li + li {
  border-top: 1px solid var(--s-line);
}
.s-practice-rows li:has(.is-available, details[open]) + li,
.s-practice-rows li + li:has(.is-available, details[open]) {
  border-top: 0;
  padding-top: var(--s-2);
}
.s-practice-row {
  position: relative;
  display: grid;
  grid-template-columns: var(--_number) minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--s-2) var(--_inset);
  min-height: 3.5rem;
  padding: var(--s-3) var(--_inset);
  font: 540 var(--s-text-md)/1.4 var(--s-font-read);
  letter-spacing: -0.012em;
  border-radius: var(--s-radius-sm);
}
/* Center the visible text of both typefaces against the icon grid. */
.s-practice-row > :first-child,
.s-practice-row > :nth-child(2),
.s-practice-row .s-label > span {
  text-box: trim-both cap alphabetic;
}
.s-practice-row > :first-child {
  justify-self: center;
  white-space: nowrap;
}
.s-practice-rows summary.s-practice-row {
  cursor: pointer;
  list-style: none;
  font-weight: 500;
}
.s-practice-row::-webkit-details-marker {
  display: none;
}
.s-practice-rows details[open] {
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
}
.s-practice-rows details[open] .s-label:last-child .s-icon:last-child {
  rotate: 180deg;
}
.s-practice-rows__link::after {
  position: absolute;
  inset: 0;
  content: "";
}
.s-practice-rows__link:focus-visible {
  /* Leave room for descenders below the trimmed title. */
  outline-offset: 0.375rem;
}
.s-practice-row:has(a):hover,
.s-practice-rows summary:hover {
  background: var(--s-hover);
}
.s-practice-rows__reason {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  padding-block: var(--s-1) var(--s-3);
  padding-inline: calc(2 * var(--_inset) + var(--_number)) var(--_inset);
  font-size: var(--s-text-sm);
}
.s-practice-rows__reason .s-link {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  min-height: var(--s-control-sm);
  padding-block: var(--s-1);
  max-width: 100%;
}
.s-practice-rows__reason .s-link .s-icon:last-child {
  margin-inline-start: auto;
}
.s-practice-row .s-label:last-child {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
.s-practice-rows summary .s-label > span {
  min-width: 8ch;
}
.s-practice-row .is-solved {
  color: var(--s-sage);
}
.s-practice-row .is-assisted {
  color: var(--s-ochre);
}
.s-practice-row.is-available {
  background: var(--s-selected);
  box-shadow: inset 3px 0 var(--s-copper);
  font-weight: 620;
}
.s-practice-row.is-available > .s-label:first-child,
.s-practice-row .is-ready {
  color: var(--s-copper);
}
@container s-main (max-width:39rem) {
  .s-practice-rows {
    --_inset: var(--s-3);
  }
  .s-practice-row {
    grid-template-columns: var(--_number) minmax(0, 1fr);
    align-items: baseline;
  }
  .s-practice-row .s-label:last-child {
    grid-column: 2;
  }
  .s-practice-row .s-label:last-child .s-icon:last-child {
    margin-inline-start: auto;
  }
  .s-practice-rows__reason .s-link {
    min-height: 2.75rem;
  }
}
</style>
