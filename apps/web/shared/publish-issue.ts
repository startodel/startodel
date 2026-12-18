import type { TrackCheckIssue } from "@startodel/core";
import { z } from "zod";

export const PublishIssue = z.object({
  code: z.enum([
    "public_slug_conflict",
    "invite_needs_lesson",
    "audit_unchecked",
    "audit_yellow",
    "audit_red",
    "exercise_audit_unchecked",
    "exercise_audit_yellow",
    "exercise_audit_red",
    "cycle",
    "unknown_slug",
    "topic_without_lessons",
    "lesson_without_blocks",
    "quiz_empty",
    "quiz_too_few_options",
    "quiz_correct_index",
    "quiz_duplicate_options",
    "quiz_option_position_reference",
    "quiz_invalid_text",
    "quiz_term_not_taught",
    "invalid_content",
  ]),
  untaughtTerms: z
    .array(
      z.object({
        term: z.string(),
        optionIndex: z.number().optional(),
        variantIndex: z.number().optional(),
      }),
    )
    .optional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])),
});
export type PublishIssue = z.infer<typeof PublishIssue>;

export function publishIssue(issue: TrackCheckIssue): PublishIssue {
  const { code, slugs, blockId, lessonId, questionIndex } = issue;
  const topic = slugs[0] ?? "";
  switch (code) {
    case "cycle":
      return { code, params: { path: slugs.join(" → ") } };
    case "unknown_slug":
    case "topic_without_lessons":
      return { code, params: { topic } };
    case "lesson_without_blocks":
      return { code, params: { topic, lesson: lessonId! } };
    case "quiz_term_not_taught":
      return {
        code,
        params: { lesson: lessonId!, block: blockId!, question: questionIndex! + 1 },
        untaughtTerms: issue.untaughtTerms,
      };
    case "quiz_option_position_reference":
    case "quiz_invalid_text":
      return { code, params: { lesson: lessonId!, block: blockId!, path: issue.patchPath! } };
    case "quiz_too_few_options":
    case "quiz_correct_index":
    case "quiz_duplicate_options": {
      const params = { topic, lesson: lessonId!, block: blockId! };
      return questionIndex === undefined
        ? { code: "quiz_empty", params }
        : { code, params: { ...params, question: questionIndex + 1 } };
    }
    default:
      return { code: "invalid_content", params: {} };
  }
}
