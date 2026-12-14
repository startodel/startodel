<script setup lang="ts">
import type { ProgressData } from "../../utils/progress-data";
import type { LinkTarget } from "../../ui-types/nav";
import type { ReviewQueue } from "../../ui-types/review";
import type { DashboardNext, TrackRow } from "../../ui-types/dashboard";

const props = withDefaults(
  defineProps<{
    tracks?: TrackRow[];
    dueCount?: number;
    loadFailed?: boolean;
    firstTrack?: { connected: boolean; prompt: string; connectTo?: LinkTarget };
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
    reviewsTo: "/reviews",
    progressTo: "/progress",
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
    <UiPageHeader v-else :title="$t('nav.dashboard')" />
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
      <span class="s-eyebrow"
        ><UiIcon name="review" :size="18" />{{ $t("dashboard.allReviews")
        }}<span v-if="secondaryReview && dueCount"> · {{ $n(dueCount) }}</span></span
      >
      <UiButton
        v-if="secondaryReview"
        variant="ghost"
        :to="secondaryReview.href"
        icon-right="arrow-right"
      >
        {{ $t("next.reviewOutsideTrack", countArgs(secondaryReview.count)) }}
      </UiButton>
      <UiButton v-else variant="ghost" :to="reviewsTo" icon-right="arrow-right">
        {{ dueCount ? $t("count.reviews", countArgs(dueCount)) : $t("review.week") }}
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
    <div v-if="tracks?.length || activity?.length" class="s-dashboard__more">
      <details v-if="activity?.length">
        <summary>
          <UiIcon name="clock" />{{ $t("progress.history")
          }}<UiIcon name="chevron-down" :size="14" />
        </summary>
        <UiActivityTimeline :items="activity.slice(0, 4)" />
      </details>
      <details v-if="reviews && !reviewsFailed && boxes.some(Boolean)">
        <summary>
          {{ $t("review.scheduledBoxes") }}<UiIcon name="chevron-down" :size="14" />
        </summary>
        <p class="s-muted">{{ $t("review.intervalsHint") }}</p>
        <UiLeitnerRack :counts="boxes" compact />
      </details>
      <UiButton :to="progressTo" size="sm" variant="ghost" icon-right="arrow-right">{{
        $t("nav.progress")
      }}</UiButton>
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
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2) var(--s-4);
  padding-block: var(--s-3);
  border-top: 1px solid var(--s-line);
}
.s-dashboard__reviews .s-eyebrow,
.s-dashboard__more summary {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
.s-dashboard__more summary {
  font: 500 var(--s-text-xs)/1.5 var(--s-font-mono);
  color: var(--s-stone);
  min-height: var(--s-control-md);
  cursor: pointer;
}
.s-dashboard__more summary::-webkit-details-marker {
  display: none;
}
.s-dashboard__more summary:hover {
  color: var(--s-copper);
}
.s-dashboard__more details[open] {
  flex-basis: 100%;
  min-width: 0;
}
.s-dashboard__more details[open] summary .s-icon:last-child {
  rotate: 180deg;
}
.s-dashboard__more details[open] > :is(.s-activity, .s-muted, .s-rack) {
  margin-top: var(--s-3);
}
@container s-main (max-width:37rem) {
  .s-dashboard__more,
  .s-dashboard__reviews {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }
  .s-dashboard__more details {
    width: 100%;
  }
  .s-dashboard__reviews .s-button,
  .s-dashboard__more .s-button {
    padding-left: 0;
    text-align: left;
  }
}
</style>
