<script setup lang="ts">
import type { TrackExerciseSummary } from "../../ui-types/exercise";
import { studyOrder, type TrackNextAction } from "@startodel/core";
import { openExerciseCount } from "../../ui-types/track-finish";
import { topicStates, type BoardEdge, type BoardTopic } from "../../ui-types/board";
import { trackExercisesPath } from "../../../shared/locale";
import type { ProgrammeLesson, LinkTarget } from "../../ui-types/nav";
import type { TranslationNotice } from "../../ui-types/reading";
import type { TopicDetails } from "../../ui-types/topic";
import type { TrackSummary } from "../../ui-types/track";
/** The Owner and enrolled learner share the same programme and Lesson destination. */
const props = defineProps<{
  track: TrackSummary;
  practiceTo?: LinkTarget;
  topics: BoardTopic[];
  programme?: ProgrammeLesson[];
  exercises?: TrackExerciseSummary[];
  edges: BoardEdge[];
  /** The selected Topic, once it has loaded. */
  details?: TopicDetails | null;
  topicFailed?: boolean;
  nextAction?: TrackNextAction;
  lessonTo?: (lessonId: string) => LinkTarget;
  topicTo?: (topicId: string) => LinkTarget;
  /** The selected Topic fell back or its Translation is stale. */
  topicTranslation?: TranslationNotice;
}>();
defineEmits<{ retryTopic: [] }>();
const practiceLink = computed(() => props.practiceTo ?? trackExercisesPath(props.track.slug));
const selected = defineModel<string>("selected");
const { t, n } = useI18n();
const countArgs = useCountArgs();
const animate = useBoardMotion();
useStudyOutline(
  () =>
    props.track &&
    props.programme && {
      slug: props.track.slug,
      title: props.track.title,
      current: selected.value,
      topics: props.topics,
      edges: props.edges,
      programme: props.programme,
      lessonTo: props.lessonTo,
      topicTo: props.topicTo,
    },
);
const states = computed(() => topicStates(props.topics, props.edges));
const completed = computed(
  () => [...states.value.values()].filter((state) => state === "complete").length,
);
const ordered = computed(() => studyOrder(props.topics, props.edges));
// Browsing another Topic must never retarget the server's next action.
const next = computed(() => {
  const action = props.nextAction;
  if (action?.kind !== "lesson") return;
  const programme = props.programme ?? [];
  const lesson = programme.find((item) => item.id === action.lessonId);
  if (!lesson) return;
  const topic = props.topics.find((item) => item.id === lesson.topicId);
  const siblings = programme.filter((item) => item.topicId === lesson.topicId);
  return { lesson, topic, position: siblings.indexOf(lesson) + 1, total: siblings.length };
});
const progress = computed(() =>
  t("track.readOf", { ...countArgs(completed.value), total: n(props.topics.length) }),
);
// Match the Dashboard and programme rail, including for nearly complete Tracks.
const percent = computed(() =>
  props.topics.length ? Math.floor((100 * completed.value) / props.topics.length) : 0,
);
const read = computed(() => props.topics.reduce((sum, topic) => sum + topic.readCount, 0));
const total = computed(() => props.topics.reduce((sum, topic) => sum + topic.lessonCount, 0));
const ready = computed(
  () =>
    props.exercises?.filter((exercise) => !exercise.locked && exercise.outcome === "not-started")
      .length,
);
const openExercises = computed(() => openExerciseCount(props.exercises));
const graph = ref(false);
</script>
<template>
  <div class="s-stack s-track-overview">
    <section v-if="topics.length" class="s-next-lesson">
      <div v-if="nextAction?.kind === 'lesson'" class="s-next-lesson__action">
        <div class="s-next-lesson__location">
          <span class="s-eyebrow">{{
            nextAction.started ? $t("track.nextLesson") : $t("track.firstLesson")
          }}</span>
          <span v-if="next" class="s-label">{{
            $t("track.position", { index: $n(next.position), total: $n(next.total) })
          }}</span>
        </div>
        <h2 v-if="next" class="s-subtitle" :lang="next.lesson.lang">{{ next.lesson.title }}</h2>
        <p v-if="next?.topic" class="s-next-lesson__context">
          <span class="s-label">{{ next.topic.tag }}</span> {{ next.topic.title }}
        </p>
        <UiButton
          variant="primary"
          size="lg"
          icon="lesson"
          icon-right="arrow-right"
          :to="
            lessonTo?.(nextAction.lessonId) ?? {
              path: '/lessons/' + nextAction.lessonId,
              query: { track: track.slug },
            }
          "
        >
          {{ nextAction.started ? $t("track.continue") : $t("track.startLearning") }}
        </UiButton>
      </div>
      <UiNotice
        v-else-if="nextAction?.kind === 'awaiting_author'"
        :title="$t('track.awaitingAuthor')"
        tone="info"
      >
        {{ $t("track.awaitingExplanation") }}
      </UiNotice>
      <div v-else-if="nextAction?.kind === 'finished'" class="s-next-lesson__action">
        <h2 class="s-subtitle s-cluster">
          <UiIcon name="check" />{{
            openExercises ? $t("track.allRead") : $t("dashboard.completed")
          }}
        </h2>
        <p v-if="openExercises" class="s-next-lesson__context">
          {{ $t("track.practiceLeft", countArgs(openExercises)) }}
        </p>
        <UiButton
          v-if="openExercises"
          variant="primary"
          size="lg"
          icon="exercise"
          icon-right="arrow-right"
          :to="practiceLink"
        >
          {{ $t("track.openPractice") }}
        </UiButton>
      </div>
      <div class="s-next-lesson__progress">
        <div class="s-next-lesson__reading">
          <span>{{ $t("progress.read") }}</span>
          <strong class="s-label">{{ $n(read) }} / {{ $n(total) }}</strong>
        </div>
        <UiProgress v-if="total" :value="read" :max="total" :label="$t('progress.read')" />
        <div class="s-next-lesson__topics s-label">
          <span>{{ progress }}</span>
          <span>{{ $n(percent / 100, { style: "percent" }) }}</span>
        </div>
        <NuxtLinkLocale v-if="exercises?.length" :to="practiceLink" class="s-next-lesson__practice">
          <UiIcon name="exercise" />{{ $t("trackProgress.exercises") }}
          <span class="s-label">{{
            ready
              ? $t("trackPractice.ready", { n: $n(ready) })
              : $t("trackPractice.all", { n: $n(exercises.length) })
          }}</span>
          <UiIcon name="arrow-right" />
        </NuxtLinkLocale>
      </div>
      <slot name="progress" />
    </section>
    <slot v-else name="progress" />
    <UiTrackProgramme
      v-if="topics.length"
      v-model:selected="selected"
      v-model:graph="graph"
      :topics="ordered"
      :titled="track.enrolled && !exercises?.length"
      :states="states"
      :current="next?.lesson.topicId"
    >
      <template #graph>
        <UiTrackBoard
          v-model:selected="selected"
          :topics="topics"
          :edges="edges"
          :flow="animate"
          :label="$t('track.graph')"
          graph-only
        />
      </template>
      <UiEmptyState v-if="!selected" :title="$t('track.details')" icon="track" compact>{{
        $t("track.select")
      }}</UiEmptyState>
      <UiNotice v-else-if="topicFailed" tone="danger" :title="$t('topic.load')"
        ><template #actions
          ><UiButton @click="$emit('retryTopic')">{{ $t("common.retry") }}</UiButton></template
        ></UiNotice
      >
      <UiTopicDetails
        v-else-if="details && details.topic.id === selected"
        :details="details"
        :inline="!graph"
        :next-lesson="next?.lesson.id"
        :track="track.slug"
        :board="topics"
        :selected="topics.find((topic) => topic.id === selected)"
        :state="states.get(selected)"
        :lesson-to="lessonTo"
        :topic-to="topicTo"
        :translation="topicTranslation"
      />
      <UiSkeletonList v-else />
    </UiTrackProgramme>
    <UiEmptyState v-else :title="$t('track.empty')" icon="track" />
    <div class="s-stack">
      <UiTrackSources :sources="track.sources" />
      <slot name="summary" />
    </div>
  </div>
</template>
<style scoped>
.s-track-overview {
  --s-gap: var(--s-6);
  --track-inset: var(--s-8);
  --track-column: clamp(18rem, 37cqi, 25rem);
}
.s-next-lesson {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--track-column);
  align-items: center;
  gap: var(--s-5) calc(2 * var(--track-inset));
  padding: var(--s-6) var(--track-inset);
  border-radius: var(--s-radius-md);
  background: var(--s-surface);
}
.s-next-lesson__action {
  display: grid;
  justify-items: start;
  gap: var(--s-2);
  overflow-wrap: anywhere;
}
.s-next-lesson__location,
.s-next-lesson__reading,
.s-next-lesson__topics {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--s-2) var(--s-4);
}
.s-next-lesson__location .s-eyebrow {
  color: var(--s-copper);
}
.s-next-lesson__action .s-subtitle {
  font-size: clamp(var(--s-text-xl), 2.6cqi, 1.75rem);
  line-height: 1.25;
}
.s-next-lesson__context {
  color: var(--s-muted);
}
.s-next-lesson__context .s-label {
  margin-right: var(--s-1);
}
.s-next-lesson__action .s-button {
  margin-top: var(--s-3);
}
.s-next-lesson__progress {
  min-width: 0;
  position: relative;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.s-next-lesson__progress::before {
  content: "";
  position: absolute;
  inset-block: 0;
  inset-inline-start: calc(-1 * var(--track-inset));
  border-inline-start: 1px solid var(--s-line);
}
.s-next-lesson__reading {
  justify-content: space-between;
  font-weight: 600;
  margin-bottom: var(--s-3);
}
.s-next-lesson__topics {
  justify-content: space-between;
  margin-top: var(--s-2);
}
.s-next-lesson__practice {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  min-height: var(--s-control-md);
  align-items: center;
  gap: var(--s-2);
  font-weight: 600;
  padding-top: var(--s-4);
  margin-top: var(--s-4);
  border-top: 1px solid var(--s-line);
}
.s-next-lesson__practice .s-label {
  text-align: end;
  text-wrap: balance;
  color: var(--s-stone);
}
.s-next-lesson__practice:hover {
  color: var(--s-copper);
}
@container s-main (max-width: 60rem) {
  .s-track-overview {
    --track-inset: var(--s-6);
  }
}
@container s-main (max-width: 44rem) {
  .s-track-overview {
    --track-inset: var(--s-5);
  }
  .s-next-lesson {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-4);
    padding: var(--track-inset);
  }
  .s-next-lesson__progress {
    padding-top: var(--s-4);
    border-top: 1px solid var(--s-line);
  }
  .s-next-lesson__progress::before {
    display: none;
  }
  .s-next-lesson__action .s-button {
    width: 100%;
    margin-top: var(--s-2);
  }
}
@container s-main (max-width: 20rem) {
  .s-track-overview {
    --track-inset: var(--s-3);
  }
  .s-next-lesson__practice {
    gap: var(--s-1);
  }
}
</style>
