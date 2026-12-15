import { blockHash } from "./content-audit.ts";
import { translatedQuizTextIssues, quizWriteError } from "./quiz-text.ts";
import { z } from "zod";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import {
  Block,
  CodeTranslationFields,
  ExerciseTranslationFields,
  type ExerciseV2,
  hasCodeNotes,
  type CodeNote,
  LessonBlocks,
  LessonTerms,
  TermText,
  PreferredLanguage,
  QuizCode,
  type QuizOption,
  QuizOptionsInput,
  QuestionVariant,
  ReadableBlock,
  parseLessonWrite,
  TrackLanguage,
  type Block as LessonBlock,
} from "./content.ts";

/** Languages a Track can add beside its Primary Language. Same set as the UI locales. */
export const TranslationLanguage = PreferredLanguage;
export type TranslationLanguage = z.infer<typeof TranslationLanguage>;

export const TranslationStatus = z.enum(["original", "up_to_date", "stale", "missing"]);
export type TranslationStatus = z.infer<typeof TranslationStatus>;

type QuizQuestion = Extract<LessonBlock, { type: "quiz" }>["questions"][number];

// Match PostgreSQL quiz_question_hash: SHA-256 of the UTF-8 jsonb array text.
// jsonb places a space after each array separator, including inside the options array.
function sourceHash(fields: (string | string[] | number | null)[]) {
  const values = fields.map((field) =>
    Array.isArray(field)
      ? "[" + field.map((text) => JSON.stringify(text)).join(", ") + "]"
      : JSON.stringify(field),
  );
  return bytesToHex(sha256(utf8ToBytes("[" + values.join(", ") + "]")));
}

export function quizQuestionHash({ prompt, code, options, correctIndex }: QuizQuestion) {
  return sourceHash([
    prompt,
    code?.language ?? null,
    code?.source ?? null,
    options.map((o) => o.text),
    correctIndex,
  ]);
}

export function matchesQuiz(
  questions: QuizQuestion[],
  attempt: {
    answers: (number | null)[];
    questionResults: { hash: string | null }[];
  },
) {
  return (
    attempt.answers.length === questions.length &&
    attempt.questionResults.length === questions.length &&
    questions.every(
      (question, i) => quizQuestionHash(question) === attempt.questionResults[i]?.hash,
    )
  );
}

// Editorial feedback can invalidate a Translation while the recorded choice still matches.
function quizTranslationHash(question: QuizQuestion) {
  const hash = quizQuestionHash(question);
  return question.options.some((option) => option.feedback !== undefined)
    ? sourceHash([hash, ...question.options.map((option) => option.feedback ?? null)])
    : hash;
}

function variantHash(question: QuizQuestion, variant: QuestionVariant) {
  const code = variant.code ?? question.code;
  return sourceHash([
    variant.prompt ?? question.prompt,
    code?.language ?? null,
    code?.source ?? null,
  ]);
}

export interface QuizTranslationFallback {
  blockId: string;
  questionIndex: number;
  variantIndex?: number;
}

export interface TranslatedQuizQuestion {
  // A stale unsigned question carried across a partial Translation write has no verifiable source.
  sourceHash?: string | null;
  variants?: (QuestionVariant & { sourceHash?: string })[];
  prompt: string;
  options: QuizOption[];
  explanation?: string;
}

/** Translated fields of one Block, keyed later by the original Block id. */
export interface TranslatedBlock {
  type: LessonBlock["type"];
  sourceHash?: string;
  notes?: CodeNote[];
  files?: { path: string; notes: CodeNote[] }[];
  prediction?: string;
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
  exercise?: z.infer<typeof ExerciseTranslationFields>;
  questions?: TranslatedQuizQuestion[];
}

export type LessonTranslationBlocks = Record<string, TranslatedBlock>;

export type LessonTranslationTerms = Record<string, z.infer<typeof TermText>>;

export function applyTermTranslation(
  original: LessonTerms,
  translated: LessonTranslationTerms,
): LessonTerms {
  return original.map((item) =>
    Object.hasOwn(translated, item.id) ? { id: item.id, ...translated[item.id]! } : item,
  );
}

export function validateTermTranslation(
  original: LessonTerms,
  input: unknown,
): LessonTranslationTerms {
  const parsed = LessonTerms.safeParse(input);
  if (!parsed.success)
    throw new RangeError(
      "Translated Terms need the original Term ids and valid, unique names and definitions.",
    );
  const terms = parsed.data;
  const ids = new Set(original.map((item) => item.id));
  for (const { id } of terms)
    if (!ids.has(id)) throw new RangeError(`Term id "${id}" is not in the original Lesson`);
  const translated = Object.fromEntries(terms.map(({ id, ...text }) => [id, text]));
  if (!LessonTerms.safeParse(applyTermTranslation(original, translated)).success)
    throw new RangeError("Translated Term names must also be unique alongside untranslated Terms.");
  return translated;
}

export function untranslatedTermIds(
  terms: LessonTerms,
  translated: LessonTranslationTerms | undefined,
  status: TranslationStatus,
) {
  return status === "original"
    ? []
    : terms.filter(({ id }) => !Object.hasOwn(translated ?? {}, id)).map(({ id }) => id);
}

/** Validate Quiz wording even when an older overlay no longer matches the original Block structure. */
export function assertTranslationQuizText(blocks: LessonTranslationBlocks, lessonId: string) {
  for (const issue of translatedQuizTextIssues(blocks))
    throw quizWriteError(
      lessonId,
      issue.blockId,
      issue.patchPath,
      issue.message,
      issue.questionIndex,
      issue.optionIndex,
    );
}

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

/**
 * The Owner's remembered choice, otherwise the UI language when the Track offers it,
 * otherwise the Primary Language.
 */
export function resolveReadingLanguage(
  track: {
    language: string;
    availableLanguages: readonly string[];
    readingLanguage?: string | null;
  },
  uiLocale: string,
): string {
  if (track.readingLanguage && track.availableLanguages.includes(track.readingLanguage))
    return track.readingLanguage;
  if (track.availableLanguages.includes(uiLocale)) return uiLocale;
  return track.language;
}

/** The language of the text actually shown. A stale Translation is still the Translation. */
export function shownLanguage(
  originalLanguage: string,
  readingLanguage: string,
  status: TranslationStatus,
): string {
  return status === "up_to_date" || status === "stale" ? readingLanguage : originalLanguage;
}

/** A Block with no translated text keeps the original language inside an otherwise translated Lesson. */
export function blockShownLanguage(
  originalLanguage: string,
  readingLanguage: string,
  status: TranslationStatus,
  translated: boolean,
): string {
  if (status !== "up_to_date" && status !== "stale") return originalLanguage;
  return translated ? readingLanguage : originalLanguage;
}

/** An unspecified public API reading defaults to the Track's Primary Language. */
export function publicReadingLanguage(
  urlLocale: TranslationLanguage | undefined,
  primaryLanguage: string,
): string {
  return urlLocale ?? primaryLanguage;
}

function unique(languages: readonly string[]) {
  const result: string[] = [];
  for (const language of languages) if (!result.includes(language)) result.push(language);
  return result;
}

/**
 * Visible Languages in which a Lesson is original or has a Translation, including a stale one.
 * These are the hreflang targets. Order follows Visible Languages.
 */
export function lessonAlternateLanguages(
  originalLanguage: string,
  translationLanguages: readonly string[],
  visible: readonly string[],
): string[] {
  const available = new Set([originalLanguage, ...translationLanguages]);
  return unique(visible).filter((language) => available.has(language));
}

/**
 * Languages whose Lesson URL is canonical and listed in the sitemap.
 * The original language stays even when it is not visible, so the only copy of the text
 * remains discoverable. Order follows the alternates, then the original language.
 */
export function lessonSearchLanguages(
  originalLanguage: string,
  translationLanguages: readonly string[],
  visible: readonly string[],
): string[] {
  const languages = lessonAlternateLanguages(originalLanguage, translationLanguages, visible);
  if (!languages.includes(originalLanguage)) languages.push(originalLanguage);
  return languages;
}

export function assertRequestedLanguage(language: string, originalLanguages: readonly string[]) {
  if (TranslationLanguage.safeParse(language).success) return;
  if (originalLanguages.includes(language)) return;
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
  code: ["language", "code", "entry", "runnable", "runtime", "mode"],
  comparison: ["labels", "language"],
  diagram: [],
  callout: ["variant"],
  link: ["url"],
  video: ["url"],
  quiz: [],
  exercise: ["kind", "starterCode", "language", "requiredForPracticeCompletion"],
};

const textKeys: Record<LessonBlock["type"], readonly string[]> = {
  theory: ["title", "markdown"],
  code: ["title", "prediction", "explanation", "notes", "files"],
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

type CodeBlock = Extract<LessonBlock, { type: "code" }>;

function sameAnchor(a: CodeNote, b: CodeNote) {
  return "line" in a
    ? "line" in b && a.line === b.line
    : "from" in b && a.from === b.from && a.to === b.to;
}

function codeTranslation(
  original: CodeBlock,
  input: Record<string, unknown>,
  translated: TranslatedBlock,
) {
  const parsed = CodeTranslationFields.safeParse({ notes: input.notes, files: input.files });
  if (!parsed.success)
    throw new RangeError(
      `Translation cannot change files or notes on Block ${original.id}: ${parsed.error.message}`,
    );
  const { notes, files } = parsed.data;
  function checkNotes(source: CodeNote[] | undefined, target: CodeNote[], path: string) {
    if (source?.length !== target.length)
      throw new RangeError(`Translation cannot change ${path}notes count on Block ${original.id}`);
    for (const [i, note] of target.entries())
      if (!sameAnchor(source[i]!, note))
        throw new RangeError(
          `Translation cannot change ${path}notes[${i}] anchor on Block ${original.id}`,
        );
  }
  if (notes) {
    checkNotes(original.notes, notes, "");
    translated.notes = notes;
  }
  if (files) {
    if (files.length !== original.files?.length)
      throw new RangeError(`Translation cannot change files on Block ${original.id}`);
    for (const [i, file] of files.entries()) {
      const source = original.files[i]!;
      if (file.path !== source.path || (file.code !== undefined && file.code !== source.code))
        throw new RangeError(`Translation cannot change files[${i}] on Block ${original.id}`);
      if (file.notes) {
        checkNotes(source.notes, file.notes, source.path + " ");
        (translated.files ??= []).push({ path: source.path, notes: file.notes });
      }
    }
  }
  if (input.prediction !== undefined && original.prediction === undefined)
    throw new RangeError(`Translation cannot add a prediction on Block ${original.id}`);
  if (original.prediction || hasCodeNotes(original)) translated.sourceHash = blockHash(original);
}

export function applyCodeTranslation(original: CodeBlock, translated: TranslatedBlock): CodeBlock {
  const titled =
    translated.title === undefined ? original : { ...original, title: translated.title };
  if (translated.sourceHash && translated.sourceHash !== blockHash(original)) return titled;
  const result = {
    ...titled,
    ...(translated.explanation !== undefined && { explanation: translated.explanation }),
    ...(translated.sourceHash &&
      translated.prediction !== undefined && { prediction: translated.prediction }),
  };
  if (!translated.sourceHash) return result;
  function overlay<T extends { notes?: CodeNote[] }>(file: T, notes?: CodeNote[]) {
    if (
      !notes ||
      notes.length !== file.notes?.length ||
      !file.notes.every((n, i) => sameAnchor(n, notes[i]!))
    )
      return file;
    return { ...file, notes: file.notes.map((note, i) => ({ ...note, text: notes[i]!.text })) };
  }
  if (!result.files) return overlay(result, translated.notes);
  return {
    ...result,
    files: result.files.map((file) =>
      overlay(file, translated.files?.find((f) => f.path === file.path)?.notes),
    ),
  };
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

function assertInheritedCode(input: unknown, original: QuizQuestion["code"], path: string) {
  const code = QuizCode.safeParse(input);
  if (
    !original ||
    !code.success ||
    code.data.language !== original.language ||
    code.data.source !== original.source
  )
    throw new RangeError(`Translation cannot change code in ${path}`);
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
      if (!["prompt", "options", "explanation", "correctIndex", "code", "variants"].includes(key)) {
        throw new RangeError(`Translation cannot include ${key} in question ${index + 1}`);
      }
    }
    if ("code" in record)
      assertInheritedCode(
        record.code,
        question.code,
        `questions[${index}] on Block ${original.id}`,
      );
    if ("correctIndex" in record && record.correctIndex !== question.correctIndex) {
      throw new RangeError(`Translation cannot change correctIndex in question ${index + 1}`);
    }
    const inputOptions = "options" in record ? record.options : question.options;
    if (!Array.isArray(inputOptions) || inputOptions.length !== question.options.length)
      throw new RangeError(
        `Quiz translation must keep ${question.options.length} options in question ${index + 1}`,
      );
    const prompt = requireText("prompt" in record ? record.prompt : question.prompt, "prompt");
    const parsedOptions = QuizOptionsInput.safeParse(inputOptions);
    if (!parsedOptions.success)
      throw new RangeError(
        `Invalid translated option at questions[${index}].options: ${parsedOptions.error.issues[0]?.message}`,
      );
    const options = parsedOptions.data;
    for (const [i, option] of options.entries()) {
      if ((option.feedback === undefined) !== (question.options[i]!.feedback === undefined))
        throw new RangeError(
          `Translate questions[${index}].options[${i}].feedback wherever the original supplies feedback.`,
        );
    }
    const translated: TranslatedQuizQuestion = {
      prompt,
      options,
      sourceHash: quizTranslationHash(question),
    };
    if (record.variants !== undefined) {
      const parsed = z
        .array(QuestionVariant)
        .max(question.variants?.length ?? 0)
        .safeParse(record.variants);
      if (!parsed.success)
        throw new RangeError(`Invalid translated variants in question ${index + 1}`);
      translated.variants = parsed.data.map((item, i) => {
        const variant = question.variants![i]!;
        if (item.code !== undefined)
          assertInheritedCode(
            item.code,
            variant.code ?? question.code,
            `questions[${index}].variants[${i}] on Block ${original.id}`,
          );
        return {
          ...(item.prompt !== undefined && { prompt: item.prompt }),
          sourceHash: variantHash(question, variant),
        };
      });
    }
    if (typeof record.explanation === "string") translated.explanation = record.explanation;
    return translated;
  });
}

function assignText(translated: TranslatedBlock, key: string, value: unknown) {
  switch (key) {
    case "title":
    case "prediction":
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

type Task = Extract<ExerciseV2, { kind: string }>;
type TaskText = NonNullable<NonNullable<TranslatedBlock["exercise"]>["steps"]>[number];

/** Start a Translation patch from the presented prose, never the authored files. */
export function exerciseTranslationInput(block: ExerciseV2) {
  const {
    type,
    id,
    title,
    introduction,
    statement: { goal, requirements, examples, constraints },
  } = block;
  const shared = {
    type,
    id,
    title,
    introduction,
    statement: { goal, requirements, examples, constraints },
  };
  function prose({
    instructions,
    checks,
    hints,
    explanation,
    rubric,
  }: Pick<Task, "instructions" | "checks" | "hints" | "explanation" | "rubric">) {
    return {
      instructions,
      checks: checks.map(({ id, title, onFail }) => ({ id, title, onFail })),
      hints,
      explanation,
      rubric,
    };
  }
  return "steps" in block
    ? { ...shared, steps: block.steps.map((step) => ({ id: step.id, ...prose(step) })) }
    : { ...shared, ...prose(block) };
}

function exerciseTranslation(
  original: ExerciseV2,
  { type: _type, id: _id, ...input }: Record<string, unknown>,
): TranslatedBlock {
  const parsed = ExerciseTranslationFields.safeParse(input);
  if (!parsed.success)
    throw new RangeError("Translate only Exercise prose. Omit files, settings and structure.");
  const text = parsed.data;
  function align(matches: boolean, field: string) {
    if (!matches)
      throw new RangeError(`Translation must preserve ${field} on Block ${original.id}`);
  }
  for (const key of ["requirements", "examples", "constraints"] as const) {
    const value = text.statement?.[key];
    if (value) align(value.length === original.statement[key].length, `statement.${key} count`);
  }
  function task(
    source: Pick<Task, "instructions" | "checks" | "hints" | "rubric">,
    target: Omit<TaskText, "id">,
  ) {
    if (target.instructions !== undefined) align(source.instructions !== undefined, "instructions");
    if (target.checks)
      align(
        target.checks.length === source.checks.length &&
          target.checks.every((c, i) => c.id === source.checks[i]!.id),
        "Check ids and order",
      );
    if (target.hints)
      align(
        target.hints.length === source.hints.length &&
          target.hints.every((h, i) => h.tier === source.hints[i]!.tier),
        "Hint tiers",
      );
    if (target.rubric) align(target.rubric.length === source.rubric?.length, "rubric count");
  }
  if ("steps" in original) {
    align(
      !text.instructions && !text.checks && !text.hints && !text.explanation && !text.rubric,
      "Step fields",
    );
    if (text.steps) {
      align(
        text.steps.length === original.steps.length &&
          text.steps.every((s, i) => s.id === original.steps[i]!.id),
        "Step ids and order",
      );
      text.steps.forEach((s, i) => task(original.steps[i]!, s));
    }
  } else {
    align(!text.steps, "single task");
    task(original, text);
  }
  return { type: "exercise", sourceHash: blockHash(original), exercise: text };
}

export function applyExerciseTranslation(
  original: ExerciseV2,
  translated: TranslatedBlock,
): ExerciseV2 {
  const text = translated.exercise;
  if (!text || translated.sourceHash !== blockHash(original)) return original;
  const shared = {
    ...original,
    ...(text.title !== undefined && { title: text.title }),
    introduction: text.introduction ?? original.introduction,
    statement: { ...original.statement, ...text.statement },
  };
  function overlay<T extends Pick<Task, "checks">>(
    source: T,
    { checks, ...prose }: Omit<TaskText, "id">,
  ): T {
    return {
      ...source,
      ...prose,
      checks: source.checks.map((check, i) => ({ ...check, ...checks?.[i] })),
    };
  }
  const { title: _title, introduction: _intro, statement: _statement, steps, ...task } = text;
  if ("steps" in shared)
    return { ...shared, steps: shared.steps.map((step, i) => overlay(step, steps?.[i] ?? {})) };
  return overlay(shared, task);
}

function translatedFields(original: LessonBlock, input: Record<string, unknown>): TranslatedBlock {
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
  if (original.type === "exercise" && "statement" in original)
    return exerciseTranslation(original, input);
  const { structural, text } = keysFor(original);
  const allowed = new Set(["id", "type", ...structural, ...text]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) {
      throw new RangeError(`Translation cannot include ${key} on Block ${original.id}`);
    }
  }
  for (const key of structural) {
    const expected =
      key === "kind" && original.type === "exercise"
        ? (original.kind ?? "write")
        : original[key as keyof LessonBlock];
    if (key in input && input[key] !== expected) {
      throw new RangeError(`Translation cannot change ${key} on Block ${original.id}`);
    }
  }
  const translated: TranslatedBlock = { type: original.type };
  if (original.type === "code") codeTranslation(original, input, translated);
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

export function validateBlockTranslation(
  original: LessonBlock,
  input: unknown,
  lessonId?: string,
): TranslatedBlock {
  const translated = translatedFields(original, asRecord(input, "a Block"));
  const merged = applyBlockTranslation(original, translated);
  try {
    parseLessonWrite(Block, merged, lessonId, original.id);
  } catch (error) {
    if (error instanceof z.ZodError)
      throw new RangeError(error.issues[0]?.message ?? "Invalid translated Block");
    throw error;
  }
  return translated;
}

export function validateLessonTranslation(
  originals: LessonBlocks,
  input: unknown,
  lessonId?: string,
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
    result[record.id] = validateBlockTranslation(original, record, lessonId);
  }
  return result;
}

export function compatibleQuizQuestion(
  question: { options: readonly unknown[] },
  sourceHash: string | undefined,
  translated: TranslatedQuizQuestion | undefined,
  trustUnsigned: boolean,
) {
  if (!translated || translated.options.length !== question.options.length) return;
  if (translated.sourceHash === undefined ? trustUnsigned : translated.sourceHash === sourceHash)
    return translated;
}

export interface ReadingLanguages {
  original: string;
  reading: string;
}

export function applyQuizTranslation(
  original: Extract<LessonBlock, { type: "quiz" }>,
  translated: TranslatedBlock,
  current: boolean,
  fallbacks?: QuizTranslationFallback[],
): Extract<LessonBlock, { type: "quiz" }> {
  return {
    ...original,
    ...(translated.title !== undefined ? { title: translated.title } : {}),
    questions: original.questions.map((question, index) => {
      const stored = translated.questions?.[index];
      if (!stored) return question;
      const next = compatibleQuizQuestion(
        question,
        quizTranslationHash(question),
        stored,
        current && translated.questions?.length === original.questions.length,
      );
      if (!next) {
        fallbacks?.push({ blockId: original.id, questionIndex: index });
        return question;
      }
      return {
        ...question,
        prompt: next.prompt,
        options: next.options,
        ...(question.variants && {
          variants: question.variants.map((variant, i) => {
            const text = next.variants?.[i];
            if (!text) return variant;
            if (
              text.sourceHash === undefined
                ? current
                : text.sourceHash === variantHash(question, variant)
            )
              return text.prompt === undefined ? variant : { ...variant, prompt: text.prompt };
            fallbacks?.push({ blockId: original.id, questionIndex: index, variantIndex: i });
            return { ...variant, prompt: variant.prompt ?? question.prompt };
          }),
        }),
        ...(next.explanation !== undefined ? { explanation: next.explanation } : {}),
      };
    }),
  };
}

function applyBlockTranslation(
  original: LessonBlock,
  translated: TranslatedBlock,
  current = false,
  fallbacks?: QuizTranslationFallback[],
): LessonBlock {
  switch (original.type) {
    case "theory":
      return {
        ...original,
        ...(translated.title !== undefined ? { title: translated.title } : {}),
        ...(translated.markdown !== undefined ? { markdown: translated.markdown } : {}),
      };
    case "code":
      return applyCodeTranslation(original, translated);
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
      return applyQuizTranslation(original, translated, current, fallbacks);
    case "exercise":
      if ("statement" in original) return applyExerciseTranslation(original, translated);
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
  current = false,
  fallbacks?: QuizTranslationFallback[],
  languages?: ReadingLanguages,
) {
  if (!translated && !languages) return blocks;
  return blocks.map((block) => {
    const blockFallbacks: QuizTranslationFallback[] = [];
    const overlay = translated?.[block.id];
    const parsed =
      overlay?.type === block.type
        ? ReadableBlock.safeParse(applyBlockTranslation(block, overlay, current, blockFallbacks))
        : undefined;
    fallbacks?.push(...blockFallbacks);
    const shown = parsed?.success ? parsed.data : block;
    if (!languages || shown.type !== "quiz") return shown;
    const fellBack = (index: number, variant?: number) =>
      blockFallbacks.some((f) => f.questionIndex === index && f.variantIndex === variant);
    return {
      ...shown,
      questions: shown.questions.map((q, i) => {
        const text = parsed?.success && !fellBack(i) ? overlay?.questions?.[i] : undefined;
        return {
          ...q,
          lang: text ? languages.reading : languages.original,
          ...(text &&
            q.explanation &&
            text.explanation === undefined && {
              explanationLang: languages.original,
            }),
          ...(text &&
            q.variants && {
              variants: q.variants.map((variant, j) =>
                variant.prompt && (!text.variants?.[j]?.prompt || fellBack(i, j))
                  ? { ...variant, promptLang: languages.original }
                  : variant,
              ),
            }),
        };
      }),
    };
  });
}

export interface TrackTextTranslation {
  language: string;
  sourceRevision: number;
  title: string | null;
  description: string | null;
}

export interface TopicTextTranslation {
  language: string;
  sourceRevision: number;
  title: string | null;
}

export interface LessonTextTranslation {
  language: string;
  sourceRevision: number;
  blocks: LessonTranslationBlocks;
  terms?: LessonTranslationTerms;
}

const translatedTextKeys = [
  "prediction",
  "notes",
  "files",
  "title",
  "markdown",
  "explanation",
  "before",
  "after",
  "caption",
  "source",
  "note",
  "prompt",
  "solution",
  "hints",
  "questions",
] as const;

function hasExerciseText(value: unknown): boolean {
  if (typeof value === "string") return value.length > 0;
  return (
    !!value &&
    typeof value === "object" &&
    Object.entries(value).some(
      ([key, child]) => key !== "id" && key !== "tier" && hasExerciseText(child),
    )
  );
}

function hasTranslatedText(blockType: string, translated: TranslatedBlock | undefined) {
  if (!translated || translated.type !== blockType) return false;
  if (translated.exercise) return hasExerciseText(translated.exercise);
  for (const key of translatedTextKeys) {
    const value = translated[key];
    if (typeof value === "string" && value.length > 0) return true;
    if (Array.isArray(value) && value.length > 0) return true;
  }
  return false;
}

function blockIdentity(block: unknown) {
  if (!block || typeof block !== "object") return;
  const id = "id" in block && typeof block.id === "string" ? block.id : "";
  const type = "type" in block && typeof block.type === "string" ? block.type : "";
  if (!id) return;
  return { id, type };
}

/** Block ids whose Translation has no text. The original language has none. A missing Translation lists every Block. */
export function untranslatedBlockIds(
  blocks: readonly unknown[],
  translated: LessonTranslationBlocks | null | undefined,
  status: TranslationStatus,
): string[] {
  const ids: string[] = [];
  for (const block of blocks) {
    const identity = blockIdentity(block);
    if (identity) ids.push(identity.id);
  }
  if (status === "original") return [];
  if (status === "missing" || !translated) return ids;
  return ids.filter((id) => {
    const block = blocks.find((item) => blockIdentity(item)?.id === id);
    const identity = blockIdentity(block);
    return !identity || !hasTranslatedText(identity.type, translated[id]);
  });
}

export interface VisibleLanguageInput {
  primaryLanguage: string;
  availableLanguages: readonly string[];
  trackTranslations: readonly Pick<TrackTextTranslation, "language" | "title" | "description">[];
  topics: readonly {
    language: string;
    translations: readonly Pick<TopicTextTranslation, "language" | "title">[];
  }[];
}

function covered(value: string | null | undefined) {
  return value != null;
}

function languageCovered(language: string, input: VisibleLanguageInput) {
  const track = input.trackTranslations.find((row) => row.language === language);
  if (!track || !covered(track.title) || !covered(track.description)) return false;
  return input.topics.every(
    (topic) =>
      topic.language === language ||
      topic.translations.some((row) => row.language === language && covered(row.title)),
  );
}

/**
 * A language is visible when it is available and the Track title and description
 * and every member Topic title are translated or original. The Primary Language
 * is always visible. A stale Translation still counts. Order follows Available Languages.
 */
export function visibleLanguages(input: VisibleLanguageInput): string[] {
  const visible: string[] = [];
  for (const language of input.availableLanguages) {
    if (visible.includes(language)) continue;
    if (language === input.primaryLanguage || languageCovered(language, input))
      visible.push(language);
  }
  return visible;
}

export interface LanguageTranslationStatus {
  language: string;
  status: TranslationStatus;
}

export interface LessonLanguageStatus extends LanguageTranslationStatus {
  untranslatedBlockIds: string[];
  untranslatedTermIds?: string[];
}

export interface TranslationReport {
  primaryLanguage: string;
  availableLanguages: string[];
  visibleLanguages: string[];
  language?: string;
  track: { languages: LanguageTranslationStatus[] };
  topics: { id: string; slug: string; languages: LanguageTranslationStatus[] }[];
  lessons: { id: string; topicId: string; languages: LessonLanguageStatus[] }[];
}

export interface TranslationReportTopic {
  id: string;
  slug: string;
  language: string;
  revision: number;
  translations: readonly TopicTextTranslation[];
  lessons: readonly {
    id: string;
    title?: string;
    language: string;
    revision: number;
    blocks: readonly unknown[];
    terms?: LessonTerms;
    translations: readonly LessonTextTranslation[];
  }[];
}

export interface TranslationReportInput {
  primaryLanguage: string;
  availableLanguages: readonly string[];
  requestedLanguage?: string;
  revision: number;
  trackTranslations: readonly TrackTextTranslation[];
  topics: readonly TranslationReportTopic[];
}

function listedLanguages(languages: readonly string[], requested: string | undefined) {
  const available: string[] = [];
  for (const language of languages) {
    if (!available.includes(language)) available.push(language);
  }
  if (requested !== undefined && !available.includes(requested)) {
    throw new RangeError("Language is not an Available Language of this Track");
  }
  return { available, reported: requested !== undefined ? [requested] : available };
}

function statusFor(
  originalLanguage: string,
  revision: number,
  rows: readonly { language: string; sourceRevision: number }[],
  language: string,
): TranslationStatus {
  return translationStatus(
    originalLanguage,
    language,
    rows.find((row) => row.language === language)?.sourceRevision,
    revision,
  );
}

export function translationReport(input: TranslationReportInput): TranslationReport {
  const { available, reported } = listedLanguages(
    input.availableLanguages,
    input.requestedLanguage,
  );
  const trackStatuses = reported.map((language) => ({
    language,
    status: statusFor(input.primaryLanguage, input.revision, input.trackTranslations, language),
  }));
  const topics = input.topics.map((topic) => ({
    id: topic.id,
    slug: topic.slug,
    languages: reported.map((language) => ({
      language,
      status: statusFor(topic.language, topic.revision, topic.translations, language),
    })),
  }));
  const lessons = input.topics.flatMap((topic) =>
    topic.lessons.map((lesson) => ({
      id: lesson.id,
      topicId: topic.id,
      languages: reported.map((language) => {
        const row = lesson.translations.find((item) => item.language === language);
        const status = translationStatus(
          lesson.language,
          language,
          row?.sourceRevision,
          lesson.revision,
        );
        return {
          language,
          status,
          ...(lesson.terms?.length
            ? { untranslatedTermIds: untranslatedTermIds(lesson.terms, row?.terms, status) }
            : {}),
          untranslatedBlockIds: untranslatedBlockIds(lesson.blocks, row?.blocks, status),
        };
      }),
    })),
  );
  return {
    primaryLanguage: input.primaryLanguage,
    availableLanguages: available,
    visibleLanguages: visibleLanguages(input),
    ...(input.requestedLanguage !== undefined ? { language: input.requestedLanguage } : {}),
    track: { languages: trackStatuses },
    topics,
    lessons,
  };
}
