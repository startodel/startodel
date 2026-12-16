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
</script>
<template>
  <div class="s-track-exercise s-stack">
    <div>
      <UiButton
        :to="backTo ?? { path: '/tracks/' + track.slug, hash: '#exercises' }"
        icon="arrow-left"
        variant="ghost"
        size="sm"
        >{{ track.title }}</UiButton
      >
    </div>
    <UiPageHeader
      voice="content"
      :title="body.title || $t('block.exercise')"
      :kicker="body.title ? $t('block.exercise') : undefined"
      :lang="track.language"
    >
      <template #meta>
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
      </template>
    </UiPageHeader>
    <UiProse :markdown="body.introduction" :lang="track.language" />
    <p v-if="closed" class="s-label" role="status">
      <UiIcon name="lock" /> {{ $t("trackExercise.closed") }}
    </p>
    <div class="s-track-exercise__layout">
      <section class="s-stack">
        <h2 class="s-eyebrow s-track-exercise__label">{{ $t("trackExercise.statement") }}</h2>
        <UiProse :markdown="body.statement.goal" :lang="track.language" />
        <UiExerciseStatement
          :statement="body.statement"
          :steps="steps"
          v-model:selected="selected"
          :busy="checking"
          :lang="track.language"
        />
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
      </section>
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
    </div>
  </div>
</template>
<style scoped>
.s-track-exercise__label {
  color: var(--s-rose);
}

.s-track-exercise {
  container: exercise / inline-size;
  --s-gap: var(--s-4);
  overflow-wrap: anywhere;
}
.s-track-exercise__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--s-6);
  padding-top: var(--s-5);
  border-top: 1px solid var(--s-line);
}
.s-track-exercise__links {
  --s-gap: var(--s-2);
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-4);
  font-size: var(--s-text-sm);
}
@container exercise (min-width:50rem) {
  .s-track-exercise__layout {
    grid-template-columns: minmax(16rem, 3fr) minmax(0, 7fr);
    gap: var(--s-8);
  }
}
</style>
