<script setup lang="ts">
import type { DashboardNext } from "../../../ui-types/dashboard";
import {
  sampleActivity,
  sampleReviewQueue,
  sampleReviews,
  sampleTrackRows,
  screenPath,
} from "../sample";
const props = defineProps<{ state?: string }>();
const { t } = useI18n();
const activeTrack = sampleTrackRows[0]!;
const memberReviews = sampleReviews.filter((review) => review.track === activeTrack.title);
const memberIds = new Set(memberReviews.map((review) => "t" + review.ordinal));
const outsideCount = sampleReviews.length - memberReviews.length;
const agentPromptDismissed = ref(false);
const { today } = useReviewSchedule(() => undefined);
const empty = computed(() => props.state === "empty" || props.state === "waiting");
const loaded = computed(() => props.state !== "loading");
const reviews = computed(() => {
  const queue = sampleReviewQueue(today.value);
  if (empty.value) return { ...queue, due: [], upcoming: [] };
  if (props.state === "review") return queue;
  if (props.state === "clear") return { ...queue, due: [] };
  return { ...queue, due: queue.due.filter((review) => !memberIds.has(review.topicId)) };
});
const next = computed<DashboardNext>(() => {
  if (props.state === "author")
    return {
      title: "Streams and backpressure",
      kind: t("track.awaitingAuthor"),
      why: t("next.noLessons"),
      to: screenPath("track"),
      action: t("next.openTrack"),
      prompt: t("next.lessonPrompt", { slug: "streams" }),
      tool: "create_lesson",
    };
  if (props.state === "review") {
    return {
      mode: "review",
      topicId: "t" + memberReviews[0]!.ordinal,
      count: memberReviews.length,
      title: memberReviews[0]!.title,
      kind: t("next.reviewKind"),
      action: t("next.review", 1),
      to: screenPath("reviews") + "?state=practice",
    };
  }
  return {
    mode: "study",
    title: "Streams and backpressure",
    kind: t("next.study"),
    why: t("next.lessonReady"),
    to: screenPath("lesson"),
    action: t("next.openLesson"),
  };
});
</script>
<template>
  <ShowcaseApp
    :tracks="empty ? [] : undefined"
    :due-count="reviews.due.length"
    current="dashboard"
    :crumbs="[{ label: $t('nav.dashboard') }]"
  >
    <UiDashboardOverview
      :tracks="loaded ? (empty ? [] : sampleTrackRows) : undefined"
      :due-count="loaded ? reviews.due.length : undefined"
      :first-track="
        empty
          ? {
              connected: state === 'waiting',
              prompt: $t('next.buildPrompt', { goals: 'browser internals' }),
              connectTo: screenPath('connect'),
              browseTo: screenPath('public-track'),
            }
          : undefined
      "
      :reading="
        loaded && !empty && state !== 'author'
          ? {
              trackId: activeTrack.trackId,
              topicIds: [...memberIds],
              to: state === 'review' ? screenPath('lesson') : undefined,
            }
          : undefined
      "
      :agent-prompt-to="
        loaded && !empty && !agentPromptDismissed ? screenPath('connect') : undefined
      "
      @dismiss-agent-prompt="agentPromptDismissed = true"
      :next="loaded ? next : undefined"
      :secondary-review="
        loaded && !empty && state !== 'clear'
          ? { count: outsideCount, href: screenPath('reviews') }
          : null
      "
      :activity="loaded && !empty ? sampleActivity(today) : undefined"
      :reviews="loaded ? reviews : undefined"
      :practice-to="() => screenPath('reviews') + '?state=practice'"
      :reviews-to="screenPath('reviews')"
      :due-practice-count="loaded && !empty && state !== 'clear' ? 1 : 0"
      :queue-to="screenPath('progress') + '#practice'"
      :progress-to="screenPath('progress')"
    />
  </ShowcaseApp>
</template>
