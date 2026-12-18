import { privateTrackPath } from "../../shared/locale";
import { primaryReviewCount } from "../../shared/next-step";
import type { DashboardNext } from "./dashboard";
import type { LinkTarget } from "./nav";

/** The dashboard Next Step. `complete` is a catalog the learner has read. */
export type DashboardBoardStep =
  | {
      kind: "study";
      topic: { title: string; firstLessonId: string; trackSlug: string };
    }
  | {
      kind: "awaiting_author";
      topic: { title: string; slug: string; trackSlug: string } | null;
      track?: { title: string; slug: string };
    }
  | { kind: "review"; topicId: string; title: string; href: LinkTarget }
  | { kind: "grill"; id: string; title: string; unanswered: number; waiting: number }
  | { kind: "plan" }
  | {
      kind: "complete";
      practice: { slug: string; title: string; unsolved: number } | null;
    }
  | { kind: "first-track" };

type Translate = (key: string, values?: number | Record<string, unknown>) => string;

export function dashboardNext(
  step: DashboardBoardStep,
  {
    t,
    n,
    dueReviewsCount,
    secondaryReview,
    browseTo,
    agentConnected,
    reviewDate,
  }: {
    t: Translate;
    n: (value: number) => string;
    dueReviewsCount: number;
    secondaryReview: { count: number } | null;
    browseTo: LinkTarget;
    agentConnected: boolean;
    /** A formatted calendar date, null when none is scheduled, omitted when the calendar is unknown. */
    reviewDate?: string | null;
  },
): DashboardNext | undefined {
  switch (step.kind) {
    case "first-track":
      return;
    case "study":
      return {
        mode: "study",
        title: step.topic.title,
        kind: t("next.study"),
        why: t("next.lessonReady"),
        to: {
          path: "/lessons/" + step.topic.firstLessonId,
          query: { track: step.topic.trackSlug },
        },
        action: t("next.openLesson"),
      };
    case "awaiting_author":
      if (!step.topic) {
        if (!step.track) return;
        const track = step.track;
        return {
          title: track.title,
          kind: t("track.awaitingAuthor"),
          why: t("track.awaitingExplanation"),
          to: privateTrackPath(track.slug),
          action: t("next.openTrack"),
        };
      }
      return {
        title: step.topic.title,
        kind: t("track.awaitingAuthor"),
        why: t("next.noLessons"),
        to: privateTrackPath(step.topic.trackSlug),
        action: t("next.openTrack"),
        prompt: t("next.lessonPrompt", { slug: step.topic.slug }),
        tool: "create_lesson",
      };
    case "review": {
      const count = primaryReviewCount(dueReviewsCount, secondaryReview);
      return {
        mode: "review",
        topicId: step.topicId,
        count,
        title: step.title,
        kind: t("next.reviewKind"),
        to: step.href,
        action: t("next.review", step.href === "/reviews" ? count : 1),
      };
    }
    case "grill":
      return {
        title: step.title,
        kind: t("next.grill"),
        why:
          t("grill.unanswered", { count: n(step.unanswered) }) +
          " · " +
          t("grill.waitingCount", { waiting: n(step.waiting) }),
        to: "/grills/" + step.id,
        action: t("next.continue"),
      };
    case "plan":
      return { title: t("next.plan"), prompt: t("next.planPrompt") };
    case "complete": {
      const open = step.practice?.unsolved ?? 0;
      const why = [
        reviewDate === null ? t("next.completeQuiet") : undefined,
        open ? t("track.practiceLeft", { count: open, n: n(open) }) : undefined,
      ]
        .filter(Boolean)
        .join(" ");
      return {
        title: open ? t("track.allRead") : t("dashboard.completed"),
        why: why || undefined,
        to: step.practice
          ? { path: "/tracks/" + step.practice.slug, hash: "#exercises" }
          : browseTo,
        action: step.practice ? t("track.openPractice") : t("homeStart.browse"),
        ...(reviewDate
          ? {
              reviewTo: "/reviews" as const,
              reviewAction: t("next.completeReview", { date: reviewDate }),
            }
          : {}),
        ...(agentConnected
          ? { prompt: t("next.planPrompt"), promptLabel: t("next.planOptional") }
          : {}),
      };
    }
  }
}
