<script setup lang="ts">
import type { ProgressData } from "../../utils/progress-data";
import type { LinkTarget } from "../../ui-types/nav";
import type { ReviewQueue } from "../../ui-types/review";
import type { DashboardNext, TrackRow } from "../../ui-types/dashboard";

const props = withDefaults(
  defineProps<{
    tracks?: TrackRow[];
    dueCount?: number;
    duePracticeCount?: number;
    queueTo?: LinkTarget;
    loadFailed?: boolean;
    firstTrack?: {
      connected: boolean;
      prompt: string;
      connectTo?: LinkTarget;
      browseTo: LinkTarget;
    };
    reading?: { trackId: string; topicIds?: string[]; to?: LinkTarget };
    agentPromptTo?: LinkTarget;
    next?: DashboardNext;
    secondaryReview?: { count: number; href: LinkTarget } | null;
    activity?: ProgressData["activity"];
    activityFailed?: boolean;
    reviews?: ReviewQueue;
    reviewsFailed?: boolean;
    practiceTo: (id: string) => LinkTarget;
    reviewsTo?: LinkTarget;
    progressTo?: LinkTarget;
  }>(),
  {
    duePracticeCount: 0,
    reviewsTo: "/reviews",
    progressTo: "/progress",
    queueTo: "/progress#practice",
  },
);
defineEmits<{ retry: []; retryActivity: []; retryReviews: []; dismissAgentPrompt: [] }>();
const countArgs = useCountArgs();
const active = computed(() =>
  props.tracks?.find((track) => track.trackId === props.reading?.trackId),
);
const { boxes } = useReviewSchedule(() => props.reviews);
</script>
<template>
  <div class="s-dashboard">
    <UiDashboardWeek
      v-if="
        reviews &&
        !reviewsFailed &&
        (tracks?.length || reviews.due.length || reviews.upcoming.length)
      "
      :reviews="reviews"
      :reviews-to="reviewsTo"
    />
    <UiPageHeader v-else-if="!firstTrack" :title="$t('nav.dashboard')" />
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('dashboard.load')">
      <template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiFirstTrack v-else-if="firstTrack" v-bind="firstTrack" />
    <UiDashboardAgenda
      v-else-if="next"
      :next="next"
      :track="active"
      :resume-to="reading?.to"
      :topic-ids="activityFailed ? undefined : reading?.topicIds"
      :reviews="reviewsFailed ? undefined : reviews"
      :practice-to="practiceTo"
      :reviews-to="reviewsTo"
      :progress-to="progressTo"
    />
    <UiSkeletonList v-else variant="cards" :rows="1" />
    <div v-if="(tracks?.length || dueCount) && !loadFailed" class="s-dashboard__reviews">
      <UiButton
        variant="ghost"
        :to="secondaryReview?.href ?? reviewsTo"
        icon-right="arrow-right"
        block
      >
        <span class="s-eyebrow"
          ><UiIcon name="review" :size="18" />{{ $t("dashboard.allReviews")
          }}<span v-if="secondaryReview && dueCount"> · {{ $n(dueCount) }}</span></span
        >
        <span v-if="secondaryReview">{{
          $t("next.reviewOutsideTrack", countArgs(secondaryReview.count))
        }}</span>
        <span v-else>{{
          dueCount ? $t("count.reviews", countArgs(dueCount)) : $t("review.week")
        }}</span>
      </UiButton>
    </div>
    <UiNotice v-if="reviewsFailed" tone="danger" :title="$t('review.load')">
      <template #actions
        ><UiButton @click="$emit('retryReviews')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiNotice v-if="activityFailed" tone="danger" :title="$t('progress.load')">
      <template #actions
        ><UiButton @click="$emit('retryActivity')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <div
      v-if="tracks?.length || activity?.length || duePracticeCount > 0"
      class="s-dashboard__more"
    >
      <details v-if="activity?.length">
        <summary>
          <UiIcon name="clock" :size="18" />{{ $t("progress.history")
          }}<UiIcon name="chevron-down" :size="14" />
        </summary>
        <UiActivityTimeline :items="activity.slice(0, 4)" />
      </details>
      <details v-if="reviews && !reviewsFailed && boxes.some(Boolean)">
        <summary>
          <UiIcon name="box" :size="18" />{{ $t("review.scheduledBoxes")
          }}<UiIcon name="chevron-down" :size="14" />
        </summary>
        <p class="s-muted">{{ $t("review.intervalsHint") }}</p>
        <UiLeitnerRack :counts="boxes" compact />
      </details>
      <UiButton
        v-if="duePracticeCount > 0"
        :to="queueTo"
        size="sm"
        variant="ghost"
        icon="exercise"
        icon-right="arrow-right"
      >
        {{ $t("practiceQueue.link", { count: $n(duePracticeCount) }) }}
      </UiButton>
      <UiButton
        :to="progressTo"
        size="sm"
        variant="ghost"
        icon="progress"
        icon-right="arrow-right"
        >{{ $t("nav.progress") }}</UiButton
      >
    </div>
    <UiTrackRows
      v-if="tracks && tracks.length > (active ? 1 : 0)"
      class="s-dashboard__tracks"
      :tracks="tracks"
      :active-id="active?.trackId"
    />
    <UiCard v-if="agentPromptTo" as="section">
      <div class="s-stack" style="--s-gap: var(--s-3)">
        <p>{{ $t("dashboard.agentOffer") }}</p>
        <div class="s-cluster">
          <UiButton size="sm" icon="plug" :to="agentPromptTo">{{
            $t("dashboard.connect")
          }}</UiButton>
          <UiButton size="sm" variant="ghost" @click="$emit('dismissAgentPrompt')">{{
            $t("dashboard.hideAgentOffer")
          }}</UiButton>
        </div>
      </div>
    </UiCard>
  </div>
</template>
<style scoped>
.s-dashboard {
  max-width: 59rem;
  margin-inline: auto;
  padding-top: clamp(0rem, 6cqi - 2.25rem, var(--s-8));
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
.s-dashboard > :is(.s-notice, .s-next, .s-skeleton-list, .s-dashboard__tracks, .s-card),
.s-dashboard > .s-page-header + .s-agenda {
  margin-top: var(--s-6);
}
.s-dashboard__reviews,
.s-dashboard__more {
  padding-block: var(--s-3);
  border-top: 1px solid var(--s-line);
}
.s-dashboard__reviews .s-button,
.s-dashboard__more .s-button {
  padding-inline: 0;
  border: 0;
  border-radius: var(--s-radius-xs);
  text-align: start;
  min-height: var(--s-control-md);
}
.s-dashboard__reviews :deep(.s-button__text) {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-4);
}
.s-dashboard__reviews .s-eyebrow,
.s-dashboard__more summary {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-dashboard__more {
  display: flex;
  align-items: flex-start;
  gap: var(--s-4);
}
.s-dashboard__more details {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.s-dashboard__more summary {
  font: 500 var(--s-text-xs)/1.5 var(--s-font-mono);
  color: var(--s-stone);
  min-height: var(--s-control-md);
  cursor: pointer;
}
.s-dashboard__more .s-button {
  color: var(--s-stone);
  margin-inline-start: auto;
  gap: var(--s-2);
}
.s-dashboard__more summary::-webkit-details-marker {
  display: none;
}
.s-dashboard__more summary:hover {
  color: var(--s-copper);
}
.s-dashboard__more details[open] summary .s-icon:last-child {
  rotate: 180deg;
}
.s-dashboard__more details[open] > :is(.s-activity, .s-muted, .s-rack) {
  margin-top: var(--s-3);
}
@container s-main (max-width: 37rem) {
  .s-dashboard__reviews :deep(.s-button__text) {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s-1);
    text-wrap: pretty;
  }
  .s-dashboard__reviews .s-button {
    font-size: var(--s-text-xs);
  }
}
@container s-main (40rem < width <= 55rem) {
  .s-dashboard__more {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: var(--s-2);
  }
  .s-dashboard__more .s-button {
    margin-inline-start: 0;
    justify-self: start;
  }
}
@container s-main (max-width: 40rem) {
  .s-dashboard__more {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    padding-block: 0;
  }
  .s-dashboard__more .s-button,
  .s-dashboard__more summary {
    width: 100%;
    min-height: var(--s-control-lg);
  }
  .s-dashboard__more .s-button {
    justify-content: flex-start;
  }
  .s-dashboard__more details {
    border-bottom: 1px solid var(--s-line);
  }
  .s-dashboard__more details[open] {
    padding-bottom: var(--s-4);
  }
  .s-dashboard__more summary .s-icon:last-child,
  .s-dashboard__more .s-button :deep(.s-icon:last-child) {
    margin-inline-start: auto;
  }
}
/* Keep keyboard navigation clear of the sticky app bars. */
@container s-shell (max-width: 52rem) {
  .s-dashboard :deep(:is(a, button, summary)) {
    scroll-margin-block: var(--s-16) calc(var(--s-24) + env(safe-area-inset-bottom));
  }
}
</style>
