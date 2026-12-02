<script setup lang="ts">
/**
 * The five Mastery levels as a ladder, lowest first. `current` marks the level a Topic holds and
 * `mark` names that Topic. The `how` slot says what earns each level.
 */
defineProps<{ current?: number; mark?: string; label?: string }>();
const levels = [0, 1, 2, 3, 4];
</script>
<template>
  <ol class="s-ladder" :aria-label="label ?? $t('progress.levels')">
    <li
      v-for="level in levels"
      :key="level"
      class="s-ladder__level"
      :class="{ 'is-current': level === current }"
      :aria-current="level === current ? 'true' : undefined"
    >
      <span class="s-ladder__name"><UiMastery :level="level" size="lg" show="full" /></span>
      <span v-if="level === current && mark" class="s-ladder__mark">
        <UiIcon name="pad-on" :size="12" />{{ mark }}
      </span>
      <span v-if="$slots.how" class="s-ladder__how"><slot name="how" :level="level" /></span>
    </li>
  </ol>
</template>
<style scoped>
/* The levels share their columns, so every name and every note starts on one line. */
.s-ladder {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
}
.s-ladder__level {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: subgrid;
  align-items: baseline;
  gap: var(--s-1) var(--s-5);
  padding: var(--s-3) var(--s-4);
  border-top: 1px solid var(--s-line);
  box-shadow: inset 3px 0 0 transparent;
  transition:
    background-color var(--s-dur-2) var(--s-ease),
    box-shadow var(--s-dur-2) var(--s-ease);
}
.s-ladder__level:first-child {
  border-top: 0;
}
.s-ladder__level.is-current {
  background: var(--s-raised);
  box-shadow: inset 3px 0 0 var(--s-copper-fill);
}
.s-ladder__how {
  grid-column: 2 / -1;
  grid-row: 1;
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
}
.s-ladder__mark + .s-ladder__how {
  grid-column: 2;
}
.s-ladder__mark {
  grid-column: 3;
  display: inline-flex;
  align-items: center;
  gap: var(--s-1);
  color: var(--s-copper);
  font: 600 var(--s-text-xs) / 1.2 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.04em;
}
/* On a narrow stage the name takes the whole line, and the note and the mark share the next one. */
@container s-main (max-width: 38rem) {
  .s-ladder {
    grid-template-columns: minmax(0, 1fr);
  }
  .s-ladder__level {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .s-ladder__name {
    grid-column: 1 / -1;
  }
  .s-ladder__how {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .s-ladder__mark + .s-ladder__how {
    grid-column: 1;
  }
  .s-ladder__mark {
    grid-column: 2;
    grid-row: 2;
  }
}
</style>
