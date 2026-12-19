<script setup lang="ts">
import type { PublicTrackExercise } from "@startodel/core";
defineProps<{
  statement: PublicTrackExercise["statement"];
  lang?: string;
}>();
</script>
<template>
  <div class="s-stack s-statement">
    <section v-if="statement.requirements.length">
      <h3 class="s-eyebrow">{{ $t("exercisePractice.requirements") }}</h3>
      <ol :lang="lang">
        <li v-for="(item, i) in statement.requirements" :key="i">
          <span aria-hidden="true" class="s-label">{{ $n(i + 1) }}</span>
          <UiCodeProse size="sm" :markdown="item" />
        </li>
      </ol>
    </section>
    <section v-if="statement.examples.length">
      <h3 class="s-eyebrow">{{ $t("exercisePractice.examples") }}</h3>
      <table class="s-solve__examples" :aria-label="$t('exercisePractice.examples')">
        <thead>
          <tr>
            <th scope="col" class="s-label">{{ $t("exercisePractice.input") }}</th>
            <th scope="col" class="s-label">{{ $t("exercisePractice.output") }}</th>
          </tr>
        </thead>
        <tbody :lang="lang">
          <tr v-for="(example, i) in statement.examples" :key="i">
            <td>{{ example.input }}</td>
            <td>{{ example.output }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <section v-if="statement.constraints.length">
      <h3 class="s-eyebrow">{{ $t("exercisePractice.constraints") }}</h3>
      <ul :lang="lang">
        <li v-for="(item, i) in statement.constraints" :key="i">
          <UiCodeProse size="sm" :markdown="item" />
        </li>
      </ul>
    </section>
  </div>
</template>
<style scoped>
.s-statement {
  --s-gap: var(--s-6);
  margin-top: var(--s-3);
}
.s-statement:empty {
  display: none;
}
.s-statement h3 {
  margin-bottom: var(--s-3);
}
.s-statement ol {
  display: grid;
  gap: var(--s-3);
  list-style: none;
}
.s-statement ol li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s-3);
  align-items: start;
}
.s-statement ol .s-label {
  display: grid;
  place-items: center;
  min-width: var(--s-6);
  aspect-ratio: 1;
  background: var(--s-well);
  color: var(--s-stone);
  border-radius: var(--s-radius-pill);
}
.s-statement :deep(.s-prose.s-prose--sm) {
  font-size: var(--s-text-md);
}
.s-statement ul {
  padding-left: var(--s-5);
  list-style: disc;
}
.s-statement ul li + li {
  margin-top: var(--s-1);
}
.s-statement ul li::marker {
  color: var(--s-stone);
}
.s-solve__examples {
  width: 100%;
  table-layout: fixed;
  border-spacing: 0;
  border-radius: var(--s-radius-sm);
  background: var(--s-code-bg);
  font: 400 var(--s-text-sm) / 1.5 var(--s-font-mono);
}
.s-solve__examples :is(th, td) {
  padding: 0.5625rem var(--s-4);
  line-height: 1.5;
  text-align: left;
  vertical-align: top;
}
.s-solve__examples th:first-child {
  width: 60%;
}
.s-solve__examples td {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  border-top: 1px solid var(--s-line);
}
</style>
