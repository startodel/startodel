<script setup lang="ts">
import { trackExercisesPath } from "../../../shared/locale";
import type { PublicTrackExercise } from "@startodel/core";
import type {
  ExerciseLesson,
  StepActions,
  StepState,
  TrackExerciseOutcome,
  VisibleTask,
} from "../../ui-types/exercise";
import type { LinkTarget } from "../../ui-types/nav";
const props = defineProps<{
  body: PublicTrackExercise;
  migration?: "legacy" | null;
  track: { title: string; slug: string; language: string };
  hash: string;
  relatedLessons: ExerciseLesson[];
  steps: StepState[];
  outcome: TrackExerciseOutcome;
  actions: StepActions;
  backTo?: LinkTarget;
  lessonTo?: (id: string) => LinkTarget;
}>();
const form = useId();
const { difficultyLabel } = useLearningLabels();
const checking = ref(false);
const selected = ref(
  Math.max(
    0,
    props.steps.findIndex((step) => !step.solved),
  ),
);
const step = computed(() => props.steps[selected.value]!);
const closed = computed(() => props.outcome !== "not-started");
const { t } = useI18n();
function stepLabel(task: VisibleTask) {
  switch (task.kind) {
    case "order":
      return t("trackExercise.order");
    case "answer":
      return task.mode === "number"
        ? t("exercisePractice.numericAnswer")
        : t("exerciseWorkbench.answer");
    case "explain":
      return t("trackExercise.explain");
    case "predict":
      return t("run.prediction");
    default:
      return task.files.find((file) => file.role === "starter")?.path ?? t("block.code");
  }
}
// Promote a short, plain Markdown heading to the Step selector. Keep rich
// headings and single-Step instructions intact in the Markdown renderer.
const navigation = computed(() => {
  if (!("steps" in props.body) || props.steps.length < 2) return [];
  return props.body.steps.map((task, i) => {
    const heading = task.instructions?.match(
      /^#{1,6}[ \t]+([\p{L}\p{N}][\p{L}\p{N} .,:()/–—-]{0,47})\r?\n(?=\s*\S)/u,
    );
    const status = props.steps[i]!.solved
      ? t("exercisePractice.solved")
      : closed.value
        ? t("trackExercise.closedStep")
        : selected.value === i
          ? t("trackExercise.currentStep")
          : t("exercisePractice.unsolved");
    return {
      label: heading?.[1]?.trim() || stepLabel(task),
      status,
      instructions: heading ? task.instructions?.slice(heading[0].length) : task.instructions,
    };
  });
});
const task = computed(() =>
  "steps" in props.body ? props.body.steps[selected.value]! : props.body,
);
// A mixed Exercise can share a runtime across all Steps. Only the current
// Step's editable files need a workbench beside the Statement.
const coding = computed(
  () => props.migration !== "legacy" && task.value.files.some((file) => file.role === "starter"),
);
const pane = ref<"statement" | "code">("code");
const layout = useTemplateRef("layout");
async function showPane(value: "statement" | "code") {
  pane.value = value;
  await nextTick();
  layout.value?.scrollIntoView({ block: "start" });
}
async function chooseStep(index: number, event: MouseEvent) {
  const trigger = event.currentTarget as HTMLElement;
  selected.value = index;
  pane.value = "code";
  await nextTick();
  // The Statement may just have moved from beside the Step to above it.
  trigger.scrollIntoView({ block: "nearest" });
}
function revealFocus(event: FocusEvent) {
  const target = event.target;
  if (target instanceof HTMLElement && target.matches(":focus-visible")) {
    target.scrollIntoView({ block: "nearest" });
  }
}
</script>
<template>
  <div
    class="s-track-exercise s-stack"
    :class="{ 'is-code': coding, 'is-reading': coding && pane === 'statement' }"
    @focusin="revealFocus"
  >
    <UiPageHeader
      voice="content"
      :title="body.title || $t('block.exercise')"
      :lang="track.language"
    >
      <template #kicker>
        <span class="s-track-exercise__head s-cluster">
          <UiButton
            :to="backTo ?? trackExercisesPath(track.slug)"
            icon="arrow-left"
            variant="ghost"
            size="sm"
            >{{ track.title
            }}<span class="s-track-exercise__destination">
              · {{ $t("trackProgress.exercises") }}</span
            ></UiButton
          >
          <span class="s-cluster s-track-exercise__meta">
            <span v-if="body.title" class="s-eyebrow s-track-exercise__label">
              <UiIcon name="exercise" /> {{ $t("block.exercise") }}
            </span>
            <UiBadge v-if="body.difficulty" icon="progress">{{
              difficultyLabel(body.difficulty)
            }}</UiBadge>
            <UiBadge v-if="body.statement.estimatedMinutes" icon="clock">{{
              $t("lesson.minutes", { n: $n(body.statement.estimatedMinutes) })
            }}</UiBadge>
            <UiBadge v-if="outcome === 'solved'" icon="check" tone="sage">{{
              $t("exercisePractice.solved")
            }}</UiBadge>
            <UiBadge v-else-if="outcome === 'solved-with-help'" icon="eye" tone="ochre">{{
              $t("trackExercise.helped")
            }}</UiBadge>
          </span>
        </span>
      </template>
    </UiPageHeader>
    <p v-if="closed" class="s-label" role="status">
      <UiIcon name="lock" /> {{ $t("trackExercise.closed") }}
    </p>
    <div v-if="coding" class="s-track-exercise__switch">
      <UiSegmented
        size="sm"
        :model-value="pane"
        :options="[
          { id: 'statement', label: $t('trackExercise.statement'), icon: 'theory' },
          {
            id: 'code',
            label:
              steps.length > 1
                ? $t('trackExercise.codeStep', { step: $n(selected + 1), total: $n(steps.length) })
                : $t('block.code'),
            icon: 'code',
          },
        ]"
        :label="$t('block.exercise')"
        @update:model-value="showPane"
      />
    </div>
    <div ref="layout" class="s-track-exercise__layout">
      <section class="s-track-exercise__statement s-stack">
        <h2 class="s-eyebrow s-track-exercise__label">{{ $t("trackExercise.statement") }}</h2>
        <UiCodeProse :markdown="body.introduction" :lang="track.language" />
        <UiCodeProse
          class="s-track-exercise__goal"
          :markdown="body.statement.goal"
          :lang="track.language"
        />
        <UiExerciseStatement :statement="body.statement" :lang="track.language" />
      </section>
      <div class="s-track-exercise__work s-stack" @focusin="pane = 'code'">
        <ol
          v-if="steps.length > 1"
          class="s-solve__steps"
          :aria-label="$t('exercisePractice.steps')"
        >
          <li v-for="(item, i) in navigation" :key="steps[i]!.stepId!">
            <UiButton
              variant="ghost"
              block
              :aria-pressed="selected === i"
              :aria-current="selected === i ? 'step' : undefined"
              :disabled="checking"
              @click="chooseStep(i, $event)"
            >
              <span class="s-sr">{{ $t("exercisePractice.step", { id: $n(i + 1) }) }}</span>
              <span
                class="s-solve__number"
                :class="{ 'is-solved': steps[i]!.solved }"
                aria-hidden="true"
              >
                <UiIcon v-if="steps[i]!.solved" name="check" />
                <template v-else>{{ $n(i + 1) }}</template>
              </span>
              <span class="s-solve__copy">
                <strong>{{ item.label }}</strong>
                <span>{{ item.status }}</span>
              </span>
            </UiButton>
          </li>
        </ol>
        <!-- Keep only visited Steps, including their cursor, drafts and feedback.
             Switching narrow panes only changes visibility. -->
        <KeepAlive>
          <UiExerciseStep
            :key="selected"
            v-model:checking="checking"
            :form="form"
            :hash="hash"
            :exercise-id="body.id"
            :step="step"
            :task="task"
            :instructions="navigation[selected]?.instructions ?? task.instructions"
            :reference-answer="migration === 'legacy'"
            :actions="actions"
            :closed="closed"
            :lang="track.language"
          />
        </KeepAlive>
      </div>
      <section v-if="relatedLessons.length" class="s-stack s-track-exercise__links">
        <h2 class="s-eyebrow">{{ $t("trackExercise.related") }}</h2>
        <NuxtLinkLocale
          v-for="lesson in relatedLessons"
          :key="lesson.id"
          class="s-link"
          :to="
            lessonTo?.(lesson.id) ?? {
              path: '/lessons/' + lesson.id,
              query: { track: track.slug },
            }
          "
          ><UiIcon name="lesson" /><span>{{ lesson.title }}</span></NuxtLinkLocale
        >
      </section>
    </div>
  </div>
</template>
<style scoped>
.s-track-exercise {
  container: exercise / inline-size;
  --s-gap: var(--s-6);
  margin-top: calc(-1 * var(--s-2));
  overflow-wrap: anywhere;
}
.s-track-exercise:not(.is-code) {
  max-width: 46.25rem;
  margin-inline: auto;
}
.s-track-exercise:not(.is-code) :deep(.s-page-header) {
  padding-bottom: 1.375rem;
}
.s-track-exercise__head {
  --s-gap: var(--s-2);
  text-transform: none;
  letter-spacing: normal;
}
.s-track-exercise:not(.is-code) .s-track-exercise__head {
  flex-direction: column;
  align-items: start;
  row-gap: var(--s-4);
}
.s-track-exercise__head .s-button {
  margin-right: auto;
  margin-left: calc(-1 * var(--s-3));
  color: var(--s-stone);
}
.s-track-exercise__label {
  color: var(--s-rose);
}
.s-track-exercise__meta .s-track-exercise__label {
  margin-right: var(--s-2);
}
.s-track-exercise__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--s-6);
}
.s-track-exercise__statement {
  --s-gap: var(--s-3);
}
.s-track-exercise__goal {
  font-weight: 530;
  text-wrap: pretty;
}
.is-code .s-track-exercise__statement > .s-code-prose :deep(.s-prose) {
  font-size: var(--s-text-lg);
}
.s-track-exercise__links {
  --s-gap: 0px;
  border-top: 1px solid var(--s-line);
  padding-top: 1.375rem;
  font-size: var(--s-text-md);
}
.s-track-exercise__links h2 {
  margin-bottom: var(--s-2);
}
.s-track-exercise__links .s-link {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  min-height: var(--s-control-sm);
  width: fit-content;
}
.s-solve__steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: var(--s-1);
  padding: var(--s-1);
  border-radius: var(--s-radius-md);
  background: var(--s-sidebar);
  list-style: none;
}
.s-solve__steps .s-button {
  height: 100%;
  min-height: 3.75rem;
  padding: var(--s-2) var(--s-3);
  border-radius: var(--s-radius-sm);
  justify-content: start;
  color: var(--s-muted);
  text-align: left;
}
.s-solve__steps .s-button[aria-current] {
  background: var(--s-raised);
  box-shadow: var(--s-shadow-contact);
  color: var(--s-copper);
}
.s-solve__steps :deep(.s-button__text) {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-solve__number {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 1.625rem;
  aspect-ratio: 1;
  border-radius: var(--s-radius-pill);
  border: 1px solid var(--s-line-strong);
}
[aria-current] .s-solve__number {
  background: var(--s-copper);
  color: var(--s-on-copper);
  border-color: transparent;
}
.s-solve__number.is-solved {
  background: var(--s-success);
  color: var(--s-sage);
  border-color: transparent;
}
.s-solve__copy {
  display: grid;
  gap: var(--s-1);
  font-size: var(--s-text-xs);
}
.s-solve__copy strong {
  color: var(--s-ink);
  font: 570 var(--s-text-md) / 1.3 var(--s-font-read);
}
.s-track-exercise__switch {
  display: none;
}
@container exercise (min-width: 42rem) {
  .s-track-exercise :deep(.s-page-header__title) {
    font-size: var(--s-text-3xl);
  }
}
@container exercise (min-width: 50rem) {
  .is-code :deep(.s-page-header) {
    padding-bottom: var(--s-6);
  }
  .is-code .s-track-exercise__layout {
    grid-template-columns: minmax(0, 37.75fr) minmax(0, 62.25fr);
    grid-template-rows: auto 1fr;
    column-gap: 0;
  }
  .is-code :is(.s-track-exercise__statement, .s-track-exercise__links) {
    margin-right: var(--s-8);
  }
  .is-code .s-track-exercise__work {
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: stretch;
    align-content: start;
    --s-gap: 1.125rem;
    padding-left: calc(var(--s-8) + var(--s-1));
    border-left: 1px solid var(--s-line);
  }
}
@container exercise (width < 50rem) {
  .s-track-exercise__switch {
    display: grid;
    position: sticky;
    top: var(--_bar, 0px);
    z-index: 1;
    background: var(--s-bg);
    padding-block: var(--s-2);
    margin-block: calc(-1 * var(--s-2));
  }
  .s-track-exercise__switch :deep(.s-segmented__option) {
    flex: 1;
  }
  .is-code:not(.is-reading) :is(.s-track-exercise__statement, .s-track-exercise__links),
  .is-reading .s-track-exercise__work {
    display: none;
  }
  .is-code .s-track-exercise__layout {
    --_switch: var(--s-16);
  }
}
@container exercise (width < 34rem) {
  .is-code .s-track-exercise__head :is(.s-track-exercise__label, .s-track-exercise__destination) {
    display: none;
  }
  .s-track-exercise__layout {
    gap: var(--s-5);
    --s-gap: var(--s-3);
  }
  .s-track-exercise .s-track-exercise__statement > .s-code-prose :deep(.s-prose) {
    font-size: var(--s-text-lg);
    line-height: 1.5;
  }
  .s-solve__steps {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.25rem), 1fr));
  }
  .s-solve__steps .s-button {
    justify-content: center;
    text-align: center;
    padding: var(--s-1);
  }
  .s-solve__steps :deep(.s-button__text) {
    flex-direction: column;
    gap: var(--s-1);
  }
  .s-solve__number {
    width: 1.375rem;
    font-size: var(--s-text-xs);
  }
  .s-solve__copy strong {
    font-size: var(--s-text-sm);
  }
  .s-solve__copy > span {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
}
@container s-shell (max-width: 52rem) {
  .s-track-exercise {
    --s-gap: var(--s-4);
    --_bar: var(--s-12);
    --_tabs: calc(var(--s-24) + env(safe-area-inset-bottom));
    margin-top: -0.625rem;
  }
  .s-track-exercise:not(.is-code) .s-track-exercise__head {
    row-gap: var(--s-2);
  }
  .s-track-exercise:not(.is-code) :deep(.s-page-header) {
    padding-bottom: var(--s-5);
  }
  .s-track-exercise.is-code :deep(.s-page-header) {
    padding-bottom: 0;
    border-bottom: 0;
  }
  .s-track-exercise :deep(.s-page-header__main) {
    gap: var(--s-2);
  }
}
/* Account for both sticky controls when revealing focus, help or results. */
.s-track-exercise__layout,
.s-track-exercise
  :deep(:is(a, button, input, textarea, [contenteditable], [tabindex], [aria-live])) {
  scroll-margin-block-start: calc(var(--_bar, 0px) + var(--_switch, 0px) + var(--s-2));
  scroll-margin-block-end: var(--_tabs, 0px);
}
</style>
