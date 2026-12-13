import { newTeachingTerms } from "./quiz-terms.ts";
import { lessonMarkdownParser } from "./lesson-terms.ts";
import { lessonWordCount } from "./lesson-effort.ts";
import {
  MAX_NEW_TERMS_PER_BLOCK,
  MIN_THEORY_WORDS,
  MIN_TRACE_LINES,
  TRACE_WORDS_PER_LINE,
  MAX_TRACE_WORD_TARGET,
} from "./lesson-limits.ts";
import type { TrackCheckIssue } from "./track-check.ts";

const markdown = lessonMarkdownParser();

export function exerciseFences(source: string) {
  if (!/`{3}|~{3}/.test(source)) return [];
  return markdown
    .parse(source, {})
    .filter((token) => token.type === "fence")
    .map((token) => token.content.trim())
    .filter(Boolean);
}

const programMention =
  /(?<!\p{L})(?:example|program|code|snippet|пример[ае]?|код[ае]?|фрагмент[ае]?|программ[аыуе])(?!\p{L})/iu;
const programReferences = [
  /\b(?:in\s+the|this|next|following)\s+(?:example|program|code|snippet)\b/i,
  /\b(?:(?:example|program|code|snippet)\s+below|before\s+(?:running|you\s+run))\b/i,
  /(?<!\p{L})(?:в\s+(?:(?:этом|следующем)\s+)?(?:примере|коде|фрагменте)|до\s+запуска)(?!\p{L})/iu,
  /(?<!\p{L})(?:(?:этот|следующий)\s+(?:пример|код|фрагмент)|(?:эта|следующая)\s+программа|(?:пример|код|фрагмент|программа)\s+ниже)(?!\p{L})/iu,
];

function exerciseNeedsCode(block: Record<string, unknown>, index: number, firstCode: number) {
  if (block.kind !== "predict" && block.kind !== "explain") return false;
  if (firstCode >= 0 && firstCode < index) return false;
  if (typeof block.starterCode === "string" && block.starterCode.trim()) return false;
  const prompt = typeof block.prompt === "string" ? block.prompt : "";
  const beforeProgram =
    index < firstCode && (block.kind === "predict" || programMention.test(prompt));
  const needsCode = beforeProgram || programReferences.some((pattern) => pattern.test(prompt));
  return needsCode && !exerciseFences(prompt).length;
}

// Match an author's promise to teach, including short references without a verb.
const forwardReferences = [
  /(?<!\p{L})(?:разбер[её]м|рассмотрим|объясним|проверим)(?:\s+(?:это|его|е[её]|их))?\s+(?:позже|позднее|отдельно|следующим|через\s+урок|в\s+(?:следующем\s+уроке|теме))(?!\p{L})/iu,
  /(?<!\p{L})(?:подробнее\s+позже|об\s+этом\s+в\s+следующем\s+уроке|верн[её]мся\s+к\s+этому)(?!\p{L})/iu,
  /(?<!сейчас\s)(?<!здесь\s)(?<!\p{L})подробн(?:о|ее)\s+разбер[её]м(?!\p{L})/iu,
  /\bwe(?:['’]ll|\s+will)\s+(?:cover|explain|discuss)\s+(?:this|it|that)\s+(?:later|in\s+the\s+next\s+lesson)\b/i,
  /\b(?:we(?:['’]ll|\s+will)\s+come\s+back\s+to|more\s+on\s+this\s+later|(?:explained|covered)\s+in\s+the\s+next\s+lesson)\b/i,
];

function teachingText(block: Record<string, unknown> | undefined) {
  if (block?.type !== "theory" && block?.type !== "callout" && block?.type !== "code") return;
  const path = block.type === "code" ? "explanation" : "markdown";
  const source = block[path];
  if (typeof source !== "string") return;
  const tokens = markdown.parse(source, {});
  const paragraphs = tokens.flatMap((t) => (t.type === "inline" && t.children ? [t.children] : []));
  const words = paragraphs.reduce(
    (n, parts) =>
      n + lessonWordCount(parts.map((t) => (t.type.endsWith("break") ? " " : t.content)).join("")),
    0,
  );
  const listOnly =
    tokens.length > 0 &&
    tokens.every(
      (t) => t.level > 0 || t.type === "bullet_list_open" || t.type === "bullet_list_close",
    );
  return { path, paragraphs, words, listOnly };
}

type BlockWarning = Pick<TrackCheckIssue, "code" | "blockId" | "patchPath" | "message"> & {
  blockIndex: number;
};

/** Advance the Topic’s vocabulary one Block at a time, after checking its teaching text. */
export function lessonTeachingIssues(
  blocks: (Record<string, unknown> | undefined)[],
  taught: Set<string>,
  byBlock: Set<string>[],
  declarations: ReadonlySet<string>,
) {
  const issues: BlockWarning[] = [];
  const texts = blocks.map(teachingText);
  const firstCode = blocks.findIndex((b) => b?.type === "code");
  const lastTheory = blocks.findLastIndex((b) => b?.type === "theory");
  const endsWithRecap = blocks
    .slice(lastTheory + 1)
    .every((b) => b?.type === "quiz" || b?.type === "exercise");
  for (const [index, block] of blocks.entries()) {
    if (!block) continue;
    const location = {
      blockId: typeof block.id === "string" ? block.id : undefined,
      blockIndex: index,
    };
    if (block.type === "exercise" && exerciseNeedsCode(block, index, firstCode))
      issues.push({
        code: "predict_exercise_without_code",
        ...location,
        patchPath: "starterCode",
        message:
          "Show the program in starterCode or in a Code Block immediately before this Exercise.",
      });
    const text = texts[index];
    if (text) {
      const terms = newTeachingTerms(text.paragraphs, taught, declarations);
      if (terms.length > MAX_NEW_TERMS_PER_BLOCK)
        issues.push({
          code: "block_too_many_new_terms",
          ...location,
          patchPath: text.path,
          message: `Introduce these new terms across separate Blocks: ${terms.join(", ")}.`,
        });

      if (
        block.type === "theory" &&
        index !== lastTheory &&
        !text.listOnly &&
        text.words < MIN_THEORY_WORDS
      )
        issues.push({
          code: "theory_too_short",
          ...location,
          patchPath: "markdown",
          message: `This Theory Block has ${text.words} words. Explain the idea with a concrete example (aim for at least ${MIN_THEORY_WORDS} words).`,
        });
      if (
        !(index === lastTheory && endsWithRecap) &&
        text.paragraphs.some((parts) => {
          const prose = parts
            .map((t) => (t.type === "text" ? t.content : t.nesting ? "" : " "))
            .join("");
          return forwardReferences.some((pattern) => pattern.test(prose));
        })
      )
        issues.push({
          code: "teaching_forward_reference",
          ...location,
          patchPath: text.path,
          message: "Explain the point here or remove the reference to a later Lesson.",
        });
    }
    for (const word of byBlock[index]!) taught.add(word);
    if (block.type !== "code") continue;
    if (blocks[index + 1]?.type !== "theory") {
      issues.push({
        code: "code_without_trace",
        ...location,
        message:
          "Insert a Theory Block immediately after this Code Block to walk through the example line by line.",
      });
      continue;
    }
    const lines =
      typeof block.code === "string"
        ? block.code.split(/\r\n?|\n/).filter((line) => line.trim()).length
        : 0;
    const words = (text?.words ?? 0) + (texts[index + 1]?.words ?? 0);
    const target = Math.min(TRACE_WORDS_PER_LINE * lines, MAX_TRACE_WORD_TARGET);
    if (lines >= MIN_TRACE_LINES && words < target)
      issues.push({
        code: "code_explanation_too_short",
        ...location,
        patchPath: "explanation",
        message: `The caption and following Theory Block have ${words} words for ${lines} nonempty code lines. Walk through the lines in the following Theory Block (aim for ${target} words in total).`,
      });
  }
  return issues;
}
