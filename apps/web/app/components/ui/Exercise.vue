<script setup lang="ts">
import {
  MAX_EXERCISE_ANSWER_LENGTH,
  type ExerciseAssessment,
  type ExerciseVersionStatus,
} from "@startodel/core";
import type { ExerciseActions } from "../../ui-types/exercise";
export interface SavedExerciseAnswer {
  answer: string;
  assessment: ExerciseAssessment | null;
  feedback: string | null;
  versionStatus: ExerciseVersionStatus;
  createdAt: string;
}
const props = defineProps<{
  lessonId: string;
  blockId: string;
  readOnly?: boolean;
  canSave?: boolean;
  kind?: "write" | "predict" | "explain";
  attempt?: SavedExerciseAnswer;
  actions?: Pick<ExerciseActions, "history" | "review">;
  saving?: boolean;
  hasSolution?: boolean;
  prompt: string;
  starterCode?: string;
  language?: string;
  hints?: string[];
  /** Empty until the learner reveals it. */
  solution?: string;
  /** The solution is being fetched. */
  revealing?: boolean;
  error?: string;
}>();
defineEmits<{ reveal: []; save: [answer: string]; assess: [assessment: ExerciseAssessment] }>();
const { t, locale } = useI18n();
const task = computed(() => renderExercisePrompt(props.prompt, t("lesson.image"), props));
const codeAnswer = computed(() => (props.kind ?? "write") === "write");
const answer = ref(props.attempt?.answer ?? (codeAnswer.value ? task.value.code : ""));
const saved = computed(() => props.attempt?.answer === answer.value);
const tooLong = computed(() => answer.value.length > MAX_EXERCISE_ANSWER_LENGTH);
const ratings = computed(
  () =>
    [
      { value: "got-it", label: t("exerciseWorkbench.gotIt") },
      { value: "partly", label: t("exerciseWorkbench.partly") },
      { value: "not-yet", label: t("exerciseWorkbench.notYet") },
    ] as const,
);
const opened = ref(0);
const total = computed(() => props.hints?.length ?? 0);
</script>
<template>
  <div class="s-exercise">
    <div class="s-exercise__task">
      <p class="s-exercise__label">
        <UiIcon name="exercise" :size="12" />{{ $t("lesson.yourTurn") }}
      </p>
      <div v-if="task.before" class="s-prose" v-html="task.before" />
      <UiCodeViewer
        v-if="(readOnly || !codeAnswer) && task.code"
        :language="task.language"
        :code="task.code"
      />
      <div v-if="task.after && (readOnly || !codeAnswer)" class="s-prose" v-html="task.after" />
      <p v-if="readOnly" class="s-exercise__note">{{ $t("exerciseWorkbench.publicHint") }}</p>
      <UiExerciseWorkbench
        v-else
        :save="canSave ? (saving ? 'saving' : saved ? 'saved' : 'unsaved') : undefined"
        :saved-at="attempt?.createdAt"
      >
        <template #editor>
          <UiExerciseEditor
            v-if="codeAnswer"
            :key="JSON.stringify([lessonId, blockId, task.language, task.code, locale])"
            :lesson-id="lessonId"
            :block-id="blockId"
            :starter="task.code"
            :saved-answer="attempt?.answer"
            :language="task.language"
            @change="answer = $event"
          />
          <UiField v-else :label="$t('exerciseWorkbench.answer')">
            <UiTextarea v-model="answer" :maxlength="MAX_EXERCISE_ANSWER_LENGTH" />
          </UiField>
          <div v-if="task.after && codeAnswer" class="s-prose" v-html="task.after" />
        </template>
        <template v-if="canSave" #actions>
          <UiButton
            variant="primary"
            :disabled="saving || !answer.trim() || tooLong || saved"
            @click="$emit('save', answer)"
          >
            {{ $t("exerciseWorkbench.saveAnswer") }}
          </UiButton>
          <p v-if="tooLong" class="s-exercise__error" role="alert">
            {{ $t("exerciseWorkbench.limit", { limit: $n(MAX_EXERCISE_ANSWER_LENGTH) }) }}
          </p>
        </template>
      </UiExerciseWorkbench>
      <div
        v-if="canSave && saved && attempt"
        class="s-stack s-exercise__assessment"
        role="group"
        :aria-label="$t('exerciseWorkbench.assess')"
      >
        <p v-if="attempt.versionStatus === 'outdated'" class="s-exercise__note">
          <UiIcon name="clock" :size="12" /> {{ $t("exerciseWorkbench.outdated") }}
        </p>
        <p v-if="attempt.feedback" class="s-exercise__feedback">{{ attempt.feedback }}</p>
        <p>{{ $t("exerciseWorkbench.assess") }}</p>
        <div class="s-cluster">
          <UiButton
            v-for="rating in ratings"
            :key="rating.value"
            size="sm"
            :icon="attempt.assessment === rating.value ? 'check' : undefined"
            :aria-pressed="attempt.assessment === rating.value"
            :disabled="saving"
            @click="$emit('assess', rating.value)"
            >{{ rating.label }}</UiButton
          >
        </div>
      </div>
      <UiExerciseHistory v-if="canSave && actions" :actions="actions" :latest="attempt" />
      <p v-if="error" class="s-exercise__error" role="alert">{{ error }}</p>
    </div>
    <div v-if="total" class="s-exercise__hints">
      <ol v-if="opened" class="s-exercise__list">
        <li v-for="(hint, i) in hints!.slice(0, opened)" :key="i" class="s-exercise__hint">
          <span class="s-exercise__hint-tag">{{ $t("lesson.hint", { index: i + 1 }) }}</span>
          <UiProse :markdown="hint" size="sm" />
        </li>
      </ol>
      <UiButton v-if="opened < total" variant="ghost" size="sm" icon="tip" @click="opened++">
        {{ opened ? $t("lesson.nextHint") : $t("lesson.showHint") }}
        <span class="s-exercise__count">{{ opened }} / {{ total }}</span>
      </UiButton>
    </div>
    <div
      v-if="!readOnly && (!canSave || (attempt && hasSolution))"
      class="s-exercise__solution"
      :class="{ 'is-open': solution }"
    >
      <template v-if="solution">
        <p class="s-exercise__label">
          <UiIcon name="eye" :size="12" />{{ $t("lesson.solutionTitle") }}
        </p>
        <UiProse :markdown="solution" />
      </template>
      <template v-else>
        <div class="s-exercise__sealed" aria-hidden="true"><i v-for="n in 4" :key="n" /></div>
        <div class="s-exercise__reveal">
          <UiButton icon="eye" :loading="revealing" @click="$emit('reveal')">{{
            $t("lesson.solution")
          }}</UiButton>
          <p class="s-exercise__note" role="status">
            {{ $t("lesson.tryFirst") }}
          </p>
        </div>
      </template>
    </div>
  </div>
</template>
<style scoped>
.s-exercise {
  display: grid;
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  overflow: hidden;
}
.s-exercise__task {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  padding: var(--_exercise-pad, var(--s-5));
}
.s-exercise__label,
.s-exercise__hint-tag,
.s-exercise__count {
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
}
.s-exercise__label {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-stone);
}
.s-exercise__hints {
  display: grid;
  justify-items: start;
  gap: var(--s-3);
  padding: 0 var(--_exercise-pad, var(--s-5)) var(--s-4);
}
.s-exercise__list {
  display: grid;
  gap: var(--s-3);
  width: 100%;
  list-style: none;
}
.s-exercise__hint {
  display: grid;
  gap: var(--s-1);
  padding: var(--s-3) var(--s-4);
  border-left: 2px solid var(--s-ochre);
  background: var(--s-surface);
}
.s-exercise__hint-tag {
  color: var(--s-ochre);
}
.s-exercise__count {
  margin-left: var(--s-1);
  color: var(--s-muted);
  letter-spacing: 0.04em;
}
.s-exercise__solution {
  position: relative;
  display: grid;
  gap: var(--s-3);
  padding: var(--_exercise-pad, var(--s-5));
  border-top: 1px dashed var(--s-line-strong);
  background: transparent;
  padding-top: var(--s-4);
}
.s-exercise__solution.is-open {
  border-top-style: solid;
}
.s-exercise__solution.is-open .s-exercise__label {
  color: var(--s-sage);
}
.s-exercise__sealed {
  display: grid;
  gap: var(--s-2);
}
.s-exercise__sealed i {
  height: 0.625rem;
  border-radius: 1px;
  background: repeating-linear-gradient(90deg, var(--s-line) 0 0.5rem, transparent 0.5rem 0.75rem);
}
.s-exercise__sealed i:nth-child(2) {
  width: 82%;
}
.s-exercise__sealed i:nth-child(3) {
  width: 91%;
}
.s-exercise__sealed i:nth-child(4) {
  width: 46%;
}
.s-exercise__reveal {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-3) var(--s-4);
}
.s-exercise__note {
  font-size: var(--s-text-sm);
  color: var(--s-muted);
}
.s-exercise__assessment .s-exercise__note {
  display: flex;
  align-items: baseline;
  gap: var(--s-2);
}
.s-exercise__assessment {
  container: s-assessment / inline-size;
  --s-gap: var(--s-2);
}
@container s-assessment (max-width: 24rem) {
  .s-exercise__assessment .s-cluster {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-2);
  }
}
.s-exercise__feedback {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.s-exercise__error {
  color: var(--s-oxide);
}
</style>
