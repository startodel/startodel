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

export function quizInlineTokens(text: string) {
  return markup.parseInline(text, {})[0]?.children ?? [];
}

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
  for (const token of quizInlineTokens(text)) {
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

/** Stored Quiz text and Translation overlays can predate validation. */
export function* quizTextFields(question: Record<string, unknown>, questionIndex: number) {
  const prefix = `questions[${questionIndex}]`;
  const base = { questionIndex, optionIndex: undefined, variantIndex: undefined };
  if (typeof question.prompt === "string")
    yield {
      ...base,
      text: question.prompt,
      path: ["questions", questionIndex, "prompt"],
      patchPath: prefix + ".prompt",
    };
  if (Array.isArray(question.variants))
    for (const [variantIndex, variant] of question.variants.entries())
      if (typeof variant?.prompt === "string")
        yield {
          ...base,
          variantIndex,
          text: variant.prompt as string,
          path: ["questions", questionIndex, "variants", variantIndex, "prompt"],
          patchPath: `${prefix}.variants[${variantIndex}].prompt`,
        };
  if (Array.isArray(question.options))
    for (const [optionIndex, text] of question.options.entries())
      if (typeof text === "string")
        yield {
          ...base,
          optionIndex,
          text,
          path: ["questions", questionIndex, "options", optionIndex],
          patchPath: `${prefix}.options[${optionIndex}]`,
        };
}

export function* quizTextIssues(questions: unknown) {
  if (!Array.isArray(questions)) return;
  for (const [questionIndex, question] of questions.entries()) {
    if (!question || typeof question !== "object") continue;
    for (const { text, path, patchPath, optionIndex } of quizTextFields(question, questionIndex)) {
      const reason = invalidText(text);
      if (reason)
        yield {
          questionIndex,
          path,
          patchPath,
          ...(optionIndex !== undefined && { optionIndex }),
          message: `${reason} Put snippets in questions[${questionIndex}].code with language and source.`,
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
  questionIndex: number,
  optionIndex?: number,
) {
  const option = optionIndex === undefined ? "" : `, optionIndex ${optionIndex}`;
  return new RangeError(
    `lessonId ${lessonId}, blockId ${blockId}, patchPath ${patchPath}, questionIndex ${questionIndex}${option}: ${message}`,
  );
}
