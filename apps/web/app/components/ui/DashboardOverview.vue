<script setup lang="ts">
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
      completed: number;
      total: number;
      primary: boolean;
      to: LinkTarget;
    };
    agentPromptTo?: LinkTarget;
    next?: DashboardNext;
    secondaryReview?: { count: number; href: LinkTarget } | null;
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
const { t, n } = useI18n();
const topicProgress = computed(
  () =>
    props.continueTrack &&
    t("progress.masteredOf", {
      ...countArgs(props.continueTrack.completed),
      total: n(props.continueTrack.total),
    }),
);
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
      <template v-if="continueTrack?.primary" #default>
        <p class="s-card-title s-clamp-2" :title="continueTrack.title">{{ continueTrack.title }}</p>
        <p>{{ topicProgress }}</p>
      </template>
      <template v-if="next.to" #actions>
        <UiButton variant="primary" :to="next.to" icon-right="arrow-right">{{
          next.action
        }}</UiButton>
        <UiButton v-if="secondaryReview" variant="ghost" :to="secondaryReview.href">
          {{ $t("next.reviewOutsideTrack", countArgs(secondaryReview.count)) }}
        </UiButton>
      </template>
    </UiNextUp>
    <UiSkeletonList v-else variant="cards" :rows="1" />
    <UiCard
      v-if="continueTrack && !continueTrack.primary"
      as="section"
      :tag="$t('dashboard.continueTrack')"
    >
      <div class="s-cluster s-continue" style="--s-gap: var(--s-3)">
        <div class="s-stack" style="--s-gap: var(--s-1)">
          <h2 class="s-card-title s-clamp-2" :title="continueTrack.title">
            {{ continueTrack.title }}
          </h2>
          <p class="s-muted">{{ topicProgress }}</p>
        </div>
        <UiButton icon-right="arrow-right" :to="continueTrack.to">{{
          $t("next.openLesson")
        }}</UiButton>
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
              :time-zone="reviews.timeZone"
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
<style scoped>
.s-continue > .s-stack {
  flex: 1 1 20rem;
  min-width: 0;
}
</style>
