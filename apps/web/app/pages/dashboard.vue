<script setup lang="ts">
import { privateTrackPath } from "../../shared/locale";
import { settingsDestination } from "../ui-types/product-space";
import { dashboardNext } from "../ui-types/dashboard-next";
import { firstTrackConnectTo } from "../utils/connect-agents";
definePageMeta({ layout: "app" });
const { t, n, locale } = useI18n();
const me = useMe();
const agentPromptDismissed = useCookie<boolean>(
  "startodel-agent-prompt-" + me.value!.profile.userId,
  {
    path: "/",
    sameSite: "lax",
    maxAge: 31536000,
  },
);
const firstPrompt = useFirstTrackPrompt();
useHead({ title: t("nav.dashboard") });
const boardRequest = useDashboard();
const progressRequest = useFetch("/api/progress");
const reviewRequest = useReviewQueue();
const { data, error, refresh } = await boardRequest;
const step = computed(() => data.value?.nextStep);
const [
  { data: featured },
  { data: progress, error: progressError, refresh: retryProgress },
  { data: reviews, error: reviewsError, refresh: retryReviews },
] = await Promise.all([
  useFeaturedTrack(
    () =>
      step.value?.kind === "first-track" ||
      (step.value?.kind === "complete" && !step.value.practice),
  ),
  progressRequest,
  reviewRequest,
]);
const profileTo = "/u/" + useAppConfig().featuredTrack.handle;
const browseTo = computed(() => featured.value?.track?.to ?? profileTo);
refreshWhenTimeZoneArrives(() => retryProgress());
useEmptyDashboardRefresh(
  () => data.value?.tracks.length,
  async (signal) => {
    const status = await $fetch("/api/dashboard/onboarding", { signal, retry: 0 }).catch(
      () => null,
    );
    // Keep the last board on a transient probe failure. The next visible tick retries.
    if (!status || signal.aborted || data.value?.tracks.length) return;
    if (!status.hasTrack && data.value?.hasConnectedAgent === status.hasConnectedAgent) return;
    // Read the board first so the other requests see at least the first Track it saw.
    await refresh({ signal });
    if (!signal.aborted) await Promise.all([retryProgress({ signal }), retryReviews({ signal })]);
  },
);
const levels = computed(() =>
  trackLevels(progress.value?.perTopic ?? [], progress.value?.edges ?? []),
);
const reviewDate = computed(() => {
  if (reviewsError.value || !reviews.value) return;
  const upcoming = reviews.value.upcoming[0];
  if (!upcoming) return null;
  return new Intl.DateTimeFormat(locale.value, {
    day: "numeric",
    month: "long",
    timeZone: reviews.value.timeZone,
  }).format(new Date(upcoming.dueAt));
});
const hero = computed(() => {
  const board = data.value;
  if (!board) return;
  return dashboardNext(board.nextStep, {
    t,
    n,
    dueReviewsCount: board.dueReviewsCount,
    secondaryReview: board.secondaryReview,
    browseTo: browseTo.value,
    agentConnected: board.hasConnectedAgent,
    reviewDate: reviewDate.value,
  });
});
const tracks = computed(() =>
  data.value?.tracks.map((track) => ({
    ...track,
    to: privateTrackPath(track.trackSlug),
    levels: levels.value.get(track.trackId) ?? [],
  })),
);
// A review may point at a learner's own Topic in an enrolled Track. Match the
// learner's Progress memberships, never titles or positions in the global queue.
const reading = computed(() => {
  const board = data.value;
  if (!board) return;
  const { nextStep: current, continueTrack: resume } = board;
  if (!resume && current.kind !== "review" && current.kind !== "study") return;
  const trackId = current.kind === "study" ? current.topic.trackId : board.activeTrackId;
  const track = board.tracks.find((track) => track.trackId === trackId);
  if (!track) return;
  return {
    trackId: track.trackId,
    slug: track.trackSlug,
    topicIds: progress.value?.perTopic
      .filter((topic) => topic.tracks.some((member) => member.id === trackId))
      .map((topic) => topic.id),
    to:
      resume?.lessonId && current.kind !== "study"
        ? { path: "/lessons/" + resume.lessonId, query: { track: resume.slug } }
        : undefined,
  };
});
function practiceTo(id: string) {
  const active = reading.value;
  return {
    path: "/reviews/" + id + "/practice",
    query: active?.topicIds?.includes(id) ? { track: active.slug } : undefined,
  };
}
</script>
<template>
  <UiDashboardOverview
    :tracks="tracks"
    :due-count="data?.dueReviewsCount"
    :load-failed="!!error"
    :first-track="
      data && step?.kind === 'first-track'
        ? {
            connected: data.hasConnectedAgent,
            prompt: firstPrompt,
            connectTo: firstTrackConnectTo,
            browseTo,
          }
        : undefined
    "
    :reading="reading"
    :practice-to="practiceTo"
    :next="hero"
    :secondary-review="data?.secondaryReview"
    :agent-prompt-to="
      data?.tracks.some((track) => track.enrolled) &&
      !data.hasConnectedAgent &&
      !agentPromptDismissed
        ? settingsDestination('/settings/connect', 'learning')
        : undefined
    "
    @dismiss-agent-prompt="agentPromptDismissed = true"
    :activity="progress?.activity"
    :activity-failed="!!progressError"
    :reviews="reviews ?? undefined"
    :reviews-failed="!!reviewsError"
    @retry="refresh()"
    @retry-activity="retryProgress()"
    @retry-reviews="retryReviews()"
  />
</template>
