<script setup lang="ts">
import type { DashboardNext } from "../../../ui-types/dashboard";
import {
  sampleActivity,
  sampleReviewQueue,
  sampleReviews,
  sampleTrackRows,
  sampleUser,
  screenPath,
} from "../sample";
const props = defineProps<{ state?: string }>();
const { t } = useI18n();
const countArgs = useCountArgs();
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
  return { ...queue, due: queue.due.filter((review) => !memberIds.has(review.topicId)) };
});
const next = computed<DashboardNext>(() => {
  if (props.state === "review") {
    return {
      title: memberReviews[0]!.title,
      kind: t("next.reviewKind"),
      why: t("count.reviews", countArgs(memberReviews.length)),
      action: t("next.review", memberReviews.length),
      to: screenPath("reviews") + "?state=practice",
    };
  }
  return {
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
    current="dashboard"
    :crumbs="[{ label: $t('nav.dashboard') }]"
  >
    <UiDashboardOverview
      :user="sampleUser"
      :tracks="loaded ? (empty ? [] : sampleTrackRows) : undefined"
      :due-count="loaded ? reviews.due.length : undefined"
      :first-track="
        empty
          ? {
              connected: state === 'waiting',
              prompt: $t('next.buildPrompt', { goals: 'browser internals' }),
              connectTo: screenPath('connect'),
            }
          : undefined
      "
      :continue-track="
        loaded && !empty
          ? {
              ...activeTrack,
              primary: state !== 'review',
              to: screenPath('lesson'),
            }
          : undefined
      "
      :agent-prompt-to="
        loaded && !empty && !agentPromptDismissed ? screenPath('connect') : undefined
      "
      @dismiss-agent-prompt="agentPromptDismissed = true"
      :next="loaded ? next : undefined"
      :secondary-review="
        loaded && !empty ? { count: outsideCount, href: screenPath('reviews') } : null
      "
      :activity="loaded && !empty ? sampleActivity(today) : undefined"
      :reviews="loaded ? reviews : undefined"
      :reviews-to="screenPath('reviews')"
      :progress-to="screenPath('progress')"
    />
  </ShowcaseApp>
</template>
