import type { LessonTranslationBlocks } from "./translation.ts";

/** Stored Quiz text and Translation overlays can predate validation. */
export function* quizTextIssues(questions: unknown) {
  if (!Array.isArray(questions)) return;
  for (const [questionIndex, item] of (questions as unknown[]).entries()) {
    if (!item || typeof item !== "object") continue;
    const question = item as Record<string, unknown>;
    const prefix = `questions[${questionIndex}]`;
    const guidance = `Put the snippet in ${prefix}.code with language and source.`;
    if (typeof question.prompt === "string" && question.prompt.includes("```"))
      yield {
        questionIndex,
        patchPath: prefix + ".prompt",
        path: ["questions", questionIndex, "prompt"],
        message: `Quiz prompts cannot contain code fences. ${guidance}`,
      };
    if (!Array.isArray(question.options)) continue;
    for (const [optionIndex, option] of question.options.entries()) {
      if (typeof option !== "string" || !/```|[\r\n\u2028\u2029]/u.test(option)) continue;
      yield {
        questionIndex,
        optionIndex,
        patchPath: `${prefix}.options[${optionIndex}]`,
        path: ["questions", questionIndex, "options", optionIndex],
        message: `Quiz options must be single-line text without code fences. ${guidance}`,
      };
    }
  }
}

export function* translatedQuizTextIssues(blocks: LessonTranslationBlocks) {
  for (const [blockId, block] of Object.entries(blocks)) {
    if (block.type !== "quiz") continue;
    for (const issue of quizTextIssues(block.questions)) yield { ...issue, blockId };
  }
}

export function quizWriteError(
  lessonId: string,
  blockId: string,
  patchPath: string,
  message: string,
) {
  return new RangeError(
    `lessonId ${lessonId}, blockId ${blockId}, patchPath ${patchPath}: ${message}`,
  );
}
