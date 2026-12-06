import MarkdownIt from "markdown-it";
import type { LessonTranslationBlocks } from "./translation.ts";

// Recognize markup even when its destination is unsafe. These tokens are only inspected.
const markup = new MarkdownIt("zero", { html: true }).enable([
  "emphasis",
  "backticks",
  "link",
  "image",
  "autolink",
  "html_inline",
  "strikethrough",
]);
markup.validateLink = () => true;

function invalidText(text: string) {
  if (/[\r\n\u2028\u2029]/u.test(text)) return "Keep Quiz text on one line.";
  if (/^\s*(?:[-*+]\s|\d+[.)]\s|#{1,6}(?:\s|$)|>|~{3}|(?:-{3,}|_{3,}|\*{3,})\s*$)/u.test(text))
    return "Remove block markup from the Quiz text.";
  // Reference links and malformed destinations can survive Markdown parsing as literal text.
  if (text.includes("[")) {
    const prose = text.replace(/`[^`]*`/g, "…");
    if (/\[[^[\]]*\](?:\(|\[)|^\s*\[[^[\]]+\]:\s/u.test(prose))
      return "Remove links and images from the Quiz text.";
  }
  for (const token of markup.parseInline(text, {})[0]?.children ?? []) {
    switch (token.type) {
      case "text":
        if (/`|\*\*|~~/.test(token.content)) return "Use matched inline delimiters.";
        break;
      case "code_inline":
        if (token.markup !== "`") return "Use single backticks for inline code.";
        break;
      case "strong_open":
      case "strong_close":
        if (token.markup !== "**") return "Use **bold** for strong emphasis.";
        break;
      case "em_open":
      case "em_close":
        break;
      default:
        return "Use only inline code, bold or italic in Quiz text.";
    }
  }
}

function* fieldIssue(text: unknown, questionIndex: number, optionIndex?: number) {
  if (typeof text !== "string") return;
  const reason = invalidText(text);
  if (!reason) return;
  const prefix = `questions[${questionIndex}]`;
  const field = optionIndex === undefined ? ["prompt"] : ["options", optionIndex];
  yield {
    questionIndex,
    ...(optionIndex !== undefined && { optionIndex }),
    path: ["questions", questionIndex, ...field],
    patchPath: optionIndex === undefined ? prefix + ".prompt" : `${prefix}.options[${optionIndex}]`,
    message: `${reason} Put snippets in ${prefix}.code with language and source.`,
  };
}

/** Stored Quiz text and Translation overlays can predate validation. */
export function* quizTextIssues(questions: unknown) {
  if (!Array.isArray(questions)) return;
  for (const [questionIndex, item] of (questions as unknown[]).entries()) {
    if (!item || typeof item !== "object") continue;
    const question = item as Record<string, unknown>;
    yield* fieldIssue(question.prompt, questionIndex);
    if (Array.isArray(question.variants))
      for (const [index, variant] of question.variants.entries()) {
        for (const issue of fieldIssue(variant?.prompt, questionIndex))
          yield {
            ...issue,
            path: ["questions", questionIndex, "variants", index, "prompt"],
            patchPath: `questions[${questionIndex}].variants[${index}].prompt`,
          };
      }
    if (Array.isArray(question.options))
      for (const [optionIndex, option] of question.options.entries())
        yield* fieldIssue(option, questionIndex, optionIndex);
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
  questionIndex: number,
  optionIndex?: number,
) {
  const option = optionIndex === undefined ? "" : `, optionIndex ${optionIndex}`;
  return new RangeError(
    `lessonId ${lessonId}, blockId ${blockId}, patchPath ${patchPath}, questionIndex ${questionIndex}${option}: ${message}`,
  );
}
