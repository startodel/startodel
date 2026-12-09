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
const reviews = computed(() => {
  const queue = sampleReviewQueue(today.value);
  return empty.value ? { ...queue, due: [], upcoming: [] } : queue;
});
const next = computed<DashboardNext>(() => ({
  title: "Streams and backpressure",
  kind: t("next.study"),
  why: t("next.lessonReady"),
  to: screenPath("lesson"),
  action: t("next.openLesson"),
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
              completed: sampleTrackRows[0]!.completed,
              total: sampleTrackRows[0]!.total,
              primary: true,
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
        reviews.due.length ? { count: reviews.due.length, href: screenPath('reviews') } : null
      "
      :activity="loaded && !empty ? sampleActivity(today) : undefined"
      :reviews="loaded ? reviews : undefined"
      :reviews-to="screenPath('reviews')"
      :progress-to="screenPath('progress')"
    />
  </ShowcaseApp>
</template>
