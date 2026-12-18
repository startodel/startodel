<script setup lang="ts">
import { privateTrackPath } from "../../shared/locale";
import { primaryReviewCount } from "../../shared/next-step";
import type { DashboardNext } from "../ui-types/dashboard";
import { firstTrackConnectTo } from "../utils/connect-agents";
definePageMeta({ layout: "app" });
const { t, n } = useI18n();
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
const { data: featured } = await useFeaturedTrack();
const browseTo = computed(() => featured.value?.to ?? "/u/" + useAppConfig().featuredTrack.handle);
useHead({ title: t("nav.dashboard") });
const [
  { data, error, refresh },
  { data: progress, error: progressError, refresh: retryProgress },
  { data: reviews, error: reviewsError, refresh: retryReviews },
] = await Promise.all([useDashboard(), useFetch("/api/progress"), useReviewQueue()]);
refreshWhenTimeZoneArrives(() => retryProgress());
useEmptyDashboardRefresh(
  () => data.value?.tracks.length,
  async () => {
    // Read the board first so the other requests see at least the first Track it saw.
    await refresh();
    await Promise.all([retryProgress(), retryReviews()]);
  },
);
const levels = computed(() =>
  trackLevels(progress.value?.perTopic ?? [], progress.value?.edges ?? []),
);
const step = computed(() => data.value?.nextStep);
const hero = computed<DashboardNext | undefined>(() => {
  const board = data.value;
  if (!board) return;
  const s = board.nextStep;
  switch (s.kind) {
    case "study":
      return {
        mode: "study",
        title: s.topic.title,
        kind: t("next.study"),
        why: t("next.lessonReady"),
        to: { path: "/lessons/" + s.topic.firstLessonId, query: { track: s.topic.trackSlug } },
        action: t("next.openLesson"),
      };
    case "awaiting_author":
      if (!s.topic)
        return {
          title: s.track.title,
          kind: t("track.awaitingAuthor"),
          why: t("track.awaitingExplanation"),
          to: privateTrackPath(s.track.slug),
          action: t("next.openTrack"),
        };
      return {
        title: s.topic.title,
        kind: t("track.awaitingAuthor"),
        why: t("next.noLessons"),
        to: privateTrackPath(s.topic.trackSlug),
        action: t("next.openTrack"),
        prompt: t("next.lessonPrompt", { slug: s.topic.slug }),
        tool: "create_lesson",
      };
    case "review": {
      const count = primaryReviewCount(board.dueReviewsCount, board.secondaryReview);
      return {
        mode: "review",
        topicId: s.topicId,
        count,
        title: s.title,
        kind: t("next.reviewKind"),
        to: s.href,
        action: t("next.review", s.href === "/reviews" ? count : 1),
      };
    }
    case "grill":
      return {
        title: s.title,
        kind: t("next.grill"),
        why:
          t("grill.unanswered", { count: n(s.unanswered) }) +
          " · " +
          t("grill.waitingCount", { waiting: n(s.waiting) }),
        to: "/grills/" + s.id,
        action: t("next.continue"),
      };
    case "plan":
      return { title: t("next.plan"), prompt: t("next.planPrompt") };
  }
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
        ? '/settings/connect'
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
