<script setup lang="ts">
import type { PublicTrackExercise } from "@startodel/core";
import type {
  ExerciseLesson,
  StepActions,
  StepState,
  TrackExerciseOutcome,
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
const task = computed(() =>
  "steps" in props.body ? props.body.steps[selected.value]! : props.body,
);
const closed = computed(() => props.outcome !== "not-started");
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
            :to="backTo ?? { path: '/tracks/' + track.slug, hash: '#exercises' }"
            icon="arrow-left"
            variant="ghost"
            size="sm"
            >{{ track.title }}</UiButton
          >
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
        <UiProse :markdown="body.introduction" :lang="track.language" />
        <UiProse :markdown="body.statement.goal" :lang="track.language" />
        <UiExerciseStatement :statement="body.statement" :lang="track.language" />
      </section>
      <div class="s-track-exercise__work s-stack" @focusin="pane = 'code'">
        <ol
          v-if="steps.length > 1"
          class="s-cluster s-solve__steps"
          :aria-label="$t('exercisePractice.steps')"
        >
          <li v-for="(item, i) in steps" :key="item.stepId!">
            <UiButton
              size="sm"
              :aria-pressed="selected === i"
              :disabled="checking"
              :icon="item.solved ? 'check' : 'pad'"
              @click="chooseStep(i, $event)"
            >
              {{ $t("exercisePractice.step", { id: $n(i + 1) }) }}
              <span class="s-sr">{{
                item.solved ? $t("exercisePractice.solved") : $t("exercisePractice.unsolved")
              }}</span>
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
          >{{ lesson.title }}</NuxtLinkLocale
        >
      </section>
    </div>
  </div>
</template>
<style scoped>
.s-track-exercise {
  container: exercise / inline-size;
  --s-gap: var(--s-4);
  overflow-wrap: anywhere;
}
.s-track-exercise:not(.is-code) {
  max-width: var(--s-bench-measure);
  margin-inline: auto;
}
.s-track-exercise__head {
  --s-gap: var(--s-2);
  text-transform: none;
  letter-spacing: normal;
}
.s-track-exercise__head .s-button {
  margin-right: auto;
  margin-left: calc(-1 * var(--s-3));
}
.s-track-exercise__label {
  color: var(--s-rose);
}
.s-track-exercise__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--s-6);
}
.s-track-exercise__links {
  --s-gap: var(--s-2);
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-4);
  font-size: var(--s-text-md);
}
.s-solve__steps {
  --s-gap: var(--s-2);
}
.s-track-exercise__switch {
  display: none;
}
@container exercise (min-width: 50rem) {
  .is-code .s-track-exercise__layout {
    grid-template-columns: minmax(0, 3fr) minmax(0, 5fr);
    grid-template-rows: auto 1fr;
    column-gap: var(--s-6);
  }
  .is-code .s-track-exercise__work {
    grid-column: 2;
    grid-row: 1 / 3;
    padding-left: var(--s-6);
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
@container exercise (width < 30rem) {
  .s-track-exercise__head .s-track-exercise__label {
    display: none;
  }
  .s-track-exercise__layout {
    gap: var(--s-4);
    --s-gap: var(--s-3);
  }
  .s-solve__steps {
    --s-gap: var(--s-1);
  }
  .s-solve__steps .s-button {
    padding-inline: var(--s-2);
  }
}
@container s-shell (max-width: 52rem) {
  .s-track-exercise {
    --s-gap: var(--s-3);
    --_bar: var(--s-12);
    --_tabs: calc(var(--s-24) + env(safe-area-inset-bottom));
  }
  .s-track-exercise :deep(.s-page-header) {
    padding-bottom: var(--s-3);
  }
  .s-track-exercise :deep(.s-page-header__main) {
    gap: var(--s-1);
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
