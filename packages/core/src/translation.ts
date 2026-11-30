import { z } from "zod";
import {
  Block,
  LessonBlocks,
  PreferredLanguage,
  TrackLanguage,
  type Block as LessonBlock,
} from "./content.ts";

/** Languages a Track can add beside its Primary Language. Same set as the UI locales. */
export const TranslationLanguage = PreferredLanguage;
export type TranslationLanguage = z.infer<typeof TranslationLanguage>;

export const TranslationStatus = z.enum(["original", "up_to_date", "stale", "missing"]);
export type TranslationStatus = z.infer<typeof TranslationStatus>;

export interface TranslatedQuizQuestion {
  prompt: string;
  options: string[];
  explanation?: string;
}

/** Translated fields of one Block, keyed later by the original Block id. */
export interface TranslatedBlock {
  type: LessonBlock["type"];
  title?: string;
  markdown?: string;
  explanation?: string;
  before?: string;
  after?: string;
  caption?: string;
  source?: string;
  note?: string;
  prompt?: string;
  solution?: string;
  hints?: string[];
  questions?: TranslatedQuizQuestion[];
}

export type LessonTranslationBlocks = Record<string, TranslatedBlock>;

const cyrillicLetter = /(?=\p{Letter})\p{Script=Cyrillic}/u;

/** ADR 0016 title rule: a Cyrillic letter selects ru, otherwise en. */
export function contentLanguageFromTitle(title: string): TranslationLanguage {
  return cyrillicLetter.test(title) ? "ru" : "en";
}

export function translationStatus(
  originalLanguage: string,
  requested: string | undefined,
  sourceRevision: number | null | undefined,
  revision: number,
): TranslationStatus {
  if (!requested || requested === originalLanguage) return "original";
  if (sourceRevision == null) return "missing";
  return sourceRevision < revision ? "stale" : "up_to_date";
}

export function assertRequestedLanguage(language: string, originalLanguages: readonly string[]) {
  if (TranslationLanguage.safeParse(language).success) return;
  if (originalLanguages.length > 0 && originalLanguages.every((original) => original === language))
    return;
  throw new RangeError("Translations are only available in ru or en");
}

export function assertTranslationLanguage(
  originalLanguage: string,
  language: string,
): TranslationLanguage {
  if (language === originalLanguage) {
    throw new RangeError(`Cannot store a Translation in the original language ${originalLanguage}`);
  }
  const parsed = TranslationLanguage.safeParse(language);
  if (!parsed.success) throw new RangeError("Translations are only available in ru or en");
  return parsed.data;
}

export function assertOriginalLanguage(originalLanguage: string, language: string | undefined) {
  if (language === undefined || language === originalLanguage) return;
  throw new RangeError(
    `Lesson structure can only change in the original language ${originalLanguage}`,
  );
}

/** Update ops keep blockId. The payload id is optional and cannot rename the Block. */
export function immutableBlockIdError(payloadId: string, blockId: string) {
  return `Block id "${payloadId}" does not match blockId "${blockId}". Block ids are immutable on update.`;
}

/**
 * Available Languages always include the Primary Language.
 * Any other entry must be a Translation Language.
 * When the caller omits a new list, a previous Primary Language that is not a
 * Translation Language is dropped so the check stays valid after a rename.
 */
export function resolveAvailableLanguages(
  primary: string,
  requested: readonly string[] | undefined,
  previous: readonly string[],
): string[] {
  const primaryTag = TrackLanguage.parse(primary);
  const source = requested ?? previous;
  const tags: string[] = [];
  for (const language of source) {
    const tag = TrackLanguage.parse(language);
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (!requested) {
    const kept = tags.filter(
      (language) => language === primaryTag || TranslationLanguage.safeParse(language).success,
    );
    if (!kept.includes(primaryTag)) kept.push(primaryTag);
    return kept;
  }
  if (!tags.includes(primaryTag)) {
    throw new RangeError("Available Languages must include the Primary Language");
  }
  for (const language of tags) {
    if (language !== primaryTag && !TranslationLanguage.safeParse(language).success) {
      throw new RangeError("Available Languages besides the Primary Language must be ru or en");
    }
  }
  return tags;
}

const structuralKeys: Record<LessonBlock["type"], readonly string[]> = {
  theory: [],
  code: ["language", "code"],
  comparison: ["labels", "language"],
  diagram: [],
  callout: ["variant"],
  link: ["url"],
  video: ["url"],
  quiz: [],
  exercise: ["starterCode", "language"],
};

const textKeys: Record<LessonBlock["type"], readonly string[]> = {
  theory: ["title", "markdown"],
  code: ["title", "explanation"],
  comparison: ["title", "explanation", "before", "after"],
  diagram: ["title", "caption", "source"],
  callout: ["title", "markdown"],
  link: ["title", "note"],
  video: ["title", "note"],
  quiz: ["title", "questions"],
  exercise: ["title", "prompt", "solution", "hints"],
};

function keysFor(original: LessonBlock) {
  if (original.type === "comparison" && original.language !== "text") {
    return {
      structural: ["labels", "language", "before", "after"],
      text: ["title", "explanation"],
    };
  }
  return { structural: structuralKeys[original.type], text: textKeys[original.type] };
}

function asRecord(input: unknown, label: string): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new RangeError(`Expected ${label}`);
  }
  return input as Record<string, unknown>;
}

function same(left: unknown, right: unknown) {
  return Object.is(left, right) || JSON.stringify(left) === JSON.stringify(right);
}

function requireText(value: unknown, label: string) {
  if (typeof value !== "string") throw new RangeError(`Expected ${label} to be text`);
  return value;
}

function diagramType(source: string) {
  const header = source
    .split(/[\r\n]/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("%%"));
  return header?.split(/[\s{]/)[0]?.toLowerCase();
}

function quizQuestions(
  original: Extract<LessonBlock, { type: "quiz" }>,
  input: unknown,
): TranslatedQuizQuestion[] {
  if (!Array.isArray(input)) throw new RangeError("Quiz translation needs a questions array");
  if (input.length !== original.questions.length) {
    const count = original.questions.length;
    throw new RangeError(
      `Quiz translation must keep ${count} ${count === 1 ? "question" : "questions"}`,
    );
  }
  return input.map((item, index) => {
    const question = original.questions[index]!;
    const record = asRecord(item, `quiz question ${index + 1}`);
    for (const key of Object.keys(record)) {
      if (!["prompt", "options", "explanation", "correctIndex"].includes(key)) {
        throw new RangeError(`Translation cannot include ${key} in question ${index + 1}`);
      }
    }
    if ("correctIndex" in record && !same(record.correctIndex, question.correctIndex)) {
      throw new RangeError(`Translation cannot change correctIndex in question ${index + 1}`);
    }
    if ("options" in record) {
      if (!Array.isArray(record.options) || record.options.length !== question.options.length) {
        throw new RangeError(
          `Quiz translation must keep ${question.options.length} options in question ${index + 1}`,
        );
      }
    }
    const prompt = requireText("prompt" in record ? record.prompt : question.prompt, "prompt");
    const options = "options" in record ? record.options : question.options;
    if (!Array.isArray(options) || options.some((option) => typeof option !== "string")) {
      throw new RangeError(
        `Quiz translation must keep ${question.options.length} options in question ${index + 1}`,
      );
    }
    const translated: TranslatedQuizQuestion = { prompt, options };
    if (typeof record.explanation === "string") translated.explanation = record.explanation;
    return translated;
  });
}

function assignText(translated: TranslatedBlock, key: string, value: unknown) {
  switch (key) {
    case "title":
    case "markdown":
    case "explanation":
    case "before":
    case "after":
    case "caption":
    case "source":
    case "note":
    case "prompt":
    case "solution":
      translated[key] = requireText(value, key);
      return;
    case "hints":
      translated.hints = value as string[];
      return;
    default:
      return;
  }
}

function translatedFields(original: LessonBlock, input: Record<string, unknown>): TranslatedBlock {
  const { structural, text } = keysFor(original);
  const allowed = new Set(["id", "type", ...structural, ...text]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) {
      throw new RangeError(`Translation cannot include ${key} on Block ${original.id}`);
    }
  }
  if ("type" in input && input.type !== original.type) {
    const received = typeof input.type === "string" ? input.type : "unknown";
    throw new RangeError(`Block ${original.id} is a ${original.type} Block, not ${received}`);
  }
  if ("id" in input && input.id !== undefined && input.id !== original.id) {
    if (typeof input.id !== "string") {
      throw new RangeError(`Block id must be a string matching blockId "${original.id}"`);
    }
    throw new RangeError(immutableBlockIdError(input.id, original.id));
  }
  for (const key of structural) {
    if (key in input && !same(input[key], original[key as keyof LessonBlock])) {
      throw new RangeError(`Translation cannot change ${key} on Block ${original.id}`);
    }
  }
  const translated: TranslatedBlock = { type: original.type };
  for (const key of text) {
    if (!(key in input) || input[key] === undefined) continue;
    if (key === "questions") {
      if (original.type !== "quiz") continue;
      translated.questions = quizQuestions(original, input.questions);
      continue;
    }
    if (key === "source" && original.type === "diagram" && typeof input.source === "string") {
      if (diagramType(input.source) !== diagramType(original.source)) {
        throw new RangeError(`Translation cannot change the diagram type on Block ${original.id}`);
      }
    }
    assignText(translated, key, input[key]);
  }
  return translated;
}

export function validateBlockTranslation(original: LessonBlock, input: unknown): TranslatedBlock {
  const translated = translatedFields(original, asRecord(input, "a Block"));
  const merged = applyBlockTranslation(original, translated);
  const parsed = Block.safeParse(merged);
  if (!parsed.success) {
    throw new RangeError(parsed.error.issues[0]?.message ?? "Invalid translated Block");
  }
  return translated;
}

export function validateLessonTranslation(
  originals: LessonBlocks,
  input: unknown,
): LessonTranslationBlocks {
  if (!Array.isArray(input)) throw new RangeError("Expected translated Blocks");
  const byId = new Map(originals.map((block) => [block.id, block]));
  const result: LessonTranslationBlocks = {};
  for (const item of input) {
    const record = asRecord(item, "a Block");
    if (typeof record.id !== "string" || !record.id) {
      throw new RangeError("A translated Block needs the original Block id");
    }
    const original = byId.get(record.id);
    if (!original) throw new RangeError(`Block id "${record.id}" is not in the original Lesson`);
    if (result[record.id]) throw new RangeError("Block ids must be unique within a Lesson");
    result[record.id] = validateBlockTranslation(original, record);
  }
  return result;
}

function applyBlockTranslation(original: LessonBlock, translated: TranslatedBlock): LessonBlock {
  switch (original.type) {
    case "theory":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.markdown !== undefined ? { markdown: translated.markdown } : {}),
      };
    case "code":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.explanation !== undefined ? { explanation: translated.explanation } : {}),
      };
    case "comparison":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.explanation !== undefined ? { explanation: translated.explanation } : {}),
        ...(original.language === "text" && translated.before !== undefined
          ? { before: translated.before }
          : {}),
        ...(original.language === "text" && translated.after !== undefined
          ? { after: translated.after }
          : {}),
      };
    case "diagram":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.caption !== undefined ? { caption: translated.caption } : {}),
        ...(translated.source !== undefined ? { source: translated.source } : {}),
      };
    case "callout":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.markdown !== undefined ? { markdown: translated.markdown } : {}),
      };
    case "link":
    case "video":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.note !== undefined ? { note: translated.note } : {}),
      };
    case "quiz":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        questions: original.questions.map((question, index) => {
          const next = translated.questions?.[index];
          if (!next) return question;
          return {
            prompt: next.prompt,
            options: next.options,
            correctIndex: question.correctIndex,
            ...(next.explanation !== undefined
              ? { explanation: next.explanation }
              : question.explanation !== undefined
                ? { explanation: question.explanation }
                : {}),
          };
        }),
      };
    case "exercise":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.prompt !== undefined ? { prompt: translated.prompt } : {}),
        ...(translated.solution !== undefined ? { solution: translated.solution } : {}),
        ...(translated.hints !== undefined ? { hints: translated.hints } : {}),
      };
  }
}

export function applyLessonTranslation(
  blocks: LessonBlocks,
  translated: LessonTranslationBlocks | null | undefined,
): LessonBlocks {
  if (!translated) return blocks;
  return blocks.map((block) => {
    const overlay = translated[block.id];
    if (!overlay || overlay.type !== block.type) return block;
    const parsed = Block.safeParse(applyBlockTranslation(block, overlay));
    return parsed.success ? parsed.data : block;
  });
}
