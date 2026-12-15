<script setup lang="ts">
import type { TrackProgress } from "../../ui-types/track";
import type { LinkTarget } from "../../ui-types/nav";
const props = defineProps<{ data?: TrackProgress; failed?: boolean; exampleTo?: LinkTarget }>();
defineEmits<{ load: [] }>();
const { t } = useI18n();
const track = computed(() => props.data?.perTrack[0]);
const groups = computed(
  () =>
    [
      { key: "solved", label: t("practiceQueue.solved"), icon: "check" },
      { key: "deferred", label: t("trackProgress.deferred"), icon: "clock" },
      { key: "attempted", label: t("trackProgress.attempted"), icon: "exercise" },
      { key: "notStarted", label: t("trackProgress.notStarted"), icon: "pad" },
    ] as const,
);
function lessonTo({ lessonId, blockId }: { lessonId: string; blockId?: string }): LinkTarget {
  return (
    props.exampleTo ?? {
      path: "/lessons/" + lessonId,
      query: { track: track.value?.trackSlug },
      hash: blockId ? "#lesson-block-" + blockId : undefined,
    }
  );
}
const next = computed(() => {
  const step = props.data?.nextStep;
  if (!step) return;
  switch (step.kind) {
    case "study":
      return {
        label: t("next.openLesson"),
        title: step.topic.title,
        to: lessonTo({ lessonId: step.topic.firstLessonId }),
      };
    case "review":
      return { label: t("next.review", 1), title: step.title, to: step.href };
    case "grill":
      return { label: t("next.continue"), title: step.title, to: "/grills/" + step.id };
    case "awaiting_author":
      return { title: t("track.awaitingExplanation") };
    default:
      return { title: t("next.plan") };
  }
});
</script>
<template>
  <UiCollapsible
    icon="progress"
    :title="$t('trackProgress.title')"
    @update:open="$event && $emit('load')"
  >
    <UiNotice v-if="failed" tone="danger" :title="$t('progress.load')">
      <template #actions
        ><UiButton @click="$emit('load')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiPending v-else-if="!data || !track" />
    <div v-else class="s-track-progress s-stack">
      <div class="s-track-progress__head">
        <div>
          <h3 class="s-eyebrow">{{ $t("progress.read") }}</h3>
          <strong class="s-subtitle"
            >{{ $n(track.readCount) }} / {{ $n(track.lessonCount) }}</strong
          >
        </div>
        <div v-if="next" class="s-track-progress__next">
          <div>
            <h3 class="s-eyebrow">{{ $t("next.title") }}</h3>
            <p v-if="next.title">{{ next.title }}</p>
          </div>
          <UiButton v-if="next.to" size="sm" icon-right="arrow-right" :to="exampleTo ?? next.to">{{
            next.label
          }}</UiButton>
        </div>
      </div>
      <UiTable
        v-if="data.perTopic.length"
        dense
        :caption="$t('track.topics')"
        :columns="[
          { key: 'title', label: $t('progress.topic') },
          { key: 'read', label: $t('progress.read') },
          { key: 'level', label: $t('progress.mastery') },
        ]"
        :rows="data.perTopic"
        :row-key="(row) => row.topicId"
      >
        <template #cell-title="{ row }">
          <strong>{{ row.title }}</strong>
          <p v-if="row.practiceLevel !== undefined" class="s-label">
            {{ $t("topic.practiceLevel", { level: $n(row.practiceLevel) }) }}
          </p>
        </template>
        <template #cell-read="{ row }"
          ><span class="s-num">{{ $n(row.readCount) }} / {{ $n(row.lessonCount) }}</span></template
        >
        <template #cell-level="{ row }"
          ><UiMasteryRing :level="row.level" named size="sm"
        /></template>
      </UiTable>
      <div class="s-track-progress__lists">
        <section>
          <h3 class="s-eyebrow">
            {{ $t("trackProgress.reviews") }} · {{ $n(data.dueReviews.length) }}
          </h3>
          <NuxtLinkLocale
            v-for="review in data.dueReviews"
            :key="review.topicId"
            class="s-link"
            :to="
              exampleTo ??
              (review.hasQuiz
                ? {
                    path: '/reviews/' + review.topicId + '/practice',
                    query: { track: track.trackSlug },
                  }
                : '/reviews')
            "
            >{{ review.title }}</NuxtLinkLocale
          >
        </section>
        <section>
          <h3 class="s-eyebrow">
            {{ $t("trackProgress.mistakes") }} · {{ $n(data.quizMistakes.length) }}
          </h3>
          <div
            v-for="q in data.quizMistakes"
            :key="[q.lessonId, q.blockId, q.questionIndex].join('/')"
          >
            <NuxtLinkLocale class="s-link" :to="lessonTo(q)">{{ q.prompt }}</NuxtLinkLocale>
            <p class="s-muted">
              {{ $t("trackProgress.answer", { answer: q.chosen ?? $t("quiz.unknown") }) }}
            </p>
          </div>
        </section>
        <section>
          <h3 class="s-eyebrow">
            {{ $t("trackProgress.due") }} · {{ $n(data.dueExerciseSteps.length) }}
          </h3>
          <NuxtLinkLocale
            v-for="step in data.dueExerciseSteps"
            :key="[step.lessonId, step.blockId, step.stepId].join('/')"
            class="s-link"
            :to="lessonTo(step)"
          >
            {{ step.title
            }}<template v-if="step.stepId">
              · {{ $t("practiceQueue.step", { id: step.stepId }) }}</template
            >
          </NuxtLinkLocale>
        </section>
      </div>
      <section v-if="data.trackExercises?.total" class="s-stack">
        <h3 class="s-eyebrow">{{ $t("trackProgress.exercises") }}</h3>
        <div class="s-cluster">
          <UiBadge icon="check" tone="sage">{{
            $t("trackExercise.solved", {
              count: $n(data.trackExercises.solved),
              total: $n(data.trackExercises.total),
            })
          }}</UiBadge>
          <UiBadge icon="eye">{{
            $t("trackExercise.withHelp", { count: $n(data.trackExercises.solvedWithHelp) })
          }}</UiBadge>
        </div>
      </section>
      <section
        v-if="
          !data.trackExercises?.total || groups.some((group) => data!.exercises[group.key].length)
        "
      >
        <h3 class="s-eyebrow">
          {{
            data.trackExercises?.total ? $t("trackExercise.legacy") : $t("trackProgress.exercises")
          }}
        </h3>
        <div class="s-track-progress__groups">
          <section v-for="group in groups" :key="group.key">
            <h4>
              <UiBadge :icon="group.icon"
                >{{ group.label }} · {{ $n(data.exercises[group.key].length) }}</UiBadge
              >
            </h4>
            <NuxtLinkLocale
              v-for="item in data.exercises[group.key]"
              :key="item.lessonId + item.blockId"
              class="s-link"
              :to="lessonTo(item)"
              >{{ item.title }}</NuxtLinkLocale
            >
          </section>
        </div>
      </section>
    </div>
  </UiCollapsible>
</template>
<style scoped>
.s-track-progress {
  --s-gap: var(--s-5);
  overflow-wrap: anywhere;
  container: summary / inline-size;
}
.s-track-progress__head,
.s-track-progress__next {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--s-3) var(--s-5);
}
.s-track-progress__head {
  justify-content: space-between;
}
.s-track-progress__lists,
.s-track-progress__groups {
  display: grid;
  gap: var(--s-4);
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.s-track-progress__groups {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.s-track-progress section {
  display: grid;
  align-content: start;
  justify-items: start;
  gap: var(--s-2);
}
.s-track-progress > section {
  justify-items: stretch;
  padding-top: var(--s-4);
  border-top: 1px solid var(--s-line);
}
.s-track-progress .s-link {
  display: inline-block;
}
@container summary (width < 48rem) {
  .s-track-progress__groups {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container summary (width < 36rem) {
  .s-track-progress__groups,
  .s-track-progress__lists {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
