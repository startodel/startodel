import en from "../../i18n/locales/en.json";
import { privateTrackPath, trackExercisesPath } from "../../shared/locale";
import { primaryReviewCount } from "../../shared/next-step";
import type { forUser } from "@startodel/db";

type NextStepState = Awaited<ReturnType<ReturnType<typeof forUser>["getNextStepState"]>>;

// A first Track has no content yet. Prefer a neutral guide to guessing from an
// old stack, grade or login. Ambiguous names need a software cue or version.
export function namesTechnology(text: string) {
  // Repository and document paths can mention a technology without teaching it.
  const value = text.replace(/https?:\/\/\S+/giu, "").trim();
  return (
    /\b(?:node\.?js|javascript|typescript|react\.js|vue\.js|nuxt|golang|csharp|rustlang)\b/iu.test(
      value,
    ) ||
    /^(?:(?:learn|study|изучить|освоить)\s+)?(?:react|python|vue|java|rust|go|sql|postgresql|kotlin)$/iu.test(
      value,
    ) ||
    /\b(?:react|python|vue|java|rust|go|sql|postgresql|kotlin)\s+(?:\d{1,2}\b|programming\b)/iu.test(
      value,
    )
  );
}

export function namesRepository(text: string) {
  return /https:\/\/github\.com\/[\w-]+\/[\w.-]+/iu.test(text);
}

export function nextStep({
  state,
  nextStep: step,
  secondaryReview,
  suggestions,
  profile,
  trackId,
}: NextStepState) {
  const context = { state, secondaryReview };
  switch (step.kind) {
    case "first-track": {
      const goals = profile?.goals.filter((goal) => goal.trim()) ?? [];
      const interests = goals.join(", ");
      return {
        ...context,
        id:
          goals.length && goals.every(namesTechnology)
            ? ("build-track-technology" as const)
            : ("first-steps" as const),
        why: "You have no Tracks yet. Start a Public Track or tell me what you want to learn.",
        prompt: interests
          ? en.next.buildPrompt.replace("{goals}", () => interests)
          : en.next.startPrompt,
      };
    }
    case "grill":
      return {
        ...context,
        id: "grill-session" as const,
        why: `Continue “${step.title}” (${step.id}): ${step.unanswered} unanswered, ${step.waiting} answered and awaiting a Verdict.`,
        label: "Continue grill session",
        href: "/grills/" + step.id,
        sessionId: step.id,
        title: step.title,
        unanswered: step.unanswered,
        waiting: step.waiting,
      };
    case "review": {
      const count = primaryReviewCount(state.dueReviews, secondaryReview);
      return {
        ...context,
        id: "review-loop" as const,
        topicId: step.topicId,
        why: `${count} ${count === 1 ? "topic is" : "topics are"} due for review.`,
        label: count === 1 ? "Review due topic" : "Review due topics",
        href: step.href,
      };
    }
    case "study":
      return {
        ...context,
        id: "agent-workflow" as const,
        why: "Ready to study: " + suggestions.map((t) => `${t.title} (${t.slug})`).join(", "),
        suggestions,
        trackId: step.topic.trackId,
        topicId: step.topic.id,
        lessonId: step.topic.firstLessonId,
      };
    case "awaiting_author":
      if (!step.topic)
        return {
          ...context,
          id: "agent-workflow" as const,
          trackId: step.track.id,
          why: en.track.awaitingExplanation,
          href: privateTrackPath(step.track.slug),
          label: en.next.openTrack,
        };
      return {
        ...context,
        id: "agent-workflow" as const,
        topicId: step.topic.id,
        trackId: step.topic.trackId,
        why: `Write Lessons for ${step.topic.title} (${step.topic.slug}).`,
        authorTopic: step.topic.slug,
      };
    case "plan":
      return {
        ...context,
        id: "agent-workflow" as const,
        why: trackId
          ? "No Topics with Lessons are ready to study in this Track."
          : "No Track Topics are ready. Check for missing prerequisites or plan the next Track.",
        ...(trackId ? {} : { prompt: "Call get_guide and help me plan my next Track." }),
      };
    case "complete": {
      const open = step.practice?.unsolved ?? 0;
      return {
        ...context,
        id: "agent-workflow" as const,
        readingComplete: true as const,
        unsolvedExercises: open,
        why: open
          ? `All Lessons are read. ${open} optional ${open === 1 ? "Exercise is" : "Exercises are"} still open on “${step.practice!.title}”.`
          : "All Lessons are read. Nothing is due today.",
        ...(step.practice
          ? {
              href: trackExercisesPath(step.practice.slug),
              label: "Open practice",
            }
          : { prompt: "Call get_guide and help me plan my next Track." }),
      };
    }
  }
}
