<script setup lang="ts">
import type { TrackProgress } from "../../ui-types/track";
import type { LinkTarget } from "../../ui-types/nav";
const props = defineProps<{
  data?: TrackProgress;
  failed?: boolean;
  exampleTo?: LinkTarget;
  nextLesson?: string;
}>();
defineEmits<{ load: [] }>();
const { t } = useI18n();
const track = computed(() => props.data?.perTrack[0]);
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
      if (step.topic.firstLessonId === props.nextLesson) return;
      return {
        icon: "lesson" as const,
        label: t("next.openLesson"),
        title: step.topic.title,
        to: lessonTo({ lessonId: step.topic.firstLessonId }),
      };
    case "review":
      return {
        icon: "review" as const,
        label: t("next.review", 1),
        title: step.title,
        to: step.href,
      };
    case "grill":
      return {
        icon: "grill" as const,
        label: t("next.continue"),
        title: step.title,
        to: "/grills/" + step.id,
      };
  }
});
</script>
<template>
  <div
    v-if="failed || next || data?.dueReviews.length || data?.quizMistakes.length"
    class="s-track-progress"
    role="group"
    :aria-label="$t('trackProgress.title')"
  >
    <UiNotice v-if="failed" tone="danger" :title="$t('progress.load')">
      <template #actions
        ><UiButton @click="$emit('load')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <template v-else-if="data && track">
      <NuxtLinkLocale v-if="next" class="s-track-progress__next" :to="exampleTo ?? next.to">
        <UiIcon :name="next.icon" />
        <span class="s-label">{{ next.label }}</span>
        <strong>{{ next.title }}</strong>
        <UiIcon name="arrow-right" />
      </NuxtLinkLocale>
      <UiModal
        v-if="data.dueReviews.length > (data.nextStep?.kind === 'review' ? 1 : 0)"
        :title="$t('trackProgress.reviews')"
      >
        <template #trigger>
          <UiButton variant="ghost" size="sm" icon="review" icon-right="chevron-right"
            >{{ $t("trackProgress.reviews") }} · {{ $n(data.dueReviews.length) }}</UiButton
          >
        </template>
        <div class="s-stack">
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
        </div>
      </UiModal>
      <UiModal v-if="data.quizMistakes.length" :title="$t('trackProgress.mistakes')">
        <template #trigger>
          <UiButton variant="ghost" size="sm" icon="list" icon-right="chevron-right"
            >{{ $t("trackProgress.mistakes") }} · {{ $n(data.quizMistakes.length) }}</UiButton
          >
        </template>
        <div class="s-stack">
          <div
            v-for="q in data.quizMistakes"
            :key="[q.lessonId, q.blockId, q.questionIndex].join('/')"
          >
            <NuxtLinkLocale class="s-link" :to="lessonTo(q)">{{ q.prompt }}</NuxtLinkLocale>
            <p class="s-muted">
              {{ $t("trackProgress.answer", { answer: q.chosen ?? $t("quiz.unknown") }) }}
            </p>
          </div>
        </div>
      </UiModal>
    </template>
  </div>
</template>
<style scoped>
.s-track-progress {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--s-2) var(--s-4);
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-3);
  overflow-wrap: anywhere;
}
.s-track-progress__next {
  display: flex;
  flex: 1 1 20rem;
  align-items: center;
  gap: var(--s-3);
  min-height: var(--s-control-md);
  color: var(--s-stone);
}
.s-track-progress__next .s-label {
  flex: none;
  color: inherit;
}
.s-track-progress__next strong {
  color: var(--s-ink);
  font-weight: 550;
}
.s-track-progress__next:hover strong {
  color: var(--s-copper);
}
@container s-main (max-width:55rem) {
  .s-track-progress__next {
    flex-basis: 100%;
  }
}
@container s-main (max-width:44rem) {
  .s-track-progress__next {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: var(--s-1) var(--s-2);
  }
  .s-track-progress__next strong {
    grid-column: 1 / 3;
  }
}
@container s-main (max-width: 36rem) {
  .s-track-progress > .s-button {
    width: 100%;
    padding-inline: 0;
    justify-content: flex-start;
  }
  .s-track-progress > .s-button :deep(.s-icon:last-child) {
    margin-inline-start: auto;
  }
}
</style>
