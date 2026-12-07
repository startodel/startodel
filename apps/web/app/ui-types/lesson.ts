import { privateTrackPath } from "../../shared/locale";
import type { LessonNextStep } from "../../shared/next-step";
import type { PublicBlock } from "@startodel/core";

export function blockIcon(block: PublicBlock) {
  if (block.type === "comparison") return "diff";
  return block.type === "callout" ? block.variant : block.type;
}

export function lessonEndAction(
  {
    lessonId,
    topic,
    track,
    step,
    read,
    topicComplete,
    quizPending,
  }: {
    lessonId: string;
    topic: { id: string; title: string };
    track?: { slug: string; title: string };
    step: LessonNextStep;
    read?: boolean;
    topicComplete?: boolean;
    quizPending?: boolean;
  },
  t: (key: string, values?: Record<string, string>) => string,
) {
  const back = "/topics/" + topic.id;
  function destination() {
    switch (step.kind) {
      case "review":
        return { title: t("lesson.reviewDestination", { title: step.title }), to: step.href };
      case "study":
        if (step.lessonId !== lessonId)
          return {
            title: step.title,
            to: { path: "/lessons/" + step.lessonId, query: { track: step.trackSlug } },
          };
        break;
      case "awaiting_author":
        return { title: step.title, to: privateTrackPath(step.trackSlug) };
      case "grill":
        return { title: step.title, to: "/grills/" + step.id };
      case "onboarding":
        return { title: t("next.complete"), to: "/onboarding" };
      case "first-track":
        return { title: t("dashboard.first"), to: "/dashboard" };
    }
    return track
      ? { title: track.title, to: privateTrackPath(track.slug) }
      : { title: topic.title, to: back };
  }
  const { title, to } = destination();
  const detail = quizPending
    ? t("lesson.quizPending")
    : topicComplete
      ? t("lesson.topicComplete")
      : undefined;
  return {
    status: read ? [t("lesson.read"), detail].filter(Boolean).join(" · ") : undefined,
    label: t("lesson.next", { destination: title }),
    to,
    back,
    marks: !read,
    hint: !read,
  };
}
