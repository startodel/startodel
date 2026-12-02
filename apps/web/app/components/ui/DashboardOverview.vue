<script setup lang="ts">
import type { TrackNextAction } from "@startodel/core";
import type { ProgressData } from "../../utils/progress-data";
import type { LinkTarget, NavUser } from "../../ui-types/nav";
import type { ReviewQueue } from "../../ui-types/review";
import type { DashboardNext, TrackRow } from "../../ui-types/dashboard";
/**
 * The Dashboard: the Next Step, then the Owner's Tracks and latest Activity beside what is due.
 * Each part appears when its data arrives.
 */
const props = withDefaults(
  defineProps<{
    user?: NavUser | null;
    /** Absent until the Dashboard has loaded. */
    tracks?: TrackRow[];
    dueCount?: number;
    loadFailed?: boolean;
    /** Shown instead of the Next Step until the first Track exists. */
    firstTrack?: { connected: boolean; prompt: string; connectTo?: LinkTarget };
    continueTrack?: {
      title: string;
      done: number;
      total: number;
      lessonId: string | null;
      nextAction: TrackNextAction;
      to: LinkTarget;
    };
    agentPromptTo?: LinkTarget;
    next?: DashboardNext;
    /** Offer the due Reviews as a second action beside a study step. */
    reviewFirst?: boolean;
    activity?: ProgressData["activity"];
    activityFailed?: boolean;
    reviews?: ReviewQueue;
    reviewsFailed?: boolean;
    reviewsTo?: LinkTarget;
    progressTo?: LinkTarget;
  }>(),
  { reviewsTo: "/reviews", progressTo: "/progress" },
);
defineEmits<{ retry: []; retryActivity: []; retryReviews: []; dismissAgentPrompt: [] }>();
const countArgs = useCountArgs();
const displayDate = useDisplayDate();
const { week, boxes, today } = useReviewSchedule(() => props.reviews);
</script>
<template>
  <div class="s-stack" style="--s-gap: var(--s-8)">
    <UiPageHeader
      :kicker="displayDate(today)"
      :title="
        user ? $t('dashboard.greeting', { name: user.name || user.login }) : $t('nav.dashboard')
      "
      :description="
        tracks
          ? $t('count.tracks', countArgs(tracks.length)) +
            ' · ' +
            $t('count.reviews', countArgs(dueCount ?? 0))
          : undefined
      "
    />
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('dashboard.load')">
      <template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiFirstTrack v-else-if="firstTrack" v-bind="firstTrack" />
    <UiNextUp
      v-else-if="next"
      :title="next.title"
      :kind="next.kind"
      :why="next.why"
      :prompt="next.prompt"
      :tool="next.tool"
    >
      <template v-if="next.to" #actions>
        <UiButton variant="primary" :to="next.to" icon-right="arrow-right">{{
          next.action
        }}</UiButton>
        <UiButton v-if="reviewFirst && dueCount" variant="ghost" :to="reviewsTo">
          {{ $t("next.reviewFirst", countArgs(dueCount)) }}
        </UiButton>
      </template>
    </UiNextUp>
    <UiSkeletonList v-else-if="!continueTrack" variant="cards" :rows="1" />
    <UiCard v-if="continueTrack" variant="raised" as="section" :tag="$t('dashboard.continueTrack')">
      <div class="s-stack" style="--s-gap: var(--s-3)">
        <h2 class="s-title">{{ continueTrack.title }}</h2>
        <p>
          {{
            $t("dashboard.lessonsRead", {
              done: $n(continueTrack.done),
              total: $n(continueTrack.total),
            })
          }}
        </p>
        <p v-if="continueTrack.nextAction.kind === 'finished'">
          {{ $t("dashboard.allRead") }}
        </p>
        <p v-else-if="continueTrack.nextAction.kind === 'awaiting_author'">
          {{ $t("track.awaitingAuthor") }}
        </p>
        <div class="s-cluster">
          <UiButton variant="primary" icon-right="arrow-right" :to="continueTrack.to">
            {{ continueTrack.lessonId ? $t("next.openLesson") : $t("next.openTrack") }}
          </UiButton>
          <UiButton v-if="!next && reviewFirst && dueCount" variant="ghost" :to="reviewsTo">
            {{ $t("next.reviewFirst", countArgs(dueCount)) }}
          </UiButton>
        </div>
      </div>
    </UiCard>
    <div
      v-if="
        tracks?.length ||
        reviews?.due.length ||
        reviews?.upcoming.length ||
        activity?.length ||
        activityFailed ||
        reviewsFailed
      "
      class="s-split"
    >
      <div class="s-stack" style="--s-gap: var(--s-8)">
        <UiNotice v-if="activityFailed" tone="danger" :title="$t('progress.load')">
          <template #actions
            ><UiButton @click="$emit('retryActivity')">{{ $t("common.retry") }}</UiButton></template
          >
        </UiNotice>
        <UiTrackRows v-if="tracks?.length" :tracks="tracks" />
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
        <section v-if="activity?.length" class="s-stack">
          <UiSectionHeading :title="$t('progress.history')" />
          <UiActivityTimeline :items="activity.slice(0, 4)" />
          <div>
            <UiButton variant="ghost" size="sm" :to="progressTo" icon-right="arrow-right">{{
              $t("nav.progress")
            }}</UiButton>
          </div>
        </section>
      </div>
      <aside class="s-stack" :aria-label="$t('nav.reviews')">
        <UiNotice v-if="reviewsFailed" tone="danger" :title="$t('review.load')">
          <template #actions
            ><UiButton @click="$emit('retryReviews')">{{ $t("common.retry") }}</UiButton></template
          >
        </UiNotice>
        <template v-else-if="reviews">
          <section class="s-stack" style="--s-gap: var(--s-3)">
            <UiSectionHeading :level="3" :title="$t('review.due')" :count="reviews.due.length" />
            <UiDueList
              v-if="reviews.due.length"
              :items="reviews.due.slice(0, 4)"
              :today="today"
              :to="reviewsTo"
            />
            <UiEmptyState v-else compact icon="check" :title="$t('review.done')" />
            <UiButton block icon="review" :to="reviewsTo">{{ $t("nav.reviews") }}</UiButton>
          </section>
          <UiReviewSchedule :week="week" :boxes="boxes" compact />
        </template>
        <UiSkeletonList v-else />
      </aside>
    </div>
  </div>
</template>
