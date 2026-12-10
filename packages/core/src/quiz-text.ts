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
export function* quizTextFields(
  question: Record<string, unknown>,
  questionIndex: number,
  scope: "wording" | "inline" | "all" = "inline",
) {
  const prefix = `questions[${questionIndex}]`;
  const base = { questionIndex, optionIndex: undefined, variantIndex: undefined };
  if (scope === "all" && typeof question.explanation === "string")
    yield {
      ...base,
      text: question.explanation,
      path: ["questions", questionIndex, "explanation"],
      patchPath: prefix + ".explanation",
    };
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
    for (const [optionIndex, option] of question.options.entries())
      for (const key of scope === "wording" ? ["text"] : ["text", "feedback"]) {
        const text: unknown = option?.[key];
        if (typeof text === "string")
          yield {
            ...base,
            optionIndex,
            text,
            path: ["questions", questionIndex, "options", optionIndex, key],
            patchPath: `${prefix}.options[${optionIndex}].${key}`,
          };
      }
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

const optionLabel = /^\s*[A-FА-Е][.):](?=\s|$)|(?<![\p{L}\p{N}])\([a-fа-е]\)(?![\p{L}\p{N}])/imu;
const namedOption =
  /(?<![\p{L}\p{N}])(?:[Oo]ption|[Aa]nswer|[Вв]ариант(?:а|е|ом|у)?|[Оо]твет(?:а|е|ом|у)?)\s+(?:[A-FА-Е]|\d+)(?![\p{L}\p{N}])/u;
const relativeOption =
  /(?<![\p{L}\p{N}])(?:(?:first|second|third|fourth|fifth|sixth|last|previous|next)\s+(?:answer|option)|(?:answer|option)\s+(?:above|below)|(?:all|none) of the above|(?:перв|втор|трет|четв[её]рт|пят|шест|последн|предыдущ|следующ)(?:ый|ой|ий|его|ого|ем|ом|ему|ому|им|ым)\s+(?:ответ|вариант)(?:а|у|е|ом)?|(?:ответ|вариант)\s+(?:выше|ниже))(?![\p{L}\p{N}])/iu;

const proseMarkdown = new MarkdownIt();
function referencesOption(text: string) {
  for (const block of proseMarkdown.parse(text, {})) {
    if (block.type !== "inline") continue;
    let prose = "";
    for (const [i, token] of (block.children ?? []).entries()) {
      if (token.type === "text") {
        if (
          block.children?.[i - 1]?.type === "strong_open" &&
          /^[A-FА-Е][.):]$/u.test(token.content)
        )
          return true;
        prose += token.content;
      } else if (token.type === "softbreak" || token.type === "hardbreak") prose += "\n";
      else if (token.type === "code_inline" || token.type === "image") prose += "…";
    }
    if (optionLabel.test(prose) || namedOption.test(prose) || relativeOption.test(prose))
      return true;
  }
  return false;
}

export function* quizPositionIssues(questions: unknown) {
  if (!Array.isArray(questions)) return;
  for (const [questionIndex, question] of questions.entries()) {
    if (!question || typeof question !== "object") continue;
    for (const { text, patchPath, optionIndex } of quizTextFields(question, questionIndex, "all"))
      if (referencesOption(text))
        yield {
          code: "quiz_option_position_reference" as const,
          severity: "warning" as const,
          questionIndex,
          patchPath,
          ...(optionIndex !== undefined && { optionIndex }),
          message: "Refer to the option by its content. Practice Quizzes shuffle options.",
        };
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
