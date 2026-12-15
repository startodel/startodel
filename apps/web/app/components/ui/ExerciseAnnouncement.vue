<script setup lang="ts">
import type { PublicExercise } from "@startodel/core";
import type { ExerciseActions, ExercisePractice } from "../../ui-types/exercise";

const props = defineProps<{
  exercise: PublicExercise;
  lessonId: string;
  lang?: string;
  practice: ExercisePractice;
  actions: ExerciseActions;
}>();
const { difficultyLabel } = useLearningLabels();
const { locale } = useI18n();
const form = useId();
const open = ref(false);
const busy = ref(false);
const checking = ref(false);
const failed = ref(false);
const first = computed(() =>
  Math.max(
    0,
    props.practice.steps.findIndex((step) => !step.solved),
  ),
);
const selected = ref(0);
const step = computed(() => props.practice.steps[selected.value]!);
const task = computed(() =>
  "steps" in props.exercise ? props.exercise.steps[selected.value]! : props.exercise,
);
const statement = computed(() => props.exercise.statement);

watch(open, (value) => {
  if (value) {
    checking.value = false;
    selected.value = first.value;
    failed.value = false;
  }
});
async function defer(action: "later" | "done-for-now") {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  const target = action === "later" ? props.practice.steps[first.value]! : step.value;
  const saved = await props.actions.defer(action, target);
  busy.value = false;
  failed.value = !saved;
  if (saved && action === "done-for-now") open.value = false;
}
</script>
<template>
  <div class="s-stack s-announcement">
    <div class="s-stack s-announcement__task">
      <UiProse class="s-announcement__goal" :markdown="statement.goal" />
      <UiProse size="sm" :markdown="exercise.introduction" />
    </div>
    <div class="s-cluster s-label s-exercise-meta" :lang="locale">
      <span><UiIcon name="progress" />{{ difficultyLabel(exercise.difficulty) }}</span>
      <span
        ><UiIcon name="clock" />{{
          $t("lesson.minutes", { n: $n(statement.estimatedMinutes) })
        }}</span
      >
      <UiBadge v-if="practice.steps.every((item) => item.solved)" tone="sage" icon="check">{{
        $t("practiceQueue.solved")
      }}</UiBadge>
    </div>
    <div class="s-cluster" :lang="locale">
      <UiModal v-model:open="open" size="side" :title="statement.goal">
        <template #trigger>
          <UiButton variant="primary" icon-right="arrow-right">{{
            $t("exercisePractice.solve")
          }}</UiButton>
        </template>
        <div class="s-solve" :lang="locale">
          <div class="s-stack s-solve__statement">
            <div class="s-cluster s-label s-exercise-meta">
              <span><UiIcon name="progress" />{{ difficultyLabel(exercise.difficulty) }}</span>
              <span
                ><UiIcon name="clock" />{{
                  $t("lesson.minutes", { n: $n(statement.estimatedMinutes) })
                }}</span
              >
              <UiBadge
                v-if="!('steps' in exercise)"
                :icon="step.solved ? 'check' : 'pad'"
                :tone="step.solved ? 'sage' : 'neutral'"
              >
                {{ step.solved ? $t("practiceQueue.solved") : $t("practiceQueue.unsolved") }}
              </UiBadge>
            </div>
            <UiProse size="sm" :lang="lang" :markdown="exercise.introduction" />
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
            <section v-if="'steps' in exercise">
              <h3 class="s-eyebrow">{{ $t("exercisePractice.steps") }}</h3>
              <ol class="s-cluster s-solve__steps">
                <li v-for="(item, i) in practice.steps" :key="item.stepId!">
                  <UiButton
                    size="sm"
                    :aria-pressed="selected === i"
                    :disabled="checking || busy"
                    :icon="item.solved ? 'check' : 'pad'"
                    @click="selected = i"
                  >
                    {{ $t("practiceQueue.step", { id: $n(i + 1) }) }} ·
                    {{ item.solved ? $t("practiceQueue.solved") : $t("practiceQueue.unsolved") }}
                  </UiButton>
                </li>
              </ol>
            </section>
          </div>
          <UiExerciseStep
            :key="selected"
            v-model:checking="checking"
            :form="form"
            :lesson-id="lessonId"
            :block-id="exercise.id"
            :hash="practice.hash"
            :task="task"
            :step="step"
            :actions="actions"
            :lang="lang"
          />
        </div>
        <template #footer>
          <p v-if="failed" role="alert">{{ $t("exercisePractice.error") }}</p>
          <UiButton :loading="busy" :disabled="checking" @click="defer('done-for-now')">{{
            $t("exercisePractice.done")
          }}</UiButton>
          <UiButton
            variant="primary"
            icon="play"
            :form="form"
            type="submit"
            :loading="checking"
            :disabled="busy"
            >{{ $t("exercisePractice.check") }}</UiButton
          >
        </template>
      </UiModal>
      <span role="status">
        <UiBadge v-if="practice.steps[first]!.queued" icon="check" tone="stone">{{
          $t("exercisePractice.queued")
        }}</UiBadge>
        <UiButton v-else :loading="busy" @click="defer('later')">{{
          $t("exercisePractice.later")
        }}</UiButton>
      </span>
      <p v-if="failed && !open" role="alert">{{ $t("exercisePractice.error") }}</p>
    </div>
  </div>
</template>
<style scoped>
.s-announcement,
.s-solve__statement {
  --s-gap: var(--s-4);
}
.s-announcement__task {
  --s-gap: var(--s-1);
}
.s-announcement__goal {
  font-weight: 600;
}
.s-exercise-meta span {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
.s-solve {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--s-5);
  color: var(--s-ink);
  overflow-wrap: anywhere;
}
.s-solve__statement {
  padding-bottom: var(--s-5);
  border-bottom: 1px solid var(--s-line);
}
.s-solve__statement h3 {
  margin-bottom: var(--s-2);
}
.s-solve__statement ul {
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
  .s-solve__statement {
    --s-gap: var(--s-3);
    padding-bottom: var(--s-3);
  }
  .s-solve__statement h3 {
    margin-bottom: var(--s-1);
  }
  .s-solve {
    gap: var(--s-3);
  }
}
@media (min-width: 56rem) {
  .s-solve {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: var(--s-6);
  }
  .s-solve__statement {
    border: 0;
    border-right: 1px solid var(--s-line);
    padding: 0 var(--s-6) 0 0;
  }
}
</style>
