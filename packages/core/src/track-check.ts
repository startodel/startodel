import {
  collectLessonVocabulary,
  exampleParser,
  quizTermWarning,
  type UntaughtQuizTerm,
} from "./quiz-terms.ts";
import { quizPositionIssues, quizTextIssues, translatedQuizTextIssues } from "./quiz-text.ts";
import { normalizeAnswer } from "./answer.ts";
import {
  distinctiveCodeLines,
  distinctiveHiddenTestLines,
  hiddenTestLineCopied,
  lessonTeachingIssues,
} from "./lesson-quality.ts";
import { lessonMarkdownParser, lessonMarkdownText, lessonTermOccursIn } from "./lesson-terms.ts";
import { earlyTopicIds, isEasyEntryExercise, scorecardExerciseKinds } from "./scorecard-facts.ts";
import { lessonEffort } from "./lesson-effort.ts";
import {
  executableTask,
  programTask,
  type ExerciseV2Input,
  type StoredExercise,
  ReadableBlock,
  type LessonTerms,
  parseHttpUrl,
  type TrackSources,
} from "./content.ts";
import type { LessonTranslationBlocks, LessonTranslationTerms } from "./translation.ts";
import { isCodeLanguage } from "./code-language.ts";
import {
  ANSWER_SKEW_MIN_QUESTIONS,
  ANSWER_SKEW_MIN_SHARE_DENOMINATOR,
  ANSWER_SKEW_MIN_SHARE_NUMERATOR,
  LESSON_TARGET_MINUTES,
  lessonSizeMetrics,
  visitBlockFields,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  MIN_TRACK_DESCRIPTION_LENGTH,
  TOPIC_LESSON_COUNT,
} from "./lesson-limits.ts";
import {
  applyQuizTranslation,
  translationStatus,
  untranslatedTermIds,
  type QuizTranslationFallback,
} from "./translation.ts";
import {
  checkTrackGraph,
  type TrackGraphEdge,
  type TrackGraphIssueCode,
  type TrackGraphSeverity,
} from "./track-graph.ts";

export type TrackCheckIssueCode =
  | TrackGraphIssueCode
  | "topic_without_lessons"
  | "topic_lesson_count"
  | "topic_summary_not_plain_text"
  | "track_audience_missing"
  | "topic_objectives_missing"
  | "topic_objectives_count"
  | "topic_objective_not_plain_text"
  | "lesson_without_blocks"
  | "quiz_correct_index"
  | "quiz_too_few_options"
  | "quiz_duplicate_options"
  | "quiz_option_position_reference"
  | "quiz_option_missing_feedback"
  | "quiz_missing_variant"
  | "quiz_invalid_text"
  | "lesson_term_unused"
  | "lesson_term_never_tested"
  | "lesson_without_quiz"
  | "answer_skew_lesson"
  | "answer_skew_track"
  | "track_exercise_kind_skew"
  | "track_missing_easy_ramp"
  | "quiz_correct_longer"
  | "quiz_duplicate_question"
  | "quiz_term_not_taught"
  | "quiz_question_needs_code"
  | "exercise_auto_migrated"
  | "exercise_invalid_lesson"
  | "exercise_too_long"
  | "exercise_multiple_goals"
  | "exercise_no_visible_check"
  | "exercise_too_few_checks"
  | "exercise_no_hints"
  | "exercise_single_hint_tier"
  | "exercise_without_examples"
  | "exercise_hidden_test_leaks"
  | "exercise_hint_leaks_solution"
  | "exercise_answer_tolerance_suspicious"
  | "exercise_answer_duplicate_accepted"
  | "exercise_order_spoiler"
  | "lesson_too_many_blocks"
  | "lesson_text_too_long"
  | "lesson_code_too_long"
  | "code_line_too_long"
  | "lesson_too_many_code_blocks"
  // Legacy reports can contain these two codes. New checks never emit them.
  | "theory_too_short"
  | "code_explanation_too_short"
  | "block_too_many_new_terms"
  | "teaching_forward_reference"
  | "code_without_trace"
  | "expected_output_mismatch"
  | "expected_output_not_verified"
  | "expected_output_nonzero_exit"
  | "code_retold_in_following_theory"
  | "code_not_runnable_when_runtime_available"
  | "run_instruction_in_prose"
  | "prediction_in_prose"
  | "predict_output_without_prediction"
  | "prediction_mode_conflict"
  | "topic_without_quiz"
  | "topic_without_write_exercise"
  | "track_without_links"
  | "topic_without_diagram"
  | "lesson_too_short"
  | "short_track_description"
  | "translation_missing"
  | "translation_stale";

export interface TrackCheckIssue {
  code: TrackCheckIssueCode;
  severity: TrackGraphSeverity;
  /** Affected Topic Slugs. A cycle lists the path. A Track-level issue uses an empty list. */
  slugs: string[];
  topicId?: string;
  lessonId?: string;
  blockId?: string;
  exerciseId?: string;
  stepId?: string;
  /** Zero-based position within the Quiz Block. */
  questionIndex?: number;
  /** Zero-based position within the question's options. */
  optionIndex?: number;
  /** Relative to the Block, Track Exercise body or Lesson glossary. Link issues name the list. */
  patchPath?: string;
  /** First differing stdout line, only in the Owner's MCP report. */
  diff?: string;
  /** First occurrence of each reported term, in authored wording. */
  untaughtTerms?: UntaughtQuizTerm[];
  /** Available Language this Translation warning is about. */
  language?: string;
  message: string;
}

export interface TrackCheckReport {
  /** False when any issue has severity error. Warnings still leave this true. */
  ok: boolean;
  issues: TrackCheckIssue[];
}

export interface TrackCheckTranslationRef {
  language: string;
  sourceRevision: number;
  terms?: LessonTranslationTerms;
}

export interface TrackCheckLesson {
  id: string;
  title: string;
  blocks: unknown;
  terms?: LessonTerms;
  language?: string;
  revision?: number;
  translations?: readonly (TrackCheckTranslationRef & { blocks?: LessonTranslationBlocks })[];
}

export interface TrackCheckTopic {
  slug: string;
  topicId: string;
  summary?: string | null;
  objectives?: readonly string[];
  language?: string;
  revision?: number;
  translations?: readonly TrackCheckTranslationRef[];
  /** In Lesson position order within this Topic. */
  lessons: readonly TrackCheckLesson[];
}

export interface TrackCheckTranslations {
  /** Primary Language, which is the original language of the Track text. */
  primaryLanguage: string;
  availableLanguages: readonly string[];
  revision: number;
  translations: readonly TrackCheckTranslationRef[];
}

/**
 * A correct option is a length tell when it is strictly longer than 13/10 of the
 * mean distractor and at least this many characters longer than that mean.
 */
export const QUIZ_CORRECT_LENGTH_NUMERATOR = 13;
export const QUIZ_CORRECT_LENGTH_DENOMINATOR = 10;
export const QUIZ_CORRECT_LENGTH_MIN_EXTRA = 15;
/** At least one trimmed option must reach this length for a length warning. */
export const QUIZ_LENGTH_TELL_MIN_OPTION_LENGTH = 30;

/**
 * Across a Track, one correctIndex is mildly skewed when it holds more than
 * two fifths of at least this many in-range answers, and that share also beats
 * an even split of the widest question. Two options are even at one half, so a
 * fair split stays quiet. The three-quarter rule still applies from four answers.
 */
export const ANSWER_SKEW_TRACK_MILD_MIN_QUESTIONS = 10;
export const ANSWER_SKEW_TRACK_MILD_SHARE_NUMERATOR = 2;
export const ANSWER_SKEW_TRACK_MILD_SHARE_DENOMINATOR = 5;

/** Near-duplicate prompts, after normalization, need at least this many characters. */
export const QUIZ_NEAR_DUPLICATE_MIN_LENGTH = 24;

const CODE_ORDER: readonly TrackCheckIssueCode[] = [
  "unknown_slug",
  "cycle",
  "topic_without_lessons",
  "lesson_without_blocks",
  "exercise_invalid_lesson",
  "quiz_correct_index",
  "quiz_too_few_options",
  "quiz_duplicate_options",
  "quiz_invalid_text",
  "quiz_option_position_reference",
  "quiz_option_missing_feedback",
  "quiz_missing_variant",
  "backwards_edge",
  "missing_prerequisite",
  "unreachable",
  "topic_lesson_count",
  "topic_summary_not_plain_text",
  "track_audience_missing",
  "topic_objectives_missing",
  "topic_objectives_count",
  "topic_objective_not_plain_text",
  "lesson_without_quiz",
  "lesson_term_unused",
  "lesson_term_never_tested",
  "answer_skew_lesson",
  "answer_skew_track",
  "track_exercise_kind_skew",
  "track_missing_easy_ramp",
  "quiz_correct_longer",
  "quiz_duplicate_question",
  "quiz_term_not_taught",
  "quiz_question_needs_code",
  "exercise_auto_migrated",
  "exercise_too_long",
  "exercise_multiple_goals",
  "exercise_no_visible_check",
  "exercise_too_few_checks",
  "exercise_no_hints",
  "exercise_single_hint_tier",
  "exercise_without_examples",
  "exercise_hidden_test_leaks",
  "exercise_hint_leaks_solution",
  "exercise_answer_tolerance_suspicious",
  "exercise_answer_duplicate_accepted",
  "exercise_order_spoiler",
  "lesson_too_many_blocks",
  "lesson_text_too_long",
  "lesson_code_too_long",
  "code_line_too_long",
  "lesson_too_many_code_blocks",
  "theory_too_short",
  "code_explanation_too_short",
  "block_too_many_new_terms",
  "teaching_forward_reference",
  "code_without_trace",
  "expected_output_mismatch",
  "expected_output_not_verified",
  "expected_output_nonzero_exit",
  "code_retold_in_following_theory",
  "code_not_runnable_when_runtime_available",
  "run_instruction_in_prose",
  "prediction_in_prose",
  "predict_output_without_prediction",
  "prediction_mode_conflict",
  "topic_without_quiz",
  "topic_without_write_exercise",
  "track_without_links",
  "topic_without_diagram",
  "lesson_too_short",
  "short_track_description",
  "translation_missing",
  "translation_stale",
];
export { CODE_ORDER as trackCheckIssueCodes };

interface Draft extends TrackCheckIssue {
  blockIndex?: number;
  topicIndex: number;
  lessonIndex: number;
  languageIndex: number;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
}

function lessonLabel(lesson: TrackCheckLesson) {
  const title = lesson.title.trim();
  return title ? `Lesson "${title}" (${lesson.id})` : `Lesson ${lesson.id}`;
}

function blocksOf(lesson: TrackCheckLesson): unknown[] | undefined {
  return Array.isArray(lesson.blocks) ? lesson.blocks : undefined;
}

function optionList(question: Record<string, unknown> | undefined) {
  return Array.isArray(question?.options)
    ? question.options.map((option) => option?.text)
    : undefined;
}

/** In-range correctIndex values. Invalid questions stay out of the skew count. */
function answerKey(blocks: unknown[] | undefined) {
  const indexes: number[] = [];
  let maxOptions = 0;
  if (!blocks) return { indexes, maxOptions };
  for (const block of blocks) {
    const record = asRecord(block);
    if (record?.type !== "quiz" || !Array.isArray(record.questions)) continue;
    for (const question of record.questions) {
      const row = asRecord(question);
      const options = optionList(row);
      const index = row?.correctIndex;
      if (!options || typeof index !== "number" || !Number.isInteger(index)) continue;
      if (index < 0 || index >= options.length) continue;
      indexes.push(index);
      if (options.length > maxOptions) maxOptions = options.length;
    }
  }
  return { indexes, maxOptions };
}

function leading(indexes: readonly number[]) {
  const counts = new Map<number, number>();
  for (const index of indexes) counts.set(index, (counts.get(index) ?? 0) + 1);
  let index = Number.POSITIVE_INFINITY;
  let count = 0;
  for (const [candidate, total] of counts) {
    if (total > count || (total === count && candidate < index)) {
      count = total;
      index = candidate;
    }
  }
  return { index, count, total: indexes.length };
}

function skewed(indexes: readonly number[]) {
  if (indexes.length < ANSWER_SKEW_MIN_QUESTIONS) return;
  const lead = leading(indexes);
  if (lead.count * ANSWER_SKEW_MIN_SHARE_DENOMINATOR < lead.total * ANSWER_SKEW_MIN_SHARE_NUMERATOR)
    return;
  return lead;
}

function trackSkewed(indexes: readonly number[], maxOptions: number) {
  const severe = skewed(indexes);
  if (severe) return severe;
  if (indexes.length < ANSWER_SKEW_TRACK_MILD_MIN_QUESTIONS) return;
  const lead = leading(indexes);
  const aboveForty =
    lead.count * ANSWER_SKEW_TRACK_MILD_SHARE_DENOMINATOR >
    lead.total * ANSWER_SKEW_TRACK_MILD_SHARE_NUMERATOR;
  const aboveEven = maxOptions < 2 || lead.count * maxOptions > lead.total;
  if (!aboveForty || !aboveEven) return;
  return lead;
}

function quizBlockId(block: Record<string, unknown>) {
  return typeof block.id === "string" && block.id ? block.id : "quiz";
}

function normalizeQuestion(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/ +/g, " ")
    .trim();
}

const EXAMPLE_REFERENCES = [
  /\b(?:this (?:code|snippet|component|render|example)|the following|in the (?:example|code))\b/,
  /\babove\b(?! (?:\d|zero\b|sea level\b|(?:the |a )?(?:limit|threshold)\b))/,
  /(?:^| )(?:этот|следующий) (?:код|компонент|фрагмент|пример)(?: |$)/,
  /(?:^| )(?:код|компонент|фрагмент|пример|функция|вызов|строка|листинг|показан\p{L}*|привед[её]н\p{L}*) выше(?: |$)/u,
  /(?:^| )(?:в (?:коде|примере)|(?:этом|следующем) (?:коде|примере|фрагменте|компоненте|рендере))(?: |$)/,
];

// After a prose Comparison, prefer that immediate context for generic references.
const CODE_REFERENCES = [
  /\b(?:this (?:code|component|render)|in the code|(?:code|function|call) above)\b/,
  /(?:^| )(?:этот|следующий) (?:код|компонент)(?: |$)/,
  /(?:^| )(?:код|компонент|функция|вызов|листинг) выше(?: |$)/,
  /(?:^| )(?:в коде|(?:этом|следующем) (?:коде|компоненте|рендере))(?: |$)/,
];

const IDENTIFIER = /(?<![$\p{ID_Continue}])[$_\p{ID_Start}][$\p{ID_Continue}]*/gu;

function isCodeExample(block: Record<string, unknown> | undefined) {
  return block?.type === "code" || (block?.type === "comparison" && isCodeLanguage(block.language));
}

function collectExampleIdentifiers(
  block: Record<string, unknown>,
  declarations: Set<string>,
  quizSources: Map<string, string | undefined>,
) {
  if (typeof block.language !== "string") return;
  const languageParser = exampleParser(block.language);
  if (!languageParser) return;
  const blockId = typeof block.id === "string" ? block.id : undefined;
  const collect = (source: unknown, forQuiz: boolean) => {
    if (typeof source !== "string") return;
    languageParser.parse(source).iterate({
      enter(node) {
        // Follow top-level declarations and their binding patterns, skipping bodies and initializers.
        switch (node.name) {
          case "Script":
          case "ExportDeclaration":
          case "AmbientDeclaration":
          case "FunctionDeclaration":
          case "AmbientFunctionDeclaration":
          case "ObjectPattern":
          case "ArrayPattern":
          case "PatternProperty":
            return true;
          case "ClassDeclaration":
            // In an anonymous default export, Lezer can recover past `extends` and label the base as the class name.
            return !node.node.getChild("⚠", "class", "VariableDefinition");
          case "VariableDeclaration":
            return ["const", "let", "var"].includes(node.node.firstChild?.name ?? "");
          case "VariableDefinition": {
            const name = source.slice(node.from, node.to);
            if (name.length > 1) {
              declarations.add(name);
              if (forQuiz && !quizSources.has(name)) quizSources.set(name, blockId);
            }
            break;
          }
        }
        return false;
      },
    });
  };
  if (block.type === "comparison") {
    collect(block.before, true);
    collect(block.after, true);
  } else if (Array.isArray(block.files)) {
    // Helper declarations still count for teaching vocabulary, not for stand-alone Quiz questions.
    for (const item of block.files) {
      const file = asRecord(item);
      collect(file?.code, typeof block.entry === "string" && file?.path === block.entry);
    }
  } else collect(block.code, true);
}

function refersToExample(text: string, allowGeneric: boolean) {
  const words = normalizeQuestion(text).replace(
    /\b(?:which (?:one )?of the following|(?:all|none) of the above)\b/g,
    " ",
  );
  return (allowGeneric ? EXAMPLE_REFERENCES : CODE_REFERENCES).some((pattern) =>
    pattern.test(words),
  );
}

function hasSnippet(code: unknown) {
  const source = asRecord(code)?.source;
  return typeof source === "string" && source.trim().length > 0;
}

function hasCodeTag(code: unknown) {
  return isCodeLanguage(asRecord(code)?.language);
}

function suppliesCode(row: unknown) {
  const item = asRecord(row);
  return hasCodeTag(item?.code) && hasSnippet(item?.code);
}

function questionHasCode(question: unknown) {
  const variants = asRecord(question)?.variants;
  return suppliesCode(question) || (Array.isArray(variants) && variants.some(suppliesCode));
}

function hasAnnotatedExample(block: Record<string, unknown> | undefined) {
  if (block?.type !== "comparison" && block?.type !== "video") return false;
  const parsed = ReadableBlock.safeParse(block).data;
  if (parsed?.type === "video") return !!parsed.note?.trim();
  return (
    parsed?.type === "comparison" &&
    !isCodeLanguage(parsed.language) &&
    parsed.before.trim() !== parsed.after.trim() &&
    !!parsed.explanation?.trim()
  );
}

type CodeContext = {
  inLesson: boolean;
  followsCode: boolean;
  followsProseComparison: boolean;
  identifiers: ReadonlyMap<string, string | undefined>;
};

function questionNeedsCode(
  question: Record<string, unknown> | undefined,
  examples: CodeContext,
  inQuiz: boolean,
) {
  if (hasSnippet(question?.code)) return false;
  const optedIntoCode = hasCodeTag(question?.code);
  const fields = [question?.prompt, ...(optionList(question) ?? [])].map((text) => ({
    text,
    explicit: optedIntoCode,
  }));
  if (Array.isArray(question?.variants)) {
    for (const variant of question.variants) {
      if (!hasSnippet(variant?.code))
        fields.push({
          text: variant?.prompt,
          explicit: optedIntoCode || hasCodeTag(variant?.code),
        });
    }
  }

  let needsCode = examples.followsCode;
  for (const { text, explicit } of fields) {
    if (typeof text !== "string" || !(explicit || examples.inLesson || inQuiz)) continue;
    const name = examples.identifiers.size
      ? text.match(IDENTIFIER)?.find((word) => examples.identifiers.has(word))
      : undefined;
    if (name) {
      const blockId = examples.identifiers.get(name);
      return blockId ? { name, blockId } : true;
    }
    needsCode ||= refersToExample(text, explicit || !examples.followsProseComparison);
  }
  return needsCode;
}

function fingerprint(prompt: string) {
  const grams = new Map<string, number>();
  if (prompt.length < QUIZ_NEAR_DUPLICATE_MIN_LENGTH) return { grams, keys: [prompt] };
  const total = prompt.length - 1;
  for (let i = 0; i < total; i++) {
    const gram = prompt.slice(i, i + 2);
    grams.set(gram, (grams.get(gram) ?? 0) + 1);
  }
  // Dice >= 0.9 requires at least 9/11 of either multiset to overlap (even if
  // the smaller one is entirely shared). Sort both by the same order: their
  // first shared gram must occur before either remaining suffix is too small.
  const keys: string[] = [];
  let remaining = total;
  for (const gram of [...grams.keys()].sort()) {
    keys.push(gram);
    remaining -= grams.get(gram)!;
    if (11 * remaining < 9 * total) break;
  }
  return { grams, keys };
}

function nearDuplicate(left: SeenQuestion, right: SeenQuestion) {
  if (left.code?.language !== right.code?.language || left.code?.source !== right.code?.source)
    return false;
  if (left.normalized === right.normalized) return true;
  if (!left.grams.size || !right.grams.size) return false;
  const leftSize = left.normalized.length - 1;
  const rightSize = right.normalized.length - 1;
  const required = Math.ceil((9 * (leftSize + rightSize)) / 20);
  if (Math.min(leftSize, rightSize) < required) return false;
  let misses = 0;
  for (const [gram, count] of left.grams) {
    misses += Math.max(0, count - (right.grams.get(gram) ?? 0));
    if (leftSize - misses < required) return false;
  }
  return true;
}

function hasQuiz(blocks: unknown[] | undefined) {
  return !!blocks?.some((block) => asRecord(block)?.type === "quiz");
}

function draft(issue: TrackCheckIssue, topicIndex = 0, lessonIndex = 0, languageIndex = 0): Draft {
  return { ...issue, topicIndex, lessonIndex, languageIndex };
}

function availableLanguageList(languages: readonly string[]) {
  const unique: string[] = [];
  for (const language of languages) if (!unique.includes(language)) unique.push(language);
  return unique;
}

function translationIssues(input: {
  translations?: TrackCheckTranslations;
  topicsContent?: readonly TrackCheckTopic[];
}): Draft[] {
  const coverage = input.translations;
  if (!coverage) return [];
  const languages = availableLanguageList(coverage.availableLanguages);
  const issues: Draft[] = [];
  const scan = (
    entity: {
      language?: string;
      revision?: number;
      terms?: LessonTerms;
      blocks?: unknown;
      translations?: readonly (TrackCheckTranslationRef & { blocks?: LessonTranslationBlocks })[];
    },
    label: string,
    place: { slugs: string[]; topicId?: string; lessonId?: string },
    topicIndex: number,
    lessonIndex: number,
  ) => {
    if (entity.language === undefined || entity.revision == null) return;
    const originalLanguage = entity.language;
    const revision = entity.revision;
    for (const [languageIndex, language] of languages.entries()) {
      const row = entity.translations?.find((item) => item.language === language);
      const status = translationStatus(originalLanguage, language, row?.sourceRevision, revision);
      if (row?.blocks && Array.isArray(entity.blocks)) {
        const fallbacks: QuizTranslationFallback[] = [];
        for (const block of entity.blocks) {
          const record = asRecord(block);
          if (record?.type !== "quiz" || typeof record.id !== "string") continue;
          const overlay = row.blocks[record.id];
          if (overlay?.type !== "quiz" || !overlay.questions) continue;
          const original = ReadableBlock.safeParse(block);
          if (original.success && original.data.type === "quiz")
            applyQuizTranslation(
              original.data,
              overlay,
              row.sourceRevision === revision,
              fallbacks,
            );
        }
        for (const { blockId, questionIndex, variantIndex } of fallbacks) {
          const patchPath =
            `questions[${questionIndex}]` +
            (variantIndex === undefined ? "" : `.variants[${variantIndex}]`);
          issues.push(
            draft(
              {
                ...place,
                code: "translation_stale",
                severity: "warning",
                language,
                blockId,
                questionIndex,
                patchPath,
                message: `${label} uses the original wording for ${blockId} ${patchPath} in ${language}. Rewrite the Quiz Translation.`,
              },
              topicIndex,
              lessonIndex,
              languageIndex,
            ),
          );
        }
      }
      if (row && entity.terms) {
        const missing = untranslatedTermIds(entity.terms, row.terms, status);
        if (missing.length)
          issues.push(
            draft(
              {
                ...place,
                code: "translation_missing",
                severity: "warning",
                language,
                patchPath: "terms",
                message: `${label} is missing Term translations in ${language}: ${missing.join(", ")}.`,
              },
              topicIndex,
              lessonIndex,
              languageIndex,
            ),
          );
      }
      if (status !== "missing" && status !== "stale") continue;
      issues.push(
        draft(
          {
            code: status === "missing" ? "translation_missing" : "translation_stale",
            severity: "warning",
            language,
            ...place,
            message:
              status === "missing"
                ? `${label} has no Translation in ${language}.`
                : `${label} Translation in ${language} is stale.`,
          },
          topicIndex,
          lessonIndex,
          languageIndex,
        ),
      );
    }
  };
  scan(
    {
      language: coverage.primaryLanguage,
      revision: coverage.revision,
      translations: coverage.translations,
    },
    "Track text",
    { slugs: [] },
    0,
    0,
  );
  for (const [topicIndex, topic] of (input.topicsContent ?? []).entries()) {
    scan(
      topic,
      `Topic ${topic.slug}`,
      { slugs: [topic.slug], topicId: topic.topicId },
      topicIndex + 1,
      0,
    );
    for (const [lessonIndex, lesson] of topic.lessons.entries()) {
      scan(
        lesson,
        `${lessonLabel(lesson)} in ${topic.slug}`,
        { slugs: [topic.slug], topicId: topic.topicId, lessonId: lesson.id },
        topicIndex + 1,
        lessonIndex + 1,
      );
    }
  }
  return issues;
}

const KIND_SKEW_MIN_TASKS = 5;
const KIND_SKEW_SHARE_NUMERATOR = 4;
const KIND_SKEW_SHARE_DENOMINATOR = 5;
const EASY_RAMP_MIN_EXERCISES = 3;

function optionFeedbackMissing(option: unknown) {
  const feedback = asRecord(option)?.feedback;
  return typeof feedback !== "string" || !feedback.trim();
}

function questionVariantsMissing(question: Record<string, unknown> | undefined) {
  return !Array.isArray(question?.variants) || question.variants.length === 0;
}

function* quizTermScanTexts(question: Record<string, unknown>) {
  if (typeof question.prompt === "string") yield question.prompt;
  if (Array.isArray(question.variants))
    for (const variant of question.variants) {
      const row = asRecord(variant);
      if (typeof row?.prompt === "string") yield row.prompt;
      const code = asRecord(row?.code);
      if (typeof code?.source === "string") yield code.source;
    }
  const code = asRecord(question.code);
  if (typeof code?.source === "string") yield code.source;
  if (Array.isArray(question.options))
    for (const option of question.options) {
      const row = asRecord(option);
      if (typeof row?.text === "string") yield row.text;
      if (typeof row?.feedback === "string") yield row.feedback;
    }
  if (typeof question.explanation === "string") yield question.explanation;
}

function* markdownTexts(value: unknown) {
  if (typeof value === "string") yield* lessonMarkdownText(value);
}

function* exerciseLearnerTexts(body: StoredExercise) {
  yield* markdownTexts(body.title);
  yield* markdownTexts(body.introduction);
  const { statement } = body;
  yield* markdownTexts(statement.goal);
  for (const key of ["requirements", "constraints"] as const)
    for (const value of statement[key]) yield* markdownTexts(value);
  for (const example of statement.examples) {
    yield* markdownTexts(example.input);
    yield* markdownTexts(example.output);
  }
  for (const task of "steps" in body ? body.steps : [body]) {
    if ("instructions" in task) yield* markdownTexts(task.instructions);
    for (const hint of task.hints) yield* markdownTexts(hint.text);
    if (task.kind === "order") for (const item of task.items) yield* markdownTexts(item.text);
    for (const check of task.checks) {
      yield* markdownTexts(check.title);
      yield* markdownTexts(check.onFail);
    }
    yield* markdownTexts(task.explanation);
    if ("rubric" in task && task.rubric) for (const item of task.rubric) yield* markdownTexts(item);
  }
}

function termOccursIn(term: LessonTerms[number], texts: Iterable<string>) {
  for (const text of texts) if (lessonTermOccursIn(text, term)) return true;
  return false;
}

function exerciseKinds(body: StoredExercise) {
  return ("steps" in body ? body.steps : [body]).map((task) => task.kind);
}

function quizIssues(
  vocabulary: ReturnType<typeof collectLessonVocabulary>,
  block: Record<string, unknown>,
  examples: CodeContext,
  topic: TrackCheckTopic,
  lesson: TrackCheckLesson,
  topicIndex: number,
  lessonIndex: number,
) {
  const blockId = quizBlockId(block);
  const whereLesson = `${lessonLabel(lesson)}, Block ${blockId},`;
  const questions = Array.isArray(block.questions) ? block.questions : undefined;
  const issues: Draft[] = [];
  const place = { slugs: [topic.slug], topicId: topic.topicId, lessonId: lesson.id, blockId };
  for (const { path: _path, ...issue } of quizTextIssues(questions)) {
    issues.push(
      draft(
        { ...place, ...issue, code: "quiz_invalid_text", severity: "error" },
        topicIndex,
        lessonIndex,
      ),
    );
  }
  for (const issue of quizPositionIssues(questions))
    issues.push(draft({ ...place, ...issue }, topicIndex, lessonIndex));
  if (!questions || questions.length === 0) {
    issues.push(
      draft(
        {
          code: "quiz_too_few_options",
          severity: "error",
          ...place,
          patchPath: "questions",
          message: `Quiz Block ${blockId} in ${lessonLabel(lesson)} has no questions.`,
        },
        topicIndex,
        lessonIndex,
      ),
    );
    return issues;
  }
  // An authored snippet can establish code context within its Quiz (not the whole Lesson).
  const inQuiz = questions.some(questionHasCode);
  for (const [index, question] of questions.entries()) {
    const row = asRecord(question);
    const options = optionList(row);
    const where = `Quiz question ${index + 1} in ${whereLesson}`;
    const questionPath = `questions[${index}]`;
    const base = {
      severity: "error" as const,
      ...place,
      questionIndex: index,
    };
    const wording = row && quizTermWarning(vocabulary, row, index);
    if (wording) {
      const locations = wording.untaughtTerms.map(({ term, optionIndex, variantIndex }) => {
        const field =
          optionIndex !== undefined
            ? `option ${optionIndex + 1}`
            : variantIndex !== undefined
              ? `variant ${variantIndex + 1} prompt`
              : "prompt";
        return `“${term}” (${field})`;
      });
      issues.push(
        draft(
          {
            ...base,
            ...wording,
            code: "quiz_term_not_taught",
            severity: "warning",
            message: `${where} uses unfamiliar wording: ${locations.join(", ")}. Use the Lesson’s wording, teach the term in the Lesson, or add it to the Lesson glossary.`,
          },
          topicIndex,
          lessonIndex,
        ),
      );
    }
    const needsCode = questionNeedsCode(row, examples, inQuiz);
    if (needsCode) {
      const reason =
        needsCode === true ? "" : `: "${needsCode.name}" is declared in Block ${needsCode.blockId}`;
      issues.push(
        draft(
          {
            ...base,
            code: "quiz_question_needs_code",
            severity: "warning",
            patchPath: `${questionPath}.code`,
            message: `${where} may need code${reason}. Attach the snippet to the question or rewrite it so it stands alone in a Practice Quiz.`,
          },
          topicIndex,
          lessonIndex,
        ),
      );
    }
    if (!options || options.length < 2) {
      issues.push(
        draft(
          {
            ...base,
            code: "quiz_too_few_options",
            patchPath: row ? `${questionPath}.options` : questionPath,
            message: `${where} has fewer than 2 options.`,
          },
          topicIndex,
          lessonIndex,
        ),
      );
    }
    if (options) {
      const seen = new Set<string>();
      const duplicateIndex = options.findIndex((option) => {
        const text = typeof option === "string" ? option.trim() : "";
        if (seen.has(text)) return true;
        seen.add(text);
        return false;
      });
      if (duplicateIndex >= 0) {
        issues.push(
          draft(
            {
              ...base,
              code: "quiz_duplicate_options",
              optionIndex: duplicateIndex,
              patchPath: `${questionPath}.options[${duplicateIndex}].text`,
              message: `${where} has duplicate options.`,
            },
            topicIndex,
            lessonIndex,
          ),
        );
      }
    }
    const correct = row?.correctIndex;
    const inRange =
      !!options &&
      typeof correct === "number" &&
      Number.isInteger(correct) &&
      correct >= 0 &&
      correct < options.length;
    if (!inRange) {
      issues.push(
        draft(
          {
            ...base,
            code: "quiz_correct_index",
            patchPath: row ? `${questionPath}.correctIndex` : questionPath,
            message: `${where} has a correctIndex that is missing or out of range.`,
          },
          topicIndex,
          lessonIndex,
        ),
      );
    } else if (options && typeof correct === "number") {
      const lengths = options.map((option) =>
        typeof option === "string" ? option.trim().length : 0,
      );
      const correctLength = lengths[correct] ?? 0;
      let distractorSum = 0;
      for (const [optionIndex, length] of lengths.entries()) {
        if (optionIndex !== correct) distractorSum += length;
      }
      const distractors = lengths.length - 1;
      const longer =
        distractors > 0 &&
        lengths.some((length) => length >= QUIZ_LENGTH_TELL_MIN_OPTION_LENGTH) &&
        correctLength * QUIZ_CORRECT_LENGTH_DENOMINATOR * distractors >
          distractorSum * QUIZ_CORRECT_LENGTH_NUMERATOR &&
        correctLength * distractors >= distractorSum + QUIZ_CORRECT_LENGTH_MIN_EXTRA * distractors;
      if (longer) {
        const average = Math.round(distractorSum / distractors);
        issues.push(
          draft(
            {
              ...base,
              code: "quiz_correct_longer",
              severity: "warning",
              optionIndex: correct,
              patchPath: `${questionPath}.options[${correct}].text`,
              message: `${where} has a correct option of ${correctLength} characters, longer than 1.3x the average distractor of ${average} characters.`,
            },
            topicIndex,
            lessonIndex,
          ),
        );
      }
    }
    const rawOptions = Array.isArray(row?.options) ? row.options : undefined;
    if (rawOptions && inRange && typeof correct === "number") {
      const missing = rawOptions.flatMap((option, optionIndex) =>
        optionIndex !== correct && optionFeedbackMissing(option) ? [optionIndex] : [],
      );
      if (missing.length) {
        const first = missing[0]!;
        const numbers = missing.map((optionIndex) => optionIndex + 1);
        issues.push(
          draft(
            {
              ...base,
              code: "quiz_option_missing_feedback",
              severity: "warning",
              optionIndex: first,
              patchPath: `${questionPath}.options[${first}].feedback`,
              message: `${where} is missing feedback on option${numbers.length === 1 ? "" : "s"} ${numbers.join(", ")}. Explain the misconception in each incorrect option.`,
            },
            topicIndex,
            lessonIndex,
          ),
        );
      }
    }
  }
  const missingVariants = questions.flatMap((question, index) =>
    questionVariantsMissing(asRecord(question)) ? [index] : [],
  );
  if (missingVariants.length) {
    const first = missingVariants[0]!;
    const numbers = missingVariants.map((index) => index + 1);
    issues.push(
      draft(
        {
          code: "quiz_missing_variant",
          severity: "warning",
          ...place,
          questionIndex: first,
          patchPath: `questions[${first}].variants`,
          message: `Quiz Block ${blockId} in ${lessonLabel(lesson)} has no Question Variant for question${numbers.length === 1 ? "" : "s"} ${numbers.join(", ")}. Add a Re-ask wording so Practice does not repeat the same prompt.`,
        },
        topicIndex,
        lessonIndex,
      ),
    );
  }
  return issues;
}

interface SeenQuestion {
  topic: TrackCheckTopic;
  lesson: TrackCheckLesson;
  topicIndex: number;
  lessonIndex: number;
  blockId: string;
  questionIndex: number;
  normalized: string;
  code?: Record<string, unknown>;
  grams: Map<string, number>;
  keys: string[];
}

function questionPlace(
  topic: TrackCheckTopic,
  lesson: TrackCheckLesson,
  blockId: string,
  questionIndex: number,
) {
  return `Quiz question ${questionIndex + 1} in ${lessonLabel(lesson)}, Block ${blockId}, Topic ${topic.slug}`;
}

function duplicateQuestionIssues(seen: readonly SeenQuestion[]) {
  const issues: Draft[] = [];
  const byKey = new Map<string, number[]>();
  for (const [index, question] of seen.entries()) {
    const candidates = new Set<number>();
    for (const key of question.keys) {
      const previous = byKey.get(key);
      if (previous) {
        for (const other of previous) candidates.add(other);
        previous.push(index);
      } else {
        byKey.set(key, [index]);
      }
    }
    let earliest = index;
    for (const other of candidates) {
      if (
        other < earliest &&
        seen[other]!.lesson.id !== question.lesson.id &&
        nearDuplicate(seen[other]!, question)
      )
        earliest = other;
    }
    const earlier = earliest < index ? seen[earliest] : undefined;
    if (!earlier) continue;
    const verb = earlier.normalized === question.normalized ? "repeats" : "nearly repeats";
    issues.push(
      draft(
        {
          code: "quiz_duplicate_question",
          severity: "warning",
          slugs:
            question.topic.slug === earlier.topic.slug
              ? [question.topic.slug]
              : [question.topic.slug, earlier.topic.slug],
          topicId: question.topic.topicId,
          lessonId: question.lesson.id,
          blockId: question.blockId,
          questionIndex: question.questionIndex,
          patchPath: `questions[${question.questionIndex}].prompt`,
          message: `${questionPlace(question.topic, question.lesson, question.blockId, question.questionIndex)} ${verb} ${questionPlace(earlier.topic, earlier.lesson, earlier.blockId, earlier.questionIndex)}.`,
        },
        question.topicIndex,
        question.lessonIndex,
      ),
    );
  }
  return issues;
}

const CODE_LINE_LIMIT = 80;
const markdown = lessonMarkdownParser();

/** Report one line per field; for a fence the line number is relative to the Markdown field. */
function codeLineWarning(patchPath: string, value: string, fenced = false) {
  if (value.length <= CODE_LINE_LIMIT) return;
  let length = CODE_LINE_LIMIT;
  let line = 0;
  function scan(source: string, firstLine: number) {
    for (const [i, text] of source.split(/\r\n?|\n/).entries()) {
      if (text.length <= length) continue;
      // Count Unicode code points, not UTF-16 code units.
      const chars = Array.from(text).length;
      if (chars > length) {
        length = chars;
        line = firstLine + i;
      }
    }
  }
  if (fenced) {
    if (!value.includes("```") && !value.includes("~~~")) return;
    for (const token of markdown.parse(value, {}))
      if (token.type === "fence" && token.map) scan(token.content, token.map[0] + 2);
  } else scan(value, 1);
  if (line)
    return {
      code: "code_line_too_long" as const,
      severity: "warning" as const,
      patchPath,
      message: `Line ${line} in ${patchPath} is ${length} characters; break it into lines of at most ${CODE_LINE_LIMIT}.`,
    };
}

function* exerciseCodeLines(body: StoredExercise) {
  const { statement } = body;
  yield codeLineWarning("introduction", body.introduction, true);
  yield codeLineWarning("statement.goal", statement.goal, true);
  for (const key of ["requirements", "constraints"] as const)
    for (const [i, value] of statement[key].entries())
      yield codeLineWarning(`statement.${key}[${i}]`, value, true);

  for (const [i, task] of ("steps" in body ? body.steps : [body]).entries()) {
    const prefix = "steps" in body ? `steps[${i}].` : "";
    const step = "steps" in body ? { stepId: body.steps[i]!.id } : {};
    if ("instructions" in task && typeof task.instructions === "string") {
      const warning = codeLineWarning(prefix + "instructions", task.instructions, true);
      if (warning) yield { ...warning, ...step };
    }
    for (const [j, file] of task.files.entries()) {
      if (file.role !== "starter" && file.role !== "readonly") continue;
      const warning = codeLineWarning(`${prefix}files[${j}].content`, file.content);
      if (warning) yield { ...warning, ...step };
    }
  }
}

export const MIN_WRITE_CHECKS = 3;
type ExerciseWarning = Required<Pick<TrackCheckIssue, "code" | "patchPath" | "message">> &
  Pick<TrackCheckIssue, "stepId">;
const chainedGoals = /[.!?]\s+\p{Lu}|;\s*\p{L}/u;
const orderSpoiler =
  /^\s*(?:\d+[.)]|step\s*\d+|шаг\s*\d+|first|second|third|then|finally|last|сначала|затем|потом|в конце|наконец)(?![\p{L}\p{N}_])/iu;

function suspiciousTolerance(value: number, tolerance: number) {
  if (!Number.isFinite(tolerance)) return true;
  if (value === 0) return tolerance >= 1;
  return tolerance >= Math.abs(value);
}

export function exerciseV2Issues(block: ExerciseV2Input | StoredExercise) {
  const issues: ExerciseWarning[] = [];
  function warn(code: ExerciseWarning["code"], patchPath: string, message: string) {
    const step =
      "steps" in block
        ? block.steps.find((_, i) => patchPath.startsWith(`steps[${i}].`))
        : undefined;
    issues.push({ code, patchPath, message, ...(step && { stepId: step.id }) });
  }
  const { statement, capstone } = block;
  const tasks = "steps" in block ? block.steps : [block];
  if (!("steps" in block)) {
    if (capstone || (statement.estimatedMinutes !== undefined && statement.estimatedMinutes > 10))
      warn(
        "exercise_too_long",
        "statement.estimatedMinutes",
        "Aim for one goal in 5 to 10 minutes or split the work into Steps.",
      );
    if (!capstone) {
      if (chainedGoals.test(statement.goal))
        warn("exercise_multiple_goals", "statement.goal", "Keep the goal to one action.");
      else if (statement.requirements.length > 6)
        warn(
          "exercise_multiple_goals",
          "statement.requirements",
          "Check whether all requirements serve one goal.",
        );
    }
  }
  if (!statement.examples.length && tasks.some(({ kind }) => kind === "write" || kind === "fix"))
    warn("exercise_without_examples", "statement.examples", "Show an example input and output.");
  const hidden = new Set<string>();
  for (const task of tasks)
    for (const file of task.files)
      if (file.role === "hiddenTest")
        for (const line of distinctiveHiddenTestLines(file.content)) hidden.add(line);
  function inspect(path: string, value: string) {
    for (const line of hidden)
      if (hiddenTestLineCopied(value, line)) {
        warn(
          "exercise_hidden_test_leaks",
          path,
          `Remove the copied Hidden Test line from ${path}.`,
        );
        break;
      }
  }
  if (hidden.size) {
    if (block.title) inspect("title", block.title);
    inspect("introduction", block.introduction);
    inspect("statement.goal", statement.goal);
    for (const key of ["requirements", "constraints"] as const)
      statement[key].forEach((value, i) => inspect("statement." + key + "[" + i + "]", value));
    statement.examples.forEach((example, i) => {
      inspect("statement.examples[" + i + "].input", example.input);
      inspect("statement.examples[" + i + "].output", example.output);
    });
  }
  for (const [i, task] of tasks.entries()) {
    const prefix = "steps" in block ? `steps[${i}].` : "";
    if (executableTask(task) && !task.checks.some((c) => c.visibility === "visible"))
      warn(
        "exercise_no_visible_check",
        prefix + "checks",
        "Show at least one visible Check and its test.",
      );
    if (task.kind === "write") {
      if (task.checks.length < MIN_WRITE_CHECKS)
        warn(
          "exercise_too_few_checks",
          prefix + "checks",
          `Cover at least ${MIN_WRITE_CHECKS} cases across visible and hidden Checks.`,
        );
      if (!task.hints.length)
        warn("exercise_no_hints", prefix + "hints", "Add Hints starting with a nudge.");
      else if (task.hints.length === 1)
        warn(
          "exercise_single_hint_tier",
          prefix + "hints",
          "Add another Hint tier so the learner can ask for more help.",
        );
    }
    if (hidden.size) {
      if ("instructions" in task && typeof task.instructions === "string")
        inspect(prefix + "instructions", task.instructions);
      task.hints.forEach((hint, j) => inspect(`${prefix}hints[${j}].text`, hint.text));
    }
    const starterLines = new Set(
      task.files
        .filter((file) => file.role === "starter")
        .flatMap((file) => file.content.split(/[\r\n]/).map((line) => line.trim())),
    );
    const solutionLines = new Set<string>();
    for (const file of task.files)
      if (file.role === "solution")
        for (const line of distinctiveCodeLines(file.content))
          if (!starterLines.has(line)) solutionLines.add(line);
    if (solutionLines.size)
      task.hints.forEach((hint, j) => {
        for (const line of solutionLines)
          if (hiddenTestLineCopied(hint.text, line)) {
            warn(
              "exercise_hint_leaks_solution",
              `${prefix}hints[${j}]`,
              "Remove the copied solution line from this Hint.",
            );
            break;
          }
      });
    if (task.kind === "answer") {
      if (
        task.mode === "number" &&
        task.value !== undefined &&
        task.tolerance !== undefined &&
        suspiciousTolerance(task.value, task.tolerance)
      )
        warn(
          "exercise_answer_tolerance_suspicious",
          prefix + "tolerance",
          "Keep the tolerance smaller than the accepted value so the range cannot span zero.",
        );
      if (task.mode === "text" && task.acceptedAnswers) {
        const seen = new Map<string, number>();
        task.acceptedAnswers.forEach((answer, j) => {
          const key = normalizeAnswer(answer);
          if (!key) return;
          if (seen.has(key))
            warn(
              "exercise_answer_duplicate_accepted",
              `${prefix}acceptedAnswers[${j}]`,
              "Remove the duplicate accepted answer after case, spacing and trailing punctuation.",
            );
          else seen.set(key, j);
        });
      }
    }
    if (task.kind === "order")
      task.items.forEach((item, k) => {
        if (orderSpoiler.test(item.text))
          warn(
            "exercise_order_spoiler",
            `${prefix}items[${k}].text`,
            "Remove the leading ordinal from this item.",
          );
      });
    if (hidden.size) {
      task.checks.forEach((check, j) => {
        inspect(`${prefix}checks[${j}].onFail`, check.onFail);
        inspect(`${prefix}checks[${j}].title`, check.title);
      });
      task.files.forEach((file, j) => {
        if (file.role !== "hiddenTest") inspect(`${prefix}files[${j}].content`, file.content);
      });
      inspect(`${prefix}explanation`, task.explanation);
      if ("rubric" in task && task.rubric)
        task.rubric.forEach((item, j) => inspect(`${prefix}rubric[${j}]`, item));
    }
  }
  return issues;
}

function prerequisiteVocabulary(
  slug: string,
  incoming: Map<string, TrackGraphEdge[]>,
  topicWords: Map<string, Set<string>>,
) {
  const taught = new Set<string>();
  const visited = new Set([slug]);
  for (const dependent of visited) {
    for (const { from } of incoming.get(dependent) ?? []) {
      if (visited.has(from)) continue;
      visited.add(from);
      for (const word of topicWords.get(from) ?? []) taught.add(word);
    }
  }
  return taught;
}

function startsWithListOrHeading(text: string) {
  return /^(?:[-*+•]|\d+[.)]|#{1,6}) /.test(text.trimStart());
}

function contentIssues(input: TrackCheckInput): Draft[] {
  const issues: Draft[] = [];
  const trackIndexes: number[] = [];
  const trackSlugs: string[] = [];
  let trackMaxOptions = 0;
  const seenQuestions: SeenQuestion[] = [];
  let hasLink = false;
  const codeLessons = new Set<string>();
  for (const { body, migration, unlockedBy } of input.exercises ?? []) {
    if (migration === "legacy") continue;
    const steps = "steps" in body ? body.steps : [body];
    if (steps.some(programTask)) for (const id of unlockedBy) codeLessons.add(id);
  }
  let codeTrack = codeLessons.size > 0;
  const topics = input.topicsContent ?? [];
  if (input.exercises?.length) {
    const members = new Set(topics.flatMap((topic) => topic.lessons.map(({ id }) => id)));
    for (const exercise of input.exercises) {
      const { id: exerciseId, body } = exercise;
      for (const field of ["unlockedBy", "relatedLessons"] as const) {
        const ids = exercise[field];
        if (
          (field === "unlockedBy" && !ids.length) ||
          new Set(ids).size !== ids.length ||
          ids.some((id) => !members.has(id))
        )
          issues.push(
            draft({
              code: "exercise_invalid_lesson",
              severity: "error",
              slugs: [],
              exerciseId,
              patchPath: field,
              message: `Check ${field} on Track Exercise ${exerciseId}. Use distinct Lessons from this Track and at least one in unlockedBy.`,
            }),
          );
      }
      if (exercise.migration === "legacy") {
        const write = "kind" in body && body.kind === "write";
        issues.push(
          draft({
            code: "exercise_auto_migrated",
            severity: "warning",
            slugs: [],
            exerciseId,
            patchPath: write ? "checks" : "statement.goal",
            message: write
              ? "This Exercise was auto-migrated from a legacy Block and has no executable Checks. Add Checks so the server can assess it."
              : "This Exercise was auto-migrated from a legacy Block. It is still assessed against the reference. Checks do not apply to this kind.",
          }),
        );
      }
      for (const warning of exerciseCodeLines(body))
        if (warning) issues.push(draft({ ...warning, slugs: [], exerciseId }));
      for (const warning of exerciseV2Issues(body))
        issues.push(draft({ ...warning, severity: "warning", slugs: [], exerciseId }));
    }
  }
  const exerciseTextsByLesson = new Map<string, string[]>();
  for (const exercise of input.exercises ?? []) {
    const texts = [...exerciseLearnerTexts(exercise.body)];
    for (const lessonId of new Set([...exercise.unlockedBy, ...exercise.relatedLessons])) {
      const current = exerciseTextsByLesson.get(lessonId);
      if (current) current.push(...texts);
      else exerciseTextsByLesson.set(lessonId, [...texts]);
    }
  }
  const lessonVocabulary = new Map<TrackCheckLesson, ReturnType<typeof collectLessonVocabulary>>();
  const topicWords = new Map<string, Set<string>>();
  const topicTeachingWords = new Map<string, Set<string>>();
  for (const topic of topics) {
    const teachingWords = new Set<string>();
    const words = new Set<string>();
    for (const lesson of topic.lessons) {
      const vocabulary = collectLessonVocabulary(blocksOf(lesson) ?? [], lesson.terms ?? []);
      lessonVocabulary.set(lesson, vocabulary);
      for (const blockWords of vocabulary.byBlock)
        for (const word of blockWords) teachingWords.add(word);
      for (const word of vocabulary.taught) words.add(word);
    }
    topicWords.set(topic.slug, words);
    topicTeachingWords.set(topic.slug, teachingWords);
  }
  const members = new Set(input.topics);
  const incoming = Map.groupBy(
    [...input.edges, ...(input.proposedEdges ?? [])].filter(
      ({ from, to }) => members.has(from) && members.has(to),
    ),
    ({ to }) => to,
  );
  for (const [topicIndex, topic] of topics.entries()) {
    if (
      topic.summary?.trim() &&
      (/[\r\n]/.test(topic.summary) || startsWithListOrHeading(topic.summary))
    ) {
      issues.push(
        draft(
          {
            code: "topic_summary_not_plain_text",
            severity: "warning",
            slugs: [topic.slug],
            topicId: topic.topicId,
            message: `The summary for Topic ${topic.slug} should state its problem or core mental model in one short plain-text sentence without Markdown, lists or line breaks.`,
          },
          topicIndex + 1,
        ),
      );
    }
    const warn = (code: TrackCheckIssueCode, message: string) =>
      issues.push(
        draft(
          { code, severity: "warning", slugs: [topic.slug], topicId: topic.topicId, message },
          topicIndex + 1,
        ),
      );
    const objectives = topic.objectives;
    if (objectives) {
      if (!objectives.length && topic.lessons.length)
        warn("topic_objectives_missing", `Topic ${topic.slug} has no objectives.`);
      if (objectives.length && (objectives.length < 3 || objectives.length > 6))
        warn("topic_objectives_count", `Write 3–6 objectives for Topic ${topic.slug}.`);
      if (objectives.some(startsWithListOrHeading))
        warn(
          "topic_objective_not_plain_text",
          `Remove list or heading markers from objectives in Topic ${topic.slug}.`,
        );
    }
    if (topic.lessons.length === 0) {
      issues.push(
        draft(
          {
            code: "topic_without_lessons",
            severity: "error",
            slugs: [topic.slug],
            topicId: topic.topicId,
            message: `Topic ${topic.slug} has no Lessons.`,
          },
          topicIndex + 1,
        ),
      );
      continue;
    }
    const blockTypes = new Set<string>();
    let codeTopic = topic.lessons.some(({ id }) => codeLessons.has(id));
    let workedExample = false;
    const count = topic.lessons.length;
    if (count < TOPIC_LESSON_COUNT.min || count > TOPIC_LESSON_COUNT.max) {
      const noun = count === 1 ? "Lesson" : "Lessons";
      issues.push(
        draft(
          {
            code: "topic_lesson_count",
            severity: "warning",
            slugs: [topic.slug],
            topicId: topic.topicId,
            message: `Topic ${topic.slug} has ${count} ${noun}. The recommended range is ${TOPIC_LESSON_COUNT.min}–${TOPIC_LESSON_COUNT.max}.`,
          },
          topicIndex + 1,
        ),
      );
    }
    const taught = prerequisiteVocabulary(topic.slug, incoming, topicWords);
    const teachingWords = prerequisiteVocabulary(topic.slug, incoming, topicTeachingWords);
    for (const [lessonIndex, lesson] of topic.lessons.entries()) {
      const blocks = blocksOf(lesson);
      const vocabulary = lessonVocabulary.get(lesson)!;
      for (const word of vocabulary.taught) taught.add(word);
      const place = {
        slugs: [topic.slug],
        topicId: topic.topicId,
        lessonId: lesson.id,
      };
      for (const [languageIndex, translation] of (lesson.translations ?? []).entries()) {
        for (const [blockId, block] of Object.entries(translation.blocks ?? {})) {
          if (block.type !== "quiz") continue;
          for (const issue of quizPositionIssues(block.questions))
            issues.push(
              draft(
                { ...place, ...issue, blockId, language: translation.language },
                topicIndex + 1,
                lessonIndex,
                languageIndex + 1,
              ),
            );
        }
        for (const { path: _path, ...issue } of translatedQuizTextIssues(
          translation.blocks ?? {},
        )) {
          issues.push(
            draft(
              {
                ...place,
                ...issue,
                language: translation.language,
                code: "quiz_invalid_text",
                severity: "error",
              },
              topicIndex + 1,
              lessonIndex,
              languageIndex + 1,
            ),
          );
        }
      }
      if (!blocks || blocks.length === 0) {
        issues.push(
          draft(
            {
              ...place,
              code: "lesson_without_blocks",
              severity: "error",
              message: `${lessonLabel(lesson)} in ${topic.slug} has no Blocks.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      }
      if (lesson.terms?.length) {
        const quizTexts: string[] = [];
        for (const record of (blocks ?? []).map(asRecord)) {
          if (record?.type !== "quiz" || !Array.isArray(record.questions)) continue;
          for (const question of record.questions) {
            const row = asRecord(question);
            if (row) quizTexts.push(...quizTermScanTexts(row));
          }
        }
        const exerciseTexts = exerciseTextsByLesson.get(lesson.id) ?? [];
        for (const [index, term] of lesson.terms.entries()) {
          if (!vocabulary.seenTerms.has(term.id)) {
            issues.push(
              draft(
                {
                  ...place,
                  code: "lesson_term_unused",
                  severity: "warning",
                  patchPath: `terms[${index}]`,
                  message: `Term "${term.term}" (${term.id}) does not occur in the teaching prose.`,
                },
                topicIndex + 1,
                lessonIndex,
              ),
            );
            continue;
          }
          if (termOccursIn(term, quizTexts) || termOccursIn(term, exerciseTexts)) continue;
          issues.push(
            draft(
              {
                ...place,
                code: "lesson_term_never_tested",
                severity: "warning",
                patchPath: `terms[${index}]`,
                message: `Term "${term.term}" (${term.id}) is never tested in this Lesson’s Quiz or a linked Track Exercise.`,
              },
              topicIndex + 1,
              lessonIndex,
            ),
          );
        }
      }
      const records = (blocks ?? []).map(asRecord);
      const hasCodeExample = records.some(isCodeExample);
      codeTopic ||=
        hasCodeExample ||
        records.some(
          (b) =>
            b?.type === "quiz" && Array.isArray(b.questions) && b.questions.some(questionHasCode),
        );
      const declarations = new Set<string>();
      const exampleIdentifiers = new Map<string, string | undefined>();
      for (const [blockIndex, record] of records.entries()) {
        if (typeof record?.type === "string") blockTypes.add(record.type);
        if (record?.type === "code" || record?.type === "comparison")
          collectExampleIdentifiers(record, declarations, exampleIdentifiers);
        if (record?.type === "code" || record?.type === "quiz")
          visitBlockFields(record, (path, value, group) => {
            // Quiz prompts are inline-only today; a legacy prompt may still contain a fence.
            if (group !== "code" && !(record.type === "quiz" && path.endsWith(".prompt"))) return;
            const warning = codeLineWarning(path, value, group !== "code");
            if (warning)
              issues.push(
                draft(
                  {
                    ...place,
                    blockId: typeof record.id === "string" ? record.id : undefined,
                    ...warning,
                  },
                  topicIndex + 1,
                  lessonIndex,
                ),
              );
          });
        if (record?.type !== "quiz") continue;
        const previous = records[blockIndex - 1];
        const followsCode = isCodeExample(previous);
        issues.push(
          ...quizIssues(
            { ...vocabulary, taught },
            record,
            {
              inLesson: hasCodeExample,
              followsCode,
              followsProseComparison: previous?.type === "comparison" && !followsCode,
              identifiers: exampleIdentifiers,
            },
            topic,
            lesson,
            topicIndex + 1,
            lessonIndex,
          ),
        );
        const blockId = quizBlockId(record);
        const questions = Array.isArray(record.questions) ? record.questions : [];
        for (const [questionIndex, question] of questions.entries()) {
          const row = asRecord(question);
          const normalized = normalizeQuestion(typeof row?.prompt === "string" ? row.prompt : "");
          if (!normalized) continue;
          seenQuestions.push({
            topic,
            lesson,
            topicIndex: topicIndex + 1,
            lessonIndex,
            blockId,
            questionIndex,
            normalized,
            code: asRecord(row?.code),
            ...fingerprint(normalized),
          });
        }
      }
      const teaching = lessonTeachingIssues(
        records,
        teachingWords,
        vocabulary.byBlock,
        declarations,
      );
      if (!codeTopic) workedExample ||= teaching.workedSteps || records.some(hasAnnotatedExample);
      for (const issue of teaching.issues)
        issues.push(
          draft({ ...place, ...issue, severity: "warning" }, topicIndex + 1, lessonIndex),
        );
      if (blocks && blocks.length > 0 && !hasQuiz(blocks)) {
        issues.push(
          draft(
            {
              ...place,
              code: "lesson_without_quiz",
              severity: "warning",
              message: `${lessonLabel(lesson)} in ${topic.slug} has no Quiz.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      }
      const answers = answerKey(blocks);
      const lessonSkew = skewed(answers.indexes);
      if (lessonSkew) {
        issues.push(
          draft(
            {
              ...place,
              code: "answer_skew_lesson",
              severity: "warning",
              message: `${lessonLabel(lesson)} in ${topic.slug} has ${lessonSkew.count} of ${lessonSkew.total} correct answers at correctIndex ${lessonSkew.index}.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      }
      if (answers.indexes.length) {
        trackIndexes.push(...answers.indexes);
        if (answers.maxOptions > trackMaxOptions) trackMaxOptions = answers.maxOptions;
        if (!trackSlugs.includes(topic.slug)) trackSlugs.push(topic.slug);
      }
      if (!blocks || blocks.length === 0) continue;
      const { minutes } = lessonEffort(blocks);
      if (minutes < LESSON_TARGET_MINUTES.min)
        issues.push(
          draft(
            {
              ...place,
              code: "lesson_too_short",
              severity: "warning",
              message: `Estimated study time is ${minutes} min. Add a worked example or practice to reach ${LESSON_TARGET_MINUTES.min} min.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      const metrics = lessonSizeMetrics(blocks);
      const named = `${lessonLabel(lesson)} in ${topic.slug}`;
      if (metrics.blocks > MAX_LESSON_BLOCKS) {
        issues.push(
          draft(
            {
              ...place,
              code: "lesson_too_many_blocks",
              severity: "warning",
              message: `${named} has ${metrics.blocks} Blocks. The recommended maximum is ${MAX_LESSON_BLOCKS}.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      }
      if (metrics.textChars > MAX_LESSON_TEXT_LENGTH) {
        issues.push(
          draft(
            {
              ...place,
              code: "lesson_text_too_long",
              severity: "warning",
              message: `${named} has ${metrics.textChars} characters of text. The recommended maximum is ${MAX_LESSON_TEXT_LENGTH}.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      }
      if (metrics.codeChars > MAX_LESSON_CODE_LENGTH) {
        issues.push(
          draft(
            {
              ...place,
              code: "lesson_code_too_long",
              severity: "warning",
              message: `${named} has ${metrics.codeChars} characters of code. The recommended maximum is ${MAX_LESSON_CODE_LENGTH}.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      }
      if (metrics.codeBlocks > MAX_LESSON_CODE_BLOCKS) {
        issues.push(
          draft(
            {
              ...place,
              code: "lesson_too_many_code_blocks",
              severity: "warning",
              message: `${named} has ${metrics.codeBlocks} Code Blocks. The recommended maximum is ${MAX_LESSON_CODE_BLOCKS}.`,
            },
            topicIndex + 1,
            lessonIndex,
          ),
        );
      }
    }
    if (!blockTypes.has("quiz"))
      warn(
        "topic_without_quiz",
        `Topic ${topic.slug} has no Quiz. Add a Quiz to allow automatic Mastery 2.`,
      );
    if (input.checkWriteExercise) {
      const members = new Set(topic.lessons.map(({ id }) => id));
      const tasks = input.exercises?.filter(({ unlockedBy }) =>
        unlockedBy.some((id) => members.has(id)),
      );
      if (
        tasks?.length &&
        (codeTopic ||
          !tasks.some(({ body }) =>
            ("steps" in body ? body.steps : [body]).some(
              (step) => step.kind === "answer" || step.kind === "order",
            ),
          )) &&
        !tasks.some(({ body }) =>
          "steps" in body
            ? body.steps.some((step) => step.kind === "write")
            : body.kind === "write",
        )
      )
        warn(
          "topic_without_write_exercise",
          `Use create_track_exercise for writing practice after Topic ${topic.slug}.`,
        );
    }
    codeTrack ||= codeTopic;
    if (!blockTypes.has("diagram") && (codeTopic || !workedExample))
      issues.push(
        draft(
          {
            code: "topic_without_diagram",
            severity: "warning",
            slugs: [topic.slug],
            topicId: topic.topicId,
            message: codeTopic
              ? `Add a Diagram to a Lesson in Topic ${topic.slug} to show a relationship or sequence.`
              : "Show the relationship or sequence in a Diagram, ordered Theory steps, an explained text Comparison or a Video with a note.",
          },
          topicIndex + 1,
        ),
      );
    if (blockTypes.has("link")) hasLink = true;
  }
  const hasLessons = topics.some((topic) => topic.lessons.length);
  if (hasLessons && input.track && !input.track.audience?.trim())
    issues.push(
      draft({
        code: "track_audience_missing",
        severity: "warning",
        slugs: [],
        message: `Track ${input.track.slug} has no audience.`,
      }),
    );
  const docs = input.track?.sources?.docs;
  const cited =
    Array.isArray(docs) && docs.some((url) => typeof url === "string" && parseHttpUrl(url));
  if (!hasLink && hasLessons && (codeTrack || !cited))
    issues.push(
      draft({
        code: "track_without_links",
        severity: "warning",
        slugs: [],
        message: codeTrack
          ? "Add a Link Block to a Lesson and give the learner a task for the resource."
          : "Cite a document in Track Sources or add a Link Block to a Lesson.",
      }),
    );
  issues.push(...duplicateQuestionIssues(seenQuestions));
  const trackSkew = trackSkewed(trackIndexes, trackMaxOptions);
  if (trackSkew) {
    issues.push(
      draft({
        code: "answer_skew_track",
        severity: "warning",
        slugs: trackSlugs,
        message: `The Track has ${trackSkew.count} of ${trackSkew.total} correct answers at correctIndex ${trackSkew.index}.`,
      }),
    );
  }
  const kindCounts = new Map<string, number>();
  let kindTotal = 0;
  for (const exercise of input.exercises ?? []) {
    for (const kind of exerciseKinds(exercise.body)) {
      kindCounts.set(kind, (kindCounts.get(kind) ?? 0) + 1);
      kindTotal += 1;
    }
  }
  if (kindTotal >= KIND_SKEW_MIN_TASKS) {
    let dominant: (typeof scorecardExerciseKinds)[number] = scorecardExerciseKinds[0];
    let dominantCount = 0;
    for (const kind of scorecardExerciseKinds) {
      const count = kindCounts.get(kind) ?? 0;
      if (count > dominantCount) {
        dominant = kind;
        dominantCount = count;
      }
    }
    const distinct = scorecardExerciseKinds.filter((kind) => (kindCounts.get(kind) ?? 0) > 0);
    const skewedKind =
      distinct.length < 2 ||
      dominantCount * KIND_SKEW_SHARE_DENOMINATOR >= kindTotal * KIND_SKEW_SHARE_NUMERATOR;
    if (skewedKind) {
      const unused = scorecardExerciseKinds.filter((kind) => !kindCounts.get(kind));
      const share = Math.round((dominantCount / kindTotal) * 100);
      issues.push(
        draft({
          code: "track_exercise_kind_skew",
          severity: "warning",
          slugs: [],
          message: `Track Exercises use ${dominant} for ${dominantCount} of ${kindTotal} tasks (${share}%). Unused kinds: ${unused.length ? unused.join(", ") : "none"}. Mix write, fix, predict, order, answer and explain.`,
        }),
      );
    }
  }
  if (topics.length && (input.exercises?.length ?? 0) >= EASY_RAMP_MIN_EXERCISES) {
    const lessonTopic = new Map(
      topics.flatMap((topic) => topic.lessons.map((lesson) => [lesson.id, topic.topicId] as const)),
    );
    const early = earlyTopicIds(
      topics.map((topic, index) => ({ id: topic.topicId, position: index })),
    );
    const hasRamp = (input.exercises ?? []).some((exercise) =>
      isEasyEntryExercise(exercise.body, exercise.unlockedBy, lessonTopic, early),
    );
    if (!hasRamp)
      issues.push(
        draft({
          code: "track_missing_easy_ramp",
          severity: "warning",
          slugs: [],
          message: "Add an easy Track Exercise unlocked only by Lessons in the first two Topics.",
        }),
      );
  }
  if (input.description !== undefined) {
    const text = input.description?.trim() ?? "";
    if (!text) {
      issues.push(
        draft({
          code: "short_track_description",
          severity: "warning",
          slugs: [],
          message: "Track description is empty.",
        }),
      );
    } else if (text.length < MIN_TRACK_DESCRIPTION_LENGTH) {
      issues.push(
        draft({
          code: "short_track_description",
          severity: "warning",
          slugs: [],
          message: `Track description is very short (${text.length} characters). Write at least ${MIN_TRACK_DESCRIPTION_LENGTH}.`,
        }),
      );
    }
  }
  return issues;
}

function present(issue: Draft): TrackCheckIssue {
  const {
    blockIndex: _block,
    topicIndex: _topic,
    lessonIndex: _lesson,
    languageIndex: _language,
    ...rest
  } = issue;
  if (!rest.topicId) delete rest.topicId;
  if (!rest.lessonId) delete rest.lessonId;
  if (!rest.language) delete rest.language;
  return rest;
}

interface TrackCheckInput {
  /** Topic Slugs in Track order. */
  topics: readonly string[];
  /** TopicEdges already inside the Track, prerequisite to dependent. */
  edges: readonly TrackGraphEdge[];
  /** TopicEdges to treat as added. They are not written. */
  proposedEdges?: readonly TrackGraphEdge[];
  /** Pass null or "" when the Track has no description. Omit to skip this warning. */
  description?: string | null;
  track?: { slug: string; audience: string | null; sources?: TrackSources };
  /** Member Topics and their Lessons. Omit to check the Track Graph only. */
  topicsContent?: readonly TrackCheckTopic[];
  exercises?: readonly {
    id: string;
    body: StoredExercise;
    migration?: "legacy" | null;
    unlockedBy: string[];
    relatedLessons: string[];
  }[];
  checkWriteExercise?: boolean;
  /** Omit to skip Translation warnings. */
  translations?: TrackCheckTranslations;
}

export function checkTrack(input: TrackCheckInput): TrackCheckReport {
  const graph = checkTrackGraph(input);
  const issues = [
    ...graph.issues.map((issue) => draft(issue)),
    ...contentIssues(input),
    ...translationIssues(input),
  ];
  const severityRank = { error: 0, warning: 1 };
  issues.sort((left, right) => {
    const bySeverity = severityRank[left.severity] - severityRank[right.severity];
    if (bySeverity) return bySeverity;
    const byCode = CODE_ORDER.indexOf(left.code) - CODE_ORDER.indexOf(right.code);
    if (byCode) return byCode;
    const byTopic = left.topicIndex - right.topicIndex;
    if (byTopic) return byTopic;
    const byLesson = left.lessonIndex - right.lessonIndex;
    if (byLesson) return byLesson;
    const byBlock = (left.blockIndex ?? 0) - (right.blockIndex ?? 0);
    if (byBlock) return byBlock;
    const byQuestion = (left.questionIndex ?? 0) - (right.questionIndex ?? 0);
    if (byQuestion) return byQuestion;
    const byLanguage = left.languageIndex - right.languageIndex;
    if (byLanguage) return byLanguage;
    const bySlugs = left.slugs.join("\0").localeCompare(right.slugs.join("\0"));
    if (bySlugs) return bySlugs;
    return left.message.localeCompare(right.message);
  });
  const reported = issues.map(present);
  return { ok: reported.every((issue) => issue.severity !== "error"), issues: reported };
}

export function trackPublishBlockedMessage(issues: readonly TrackCheckIssue[]) {
  const lines = issues
    .filter((issue) => issue.severity === "error")
    .map((issue) => `- ${issue.message}`);
  return `This Track cannot be published until these errors are fixed:\n${lines.join("\n")}`;
}

export class PublicSlugConflict extends RangeError {
  readonly slug: string;
  readonly login: string;

  constructor(slug: string, login: string) {
    super(`Track slug "${slug}" is already used by @${login}`);
    this.slug = slug;
    this.login = login;
  }
}

export class TrackPublishError extends RangeError {
  readonly issues: TrackCheckIssue[];

  constructor(issues: TrackCheckIssue[]) {
    super(trackPublishBlockedMessage(issues));
    this.issues = issues;
  }
}
