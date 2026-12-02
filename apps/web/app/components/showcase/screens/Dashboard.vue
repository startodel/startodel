<script setup lang="ts">
import type { DashboardNext } from "../../../ui-types/dashboard";
import {
  sampleActivity,
  sampleReviewQueue,
  sampleTrackRows,
  sampleUser,
  screenPath,
} from "../sample";
const props = defineProps<{ state?: string }>();
const { t } = useI18n();
const agentPromptDismissed = ref(false);
const { today } = useReviewSchedule(() => undefined);
const empty = computed(() => props.state === "empty" || props.state === "waiting");
const loaded = computed(() => props.state !== "loading");
const reviews = computed(() =>
  empty.value ? { due: [], upcoming: [] } : sampleReviewQueue(today.value),
);
// A ready Topic that still needs its first Lesson, so the step carries a prompt for the agent.
const next = computed<DashboardNext>(() => ({
  title: "Streams and backpressure",
  kind: t("track.awaitingAuthor"),
  why: t("next.noLessons"),
  to: screenPath("track"),
  action: t("next.openTrack"),
  prompt: t("next.lessonPrompt", { slug: "node/streams-backpressure" }),
  tool: "create_lesson",
}));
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
              title: sampleTrackRows[0]!.title,
              done: 2,
              total: 6,
              lessonId: 'streams',
              nextAction: { kind: 'lesson', lessonId: 'streams', started: true },
              to: screenPath('lesson'),
            }
          : undefined
      "
      :agent-prompt-to="
        loaded && !empty && !agentPromptDismissed ? screenPath('connect') : undefined
      "
      @dismiss-agent-prompt="agentPromptDismissed = true"
      :next="loaded ? next : undefined"
      review-first
      :activity="loaded && !empty ? sampleActivity(today) : undefined"
      :reviews="loaded ? reviews : undefined"
      :reviews-to="screenPath('reviews')"
      :progress-to="screenPath('progress')"
    />
  </ShowcaseApp>
</template>
