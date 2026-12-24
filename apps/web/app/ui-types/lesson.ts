import { privateTrackPath } from "../../shared/locale";
import type { LessonNextStep } from "../../shared/next-step";
import type { PublicBlock } from "@startodel/core";

export type BlockKind =
  | { type: Exclude<PublicBlock["type"], "callout"> }
  | Pick<Extract<PublicBlock, { type: "callout" }>, "type" | "variant">;

export function blockIcon(block: BlockKind) {
  if (block.type === "board") return "diagram";
  if (block.type === "comparison") return "diff";
  return block.type === "callout" ? block.variant : block.type;
}

export function lessonEndAction(
  {
    lessonId,
    topic,
    track,
    step,
    secondaryReview,
    read,
    topicComplete,
    quizPending,
  }: {
    lessonId: string;
    topic: { id: string; title: string };
    track?: { slug: string; title: string };
    step: LessonNextStep;
    secondaryReview?: { title: string; href: string | null } | null;
    read?: boolean;
    topicComplete?: boolean;
    quizPending?: boolean;
  },
  t: (key: string, values?: Record<string, string>) => string,
) {
  const back = "/topics/" + topic.id;
  function destination() {
    if (step.kind === "study" && step.lessonId !== lessonId)
      return {
        label: t("lesson.nextLesson"),
        title: step.title,
        to: { path: "/lessons/" + step.lessonId, query: { track: track?.slug } },
      };
    if (track) {
      const awaiting = step.kind === "awaiting_author" ? step.title : undefined;
      return {
        label: awaiting ? t("lesson.awaitingLesson") : t("lesson.trackDestination"),
        title: awaiting || track.title,
        to: privateTrackPath(track.slug),
      };
    }
    return { label: t("lesson.topicDestination"), title: topic.title, to: back };
  }
  const detail = quizPending
    ? t("lesson.quizPending")
    : topicComplete
      ? t("lesson.topicComplete")
      : undefined;
  return {
    status: read ? [t("lesson.read"), detail].filter(Boolean).join(" · ") : undefined,
    ...destination(),
    // A first enrolled read can create the learner's Review destination.
    review:
      secondaryReview && (!read || secondaryReview.href)
        ? {
            label: t("lesson.reviewDestination", { title: secondaryReview.title }),
            to: secondaryReview.href ?? undefined,
          }
        : undefined,
    back,
    marks: !read,
  };
}
