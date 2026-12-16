<script setup lang="ts">
import { MAX_CODE_FILE_LENGTH, MAX_EXERCISE_ANSWER_LENGTH } from "@startodel/core";
import type { Definition } from "../../editor/intelligence";
import type {
  CheckInput,
  StepActions,
  ExerciseHistoryEntry,
  Solution,
  StepState,
  VisibleTask,
} from "../../ui-types/exercise";

const props = defineProps<{
  closed?: boolean;
  referenceAnswer?: boolean;
  exerciseId: string;
  hash: string;
  step: StepState;
  task: VisibleTask;
  actions: StepActions;
  lang?: string;
  form: string;
}>();
const checking = defineModel<boolean>("checking", { required: true });
const { t, locale } = useI18n();
const { user } = useUserSession();
const { starters, text, original, edits, changed } = useExerciseDraft(
  user.value?.id,
  props.exerciseId,
  props.hash,
  props.step.stepId,
  props.task,
  props.referenceAnswer,
);
const readOnly = computed(() => props.closed || props.step.solved);
const confirming = ref(false);
const saved = props.step.latest;
function restore(entry: ExerciseHistoryEntry) {
  edits.value = "files" in entry ? { ...entry.files } : { answer: entry.answer };
}
if (saved && (readOnly.value || !changed.value)) restore(saved);
const files = props.task.files.filter(
  (file) =>
    ["starter", "readonly", "test"].includes(file.role) &&
    !(props.referenceAnswer && file.role === "starter" && !file.content.trim()),
);
const sources = computed(() =>
  Object.fromEntries(files.map(({ path, content }) => [path, edits.value[path] ?? content])),
);
const tabs = computed(() =>
  files.map(({ path, role }, i) => ({
    id: String(i),
    label: path,
    icon: role === "starter" ? ("code" as const) : ("lock" as const),
  })),
);
const initialTab = String(
  Math.max(
    0,
    files.findIndex((file) => file.role === "starter"),
  ),
);
const active = ref(initialTab);
const version = ref(0);
const destination = ref<Definition>();
const editor = useTemplateRef("editor");
const results = useTemplateRef("results");
const help = useTemplateRef("help");
const hints = ref<string[]>([]);
const showHints = ref(true);
const nextTier = computed(() => props.step.hintTiers[hints.value.length]);
const solution = ref<Solution>();
const loading = ref<"hint" | "solution">();
const helpError = ref<string>();
// A saved answer unlocks this learner's current-version reference even when
// the draft changes. Only the matching saved answer can still be assessed.
const reference = ref(props.referenceAnswer ? saved?.solution : undefined);
const sameAnswer =
  reference.value && saved && "answer" in saved && saved.answer === edits.value.answer;
const result = ref<ExerciseHistoryEntry | undefined>(
  changed.value && !readOnly.value && !sameAnswer ? undefined : saved,
);
// A Check can close the Exercise while a local edit is still in progress.
watch(readOnly, (closed) => {
  if (closed && props.step.latest) restore(props.step.latest);
});
const rubric = ref<string[]>();
const explaining = props.referenceAnswer || props.task.kind === "explain";
const shownSolution = computed(() => solution.value ?? reference.value);
const answering = props.task.kind === "answer";
const limit = explaining || answering ? MAX_EXERCISE_ANSWER_LENGTH : MAX_CODE_FILE_LENGTH;
const error = ref<string>();
function openFile(target: Definition) {
  const index = files.findIndex((file) => file.path === target.path);
  if (index < 0) return;
  destination.value = target;
  active.value = String(index);
}
function resetFiles() {
  if (text) edits.value = { answer: "" };
  else {
    edits.value = Object.fromEntries(starters.map(({ path }) => [path, original[path]!]));
    active.value = initialTab;
    destination.value = { path: files[Number(initialTab)]!.path, position: 0 };
    version.value++;
  }
  solution.value = undefined;
  nextTick(() => editor.value?.scrollIntoView({ block: "nearest" }));
}
watch(
  edits,
  () => {
    result.value = undefined;
    rubric.value = undefined;
    error.value = undefined;
  },
  { deep: true },
);

async function reveal(kind: "hint" | "solution") {
  if (loading.value) return;
  helpError.value = undefined;
  loading.value = kind;
  if (kind === "hint" && nextTier.value) {
    const hint = await props.actions.hint(props.step, nextTier.value);
    if (hint) hints.value.push(hint);
    else helpError.value = t("exercisePractice.hintError");
  } else {
    solution.value = await props.actions.solution(props.step);
    if (!solution.value) helpError.value = t("lesson.solutionError");
  }
  loading.value = undefined;
  await nextTick();
  help.value?.scrollIntoView({ block: "nearest" });
}
function submission(edits: Record<string, string>, assessment?: "got-it" | "not-yet"): CheckInput {
  if (props.referenceAnswer || answering) return { answer: edits.answer! };
  if (explaining) return assessment ? { answer: edits.answer!, assessment } : { rubric: true };
  if (text) return { prediction: edits.answer! };
  return { files: edits };
}
async function check(assessment?: "got-it" | "not-yet") {
  if (checking.value || readOnly.value || (answering && !edits.value.answer?.trim())) return;
  if (text && edits.value.answer!.length > limit) {
    error.value = t("exerciseWorkbench.limit", { limit: limit.toLocaleString(locale.value) });
    return;
  }
  checking.value = true;
  error.value = undefined;
  const submitted = { ...edits.value };
  const input =
    props.referenceAnswer && assessment && result.value
      ? { attemptId: result.value.id, assessment }
      : submission(submitted, assessment);
  if (!props.referenceAnswer) result.value = undefined;
  const response = await props.actions.check(props.step, input);
  checking.value = false;
  if (
    props.referenceAnswer &&
    typeof response !== "string" &&
    "solution" in response &&
    response.solution
  )
    reference.value = response.solution;
  if (typeof response === "string") error.value = response;
  else if (
    readOnly.value ||
    Object.keys(submitted).every((path) => edits.value[path] === submitted[path])
  ) {
    if ("rubric" in response) rubric.value = response.rubric;
    else {
      rubric.value = undefined;
      result.value = response;
    }
  }
  await nextTick();
  if (result.value?.solution) help.value?.scrollIntoView({ block: "start" });
  else results.value?.scrollIntoView({ block: "nearest" });
}
</script>
<template>
  <form :id="form" class="s-stack s-exercise-step s-exercise-step--page" @submit.prevent="check()">
    <UiProse v-if="task.instructions" :lang="lang" :markdown="task.instructions" />
    <UiExerciseWorkbench>
      <template #editor>
        <div ref="editor" class="s-stack">
          <UiTabs
            :key="version + String(readOnly)"
            v-if="files.length"
            v-model="active"
            :tabs="tabs"
            :label="$t('exercisePractice.files')"
          >
            <template v-for="(file, i) in files" :key="file.path" #[String(i)]>
              <UiExerciseEditor
                :starter="file.content"
                :saved-answer="sources[file.path]"
                :path="file.path"
                :label="file.path"
                :files="sources"
                :language="file.path.split('.').at(-1)!"
                :read-only="referenceAnswer || readOnly || file.role !== 'starter'"
                hide-reset
                :destination="destination"
                @change="!referenceAnswer && file.role === 'starter' && (edits[file.path] = $event)"
                @keydown.esc.stop
                @open="openFile"
                @positioned="destination = undefined"
              >
                <span class="s-label">
                  {{
                    !referenceAnswer && !readOnly && file.role === "starter"
                      ? $t("exercisePractice.starter")
                      : file.role === "test"
                        ? $t("exercisePractice.test")
                        : $t("exercisePractice.readonly")
                  }}
                </span>
                <UiButton
                  v-if="!readOnly && starters.length"
                  variant="ghost"
                  size="sm"
                  icon="review"
                  :disabled="!changed"
                  @click="resetFiles()"
                  >{{ $t("lesson.reset") }}</UiButton
                >
              </UiExerciseEditor>
            </template>
          </UiTabs>
          <UiField
            v-if="answering"
            :label="
              task.mode === 'number'
                ? $t('exercisePractice.numericAnswer')
                : $t('exerciseWorkbench.answer')
            "
          >
            <UiInput
              v-model="edits.answer"
              :readonly="readOnly"
              :maxlength="limit"
              :inputmode="task.mode === 'number' ? 'decimal' : 'text'"
              autocomplete="off"
            />
          </UiField>
          <UiField
            v-else-if="text"
            :label="explaining ? $t('exerciseWorkbench.answer') : $t('run.prediction')"
          >
            <UiTextarea :readonly="readOnly" v-model="edits.answer" :maxlength="limit" />
          </UiField>
        </div>
      </template>
      <template #actions>
        <UiButton
          v-if="!readOnly"
          variant="primary"
          icon="play"
          type="submit"
          :loading="checking"
          :disabled="!!loading || ((explaining || answering) && !edits.answer?.trim())"
        >
          {{
            referenceAnswer
              ? $t("trackExercise.compare")
              : text
                ? $t("exercisePractice.check")
                : $t("trackExercise.run")
          }}
        </UiButton>
        <UiButton
          v-if="text && !readOnly"
          variant="ghost"
          size="sm"
          icon="review"
          :disabled="!changed"
          @click="resetFiles()"
          >{{ $t("lesson.reset") }}</UiButton
        >
        <UiButton
          v-if="step.hintTiers.length"
          size="sm"
          icon="tip"
          :loading="loading === 'hint'"
          :aria-expanded="hints.length ? showHints : undefined"
          @click="nextTier ? reveal('hint') : (showHints = !showHints)"
        >
          {{
            !hints.length
              ? $t("lesson.showHint")
              : nextTier
                ? $t("exercisePractice.nextHint")
                : showHints
                  ? $t("exercisePractice.hideHints")
                  : $t("exercisePractice.showHints")
          }}
        </UiButton>
        <UiButton
          v-if="!reference"
          size="sm"
          icon="eye"
          :disabled="checking"
          :loading="loading === 'solution'"
          :aria-expanded="!!solution"
          @click="
            solution ? (solution = undefined) : !closed ? (confirming = true) : reveal('solution')
          "
        >
          {{ solution ? $t("exercisePractice.hideSolution") : $t("lesson.solution") }}
        </UiButton>
        <UiModal
          v-model:open="confirming"
          size="sm"
          :title="$t('lesson.solution')"
          :description="$t('trackExercise.warning')"
        >
          <template #footer>
            <UiButton @click="confirming = false">{{ $t("common.cancel") }}</UiButton>
            <UiButton
              variant="primary"
              @click="
                confirming = false;
                reveal('solution');
              "
              >{{ $t("trackExercise.confirm") }}</UiButton
            >
          </template>
        </UiModal>
      </template>
    </UiExerciseWorkbench>
    <div
      v-if="(showHints && hints.length) || shownSolution || helpError"
      ref="help"
      class="s-stack s-exercise-step__help"
      aria-live="polite"
    >
      <p v-if="helpError" role="alert">{{ helpError }}</p>
      <div v-for="(hint, i) in showHints ? hints : []" :key="i" class="s-exercise-step__hint">
        <UiIcon name="tip" />
        <div class="s-stack">
          <template v-for="(part, index) in hintParts(hint)" :key="index">
            <UiProse v-if="'markdown' in part" size="sm" :lang="lang" :markdown="part.markdown" />
            <UiCodeViewer v-else v-bind="part" :line-numbers="false" />
          </template>
        </div>
      </div>
      <template v-if="shownSolution">
        <h3 class="s-eyebrow">{{ $t("lesson.solutionTitle") }}</h3>
        <UiCodeViewer
          v-for="file in shownSolution.files"
          :key="file.path"
          :code="file.content"
          :language="file.path.split('.').at(-1)"
          :title="file.path"
        />
        <UiProse size="sm" :lang="lang" :markdown="shownSolution.explanation" />
      </template>
    </div>
    <div ref="results" aria-live="polite" aria-atomic="true">
      <p v-if="error" role="alert"><UiIcon name="alert" /> {{ error }}</p>
      <div
        v-else-if="(rubric || (result?.solution && !result.assessment)) && !readOnly"
        class="s-stack"
      >
        <h3 v-if="rubric" class="s-eyebrow">{{ $t("exercisePractice.rubric") }}</h3>
        <UiProse
          v-for="(criterion, i) in rubric"
          :key="i"
          size="sm"
          :markdown="criterion"
          :lang="lang"
        />
        <div class="s-cluster">
          <UiButton
            v-for="choice in ['got-it', 'not-yet'] as const"
            :key="choice"
            :icon="choice === 'got-it' ? 'check' : 'pad'"
            :disabled="checking || !edits.answer?.trim()"
            @click="check(choice)"
          >
            {{
              choice === "got-it" ? $t("exercisePractice.solved") : $t("exercisePractice.unsolved")
            }}
          </UiButton>
        </div>
      </div>
      <UiBadge
        v-else-if="answering && result"
        :tone="result.assessment === 'got-it' ? 'sage' : 'oxide'"
        :icon="result.assessment === 'got-it' ? 'check' : 'alert'"
      >
        {{
          result.assessment === "got-it"
            ? $t("exercisePractice.correct")
            : $t("exercisePractice.incorrect")
        }}
      </UiBadge>
      <UiBadge v-else-if="explaining && result" :icon="step.solved ? 'check' : 'pad'">
        {{ step.solved ? $t("exercisePractice.solved") : $t("exercisePractice.unsolved") }}
      </UiBadge>
      <UiTestRunner
        v-else-if="!answering && !explaining && (!text || result || checking)"
        :running="checking"
        :report="result && 'runResults' in result ? result : undefined"
        :checks="task.checks"
      />
    </div>
    <UiExerciseHistory :actions="actions" :step="step" :latest="result" />
  </form>
</template>
<style scoped>
.s-exercise-step {
  --s-gap: var(--s-4);
  min-width: 0;
}
@media (max-width: 26rem) {
  .s-exercise-step {
    --s-gap: var(--s-3);
  }
}
.s-exercise-step :deep(.s-tabs) {
  gap: var(--s-3);
  grid-template-columns: minmax(0, 1fr);
}
.s-exercise-step :deep(.s-tabs__tab) {
  font: 500 var(--s-text-xs) / 1.4 var(--s-font-mono);
}
.s-exercise-step :deep(.s-editor__bar) {
  min-height: var(--s-control-md);
}
.s-exercise-step.s-exercise-step--page :deep(.cm-scroller) {
  max-height: 70dvh;
}
.s-exercise-step--page :deep(.s-editor .cm-content),
.s-exercise-step--page :deep(.s-editor .s-editor__fallback) {
  min-height: clamp(18rem, 44dvh, 36rem);
}
.s-exercise-step__help {
  --s-gap: var(--s-3);
}
.s-exercise-step__hint {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s-2);
  align-items: baseline;
  padding: var(--s-3);
  background: var(--s-surface);
  border-radius: var(--s-radius-sm);
}
</style>
