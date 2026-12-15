<script setup lang="ts">
import { MAX_CODE_FILE_LENGTH, MAX_EXERCISE_ANSWER_LENGTH } from "@startodel/core";
import type { Definition } from "../../editor/intelligence";
import type {
  CheckInput,
  ExerciseActions,
  ExerciseHistoryEntry,
  Solution,
  StepState,
  VisibleTask,
} from "../../ui-types/exercise";

const props = defineProps<{
  lessonId: string;
  blockId: string;
  hash: string;
  step: StepState;
  task: VisibleTask;
  actions: ExerciseActions;
  lang?: string;
  form: string;
}>();
const checking = defineModel<boolean>("checking", { required: true });
const { t, locale } = useI18n();
const { user } = useUserSession();
const { starters, text, original, edits, changed } = useExerciseDraft(
  user.value?.id,
  props.lessonId,
  props.blockId,
  props.hash,
  props.step.stepId,
  props.task,
);
const files = props.task.files.filter((file) =>
  ["starter", "readonly", "test"].includes(file.role),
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
const result = ref<ExerciseHistoryEntry>();
const rubric = ref<string[]>();
const explaining = props.task.kind === "explain";
const limit = explaining ? MAX_EXERCISE_ANSWER_LENGTH : MAX_CODE_FILE_LENGTH;
const error = ref<string>();
const expanded = ref(false);
const history = ref<ExerciseHistoryEntry[]>();
const historyError = ref(false);
const date = new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "medium" });

function openFile(target: Definition) {
  const index = files.findIndex((file) => file.path === target.path);
  if (index < 0) return;
  destination.value = target;
  active.value = String(index);
}
function replaceFiles(answer?: Solution) {
  if (text)
    edits.value = {
      answer: answer ? (explaining ? answer.explanation : answer.files[0]!.content) : "",
    };
  else {
    edits.value = Object.fromEntries(
      starters.map(({ path }, i) => [path, answer?.files[i]?.content ?? original[path]!]),
    );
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
async function loadHistory() {
  historyError.value = false;
  history.value = await props.actions.history(props.step);
  historyError.value = !history.value;
}
watch(expanded, (value) => {
  if (value) void loadHistory();
});
function submission(edits: Record<string, string>, assessment?: "got-it" | "not-yet"): CheckInput {
  if (explaining) return assessment ? { answer: edits.answer!, assessment } : { rubric: true };
  if (text) return { prediction: edits.answer! };
  return { files: edits };
}
async function check(assessment?: "got-it" | "not-yet") {
  if (checking.value) return;
  if (text && edits.value.answer!.length > limit) {
    error.value = t("exerciseWorkbench.limit", { limit: limit.toLocaleString(locale.value) });
    return;
  }
  checking.value = true;
  error.value = undefined;
  result.value = undefined;
  const submitted = { ...edits.value };
  const response = await props.actions.check(props.step, submission(submitted, assessment));
  checking.value = false;
  if (typeof response === "string") error.value = response;
  else if (Object.keys(submitted).every((path) => edits.value[path] === submitted[path])) {
    if ("rubric" in response) rubric.value = response.rubric;
    else {
      rubric.value = undefined;
      result.value = response;
      if (expanded.value) void loadHistory();
    }
  }
  await nextTick();
  results.value?.scrollIntoView({ block: "nearest" });
}
</script>
<template>
  <form :id="form" class="s-stack s-exercise-step" @submit.prevent="check()">
    <UiProse v-if="task.instructions" :lang="lang" :markdown="task.instructions" />
    <UiExerciseWorkbench>
      <template #editor>
        <div ref="editor" class="s-stack">
          <UiTabs
            :key="version"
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
                :read-only="file.role !== 'starter'"
                hide-reset
                :destination="destination"
                @change="file.role === 'starter' && (edits[file.path] = $event)"
                @keydown.esc.stop
                @open="openFile"
                @positioned="destination = undefined"
              >
                <span class="s-label">
                  {{
                    file.role === "starter"
                      ? $t("exercisePractice.starter")
                      : file.role === "test"
                        ? $t("exercisePractice.test")
                        : $t("exercisePractice.readonly")
                  }}
                </span>
                <UiButton
                  v-if="starters.length"
                  variant="ghost"
                  size="sm"
                  icon="review"
                  :disabled="!changed"
                  @click="replaceFiles()"
                  >{{ $t("lesson.reset") }}</UiButton
                >
              </UiExerciseEditor>
            </template>
          </UiTabs>
          <UiField
            v-if="text"
            :label="explaining ? $t('exerciseWorkbench.answer') : $t('run.prediction')"
          >
            <UiTextarea v-model="edits.answer" :maxlength="limit" />
          </UiField>
        </div>
      </template>
      <template #actions>
        <UiButton
          v-if="text"
          variant="ghost"
          size="sm"
          icon="review"
          :disabled="!changed"
          @click="replaceFiles()"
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
          size="sm"
          icon="eye"
          :loading="loading === 'solution'"
          :aria-expanded="!!solution"
          @click="solution ? (solution = undefined) : reveal('solution')"
        >
          {{ solution ? $t("exercisePractice.hideSolution") : $t("lesson.solution") }}
        </UiButton>
      </template>
    </UiExerciseWorkbench>
    <div
      v-if="(showHints && hints.length) || solution || helpError"
      ref="help"
      class="s-stack s-exercise-step__help"
      aria-live="polite"
    >
      <p v-if="helpError" role="alert">{{ helpError }}</p>
      <div v-for="(hint, i) in showHints ? hints : []" :key="i" class="s-exercise-step__hint">
        <UiIcon name="tip" /><UiProse size="sm" :lang="lang" :markdown="hint" />
      </div>
      <template v-if="solution">
        <h3 class="s-eyebrow">{{ $t("lesson.solutionTitle") }}</h3>
        <UiCodeViewer
          v-for="file in solution.files"
          :key="file.path"
          :code="file.content"
          :language="file.path.split('.').at(-1)"
          :title="file.path"
        />
        <UiProse size="sm" :lang="lang" :markdown="solution.explanation" />
        <UiButton
          v-if="text || starters.length"
          size="sm"
          icon="copy"
          class="s-exercise-step__insert"
          @click="replaceFiles(solution)"
          >{{ $t("exercisePractice.insert") }}</UiButton
        >
      </template>
    </div>
    <div ref="results" aria-live="polite" aria-atomic="true">
      <p v-if="error" role="alert"><UiIcon name="alert" /> {{ error }}</p>
      <div v-else-if="rubric" class="s-stack">
        <h3 class="s-eyebrow">{{ $t("exercisePractice.rubric") }}</h3>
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
            {{ choice === "got-it" ? $t("practiceQueue.solved") : $t("practiceQueue.unsolved") }}
          </UiButton>
        </div>
      </div>
      <UiBadge v-else-if="explaining && result" :icon="step.solved ? 'check' : 'pad'">
        {{ step.solved ? $t("practiceQueue.solved") : $t("practiceQueue.unsolved") }}
      </UiBadge>
      <UiTestRunner
        v-else-if="!explaining && (!text || result || checking)"
        :running="checking"
        :report="result && 'runResults' in result ? result : undefined"
        :checks="task.checks"
      />
    </div>
    <UiCollapsible v-model:open="expanded" icon="clock" :title="$t('exercisePractice.history')">
      <div class="s-stack">
        <UiButton v-if="historyError" @click="loadHistory">{{ $t("common.retry") }}</UiButton>
        <UiPending v-else-if="!history" />
        <p v-else-if="!history.length">{{ $t("exercisePractice.empty") }}</p>
        <article class="s-stack" v-for="entry in history" :key="entry.id">
          <time class="s-label" :datetime="entry.createdAt">{{
            date.format(new Date(entry.createdAt))
          }}</time>
          <p v-if="entry.versionStatus !== 'current'">{{ $t("exerciseWorkbench.outdated") }}</p>
          <template v-if="'files' in entry">
            <UiCodeViewer
              v-for="(code, path) in entry.files"
              :key="path"
              :code="code"
              :title="path"
              :language="path.split('.').at(-1)"
            />
          </template>
          <p v-else>{{ entry.answer }}</p>
          <UiTestRunner v-if="'runResults' in entry" :report="entry" />
          <UiBadge
            v-else-if="entry.assessment"
            :icon="entry.assessment === 'got-it' ? 'check' : 'pad'"
            >{{
              entry.assessment === "got-it"
                ? $t("practiceQueue.solved")
                : $t("practiceQueue.unsolved")
            }}</UiBadge
          >
          <p v-if="entry.feedback">{{ entry.feedback }}</p>
        </article>
      </div>
    </UiCollapsible>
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
.s-exercise-step :deep(.cm-scroller) {
  max-height: 38dvh;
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
.s-exercise-step__insert {
  justify-self: start;
}
</style>
