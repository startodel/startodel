<script setup lang="ts">
import type { PublicTrackExercise } from "@startodel/core";
import type { StepState } from "../../ui-types/exercise";
defineProps<{
  statement: PublicTrackExercise["statement"];
  steps: StepState[];
  busy: boolean;
  lang?: string;
}>();
const selected = defineModel<number>("selected", { required: true });
</script>
<template>
  <div class="s-stack s-statement">
    <section v-if="statement.requirements.length">
      <h3 class="s-eyebrow">{{ $t("exercisePractice.requirements") }}</h3>
      <ul :lang="lang">
        <li v-for="(item, i) in statement.requirements" :key="i">
          <UiProse size="sm" :markdown="item" />
        </li>
      </ul>
    </section>
    <section v-if="statement.examples.length">
      <h3 class="s-eyebrow">{{ $t("exercisePractice.examples") }}</h3>
      <dl v-for="(example, i) in statement.examples" :key="i" class="s-solve__examples">
        <div>
          <dt class="s-label">{{ $t("exercisePractice.input") }}</dt>
          <dd>{{ example.input }}</dd>
        </div>
        <div>
          <dt class="s-label">{{ $t("exercisePractice.output") }}</dt>
          <dd>{{ example.output }}</dd>
        </div>
      </dl>
    </section>
    <section v-if="statement.constraints.length">
      <h3 class="s-eyebrow">{{ $t("exercisePractice.constraints") }}</h3>
      <ul :lang="lang">
        <li v-for="(item, i) in statement.constraints" :key="i">
          <UiProse size="sm" :markdown="item" />
        </li>
      </ul>
    </section>
    <section v-if="steps[0]?.stepId">
      <h3 class="s-eyebrow">{{ $t("exercisePractice.steps") }}</h3>
      <ol class="s-cluster s-solve__steps">
        <li v-for="(item, i) in steps" :key="item.stepId!">
          <UiButton
            size="sm"
            :aria-pressed="selected === i"
            :disabled="busy"
            :icon="item.solved ? 'check' : 'pad'"
            @click="selected = i"
          >
            {{ $t("exercisePractice.step", { id: $n(i + 1) }) }} ·
            {{ item.solved ? $t("exercisePractice.solved") : $t("exercisePractice.unsolved") }}
          </UiButton>
        </li>
      </ol>
    </section>
  </div>
</template>
<style scoped>
.s-statement h3 {
  margin-bottom: var(--s-2);
}
.s-statement ul {
  padding-left: var(--s-5);
  list-style: disc;
}
.s-solve__steps {
  --s-gap: var(--s-2);
}
.s-solve__examples {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-radius: var(--s-radius-sm);
  background: var(--s-code-bg);
  font: 400 var(--s-text-sm) / 1.5 var(--s-font-mono);
}
.s-solve__examples + .s-solve__examples {
  margin-top: var(--s-2);
}
.s-solve__examples dt,
.s-solve__examples dd {
  padding: var(--s-2) var(--s-3);
}
.s-solve__examples dd {
  white-space: pre-wrap;
  border-top: 1px solid var(--s-line);
}
@media (max-width: 26rem) {
  .s-statement h3 {
    margin-bottom: var(--s-1);
  }
}
</style>
