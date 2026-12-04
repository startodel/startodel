<script setup lang="ts">
import { privateTrackPath } from "../../shared/locale";
import type { DashboardNext } from "../ui-types/dashboard";
definePageMeta({ layout: "app" });
const { t, n } = useI18n();
const countArgs = useCountArgs();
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
        title: s.topic.title,
        kind: t("next.study"),
        why: t("next.lessonReady"),
        to: { path: "/lessons/" + s.topic.firstLessonId, query: { track: s.topic.trackSlug } },
        action: t("next.openLesson"),
      };
    case "awaiting_author":
      return {
        title: s.topic.title,
        kind: t("track.awaitingAuthor"),
        why: t("next.noLessons"),
        to: privateTrackPath(s.topic.trackSlug),
        action: t("next.openTrack"),
        prompt: t("next.lessonPrompt", { slug: s.topic.slug }),
        tool: "create_lesson",
      };
    case "review":
      return {
        title: s.title,
        kind: t("next.reviewKind"),
        why: t("count.reviews", countArgs(board.dueReviewsCount)),
        to: s.href,
        action: t("next.review"),
      };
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
    case "onboarding":
      return { title: t("next.onboarding"), to: "/onboarding", action: t("next.complete") };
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
</script>
<template>
  <UiDashboardOverview
    :user="me?.user"
    :tracks="tracks"
    :due-count="data?.dueReviewsCount"
    :load-failed="!!error"
    :first-track="
      data && step?.kind === 'first-track'
        ? { connected: data.hasConnectedAgent, prompt: firstPrompt }
        : undefined
    "
    :continue-track="
      data?.continueTrack
        ? {
            ...data.continueTrack,
            to: data.continueTrack.lessonId
              ? {
                  path: '/lessons/' + data.continueTrack.lessonId,
                  query: { track: data.continueTrack.slug },
                }
              : privateTrackPath(data.continueTrack.slug),
          }
        : undefined
    "
    :next="
      data?.continueTrack &&
      (step?.kind === 'plan' ||
        (step?.kind === 'study' &&
          step.topic.trackSlug === data.continueTrack.slug &&
          step.topic.firstLessonId === data.continueTrack.lessonId))
        ? undefined
        : hero
    "
    :agent-prompt-to="
      data?.continueTrack && !data.hasConnectedAgent && !agentPromptDismissed
        ? '/onboarding/connect'
        : undefined
    "
    @dismiss-agent-prompt="agentPromptDismissed = true"
    :review-first="step?.kind === 'study'"
    :activity="progress?.activity"
    :activity-failed="!!progressError"
    :reviews="reviews ?? undefined"
    :reviews-failed="!!reviewsError"
    @retry="refresh()"
    @retry-activity="retryProgress()"
    @retry-reviews="retryReviews()"
  />
</template>
