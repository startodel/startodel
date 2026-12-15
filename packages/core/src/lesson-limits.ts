/** One Lesson teaches one concept and takes about this long to study. */
export const LESSON_TARGET_MINUTES = { min: 5, max: 10 } as const;

/** Maximum distinctive new spellings introduced in a single teaching Block. */
export const MAX_NEW_TERMS_PER_BLOCK = 2;

/** Quiz questions in one Lesson. */
export const LESSON_QUIZ_QUESTION_COUNT = { min: 2, max: 4 } as const;

/** Lessons that belong to one Topic. */
export const TOPIC_LESSON_COUNT = { min: 2, max: 6 } as const;

/** Hard source limits shared by Code Block writes and learner runs (Runner contract). */
export const CODE_GROUP_FILES = { min: 2, max: 8 } as const;
export const MAX_CODE_FILE_LENGTH = 12_000;
export const MAX_CODE_GROUP_LENGTH = 50_000;

/** Maximum characters in the authored question or the learner’s local Prediction. */
export const MAX_PREDICTION_LENGTH = 500;

/** Soft maximum Blocks in one Lesson. The schema still accepts 200. */
export const MAX_LESSON_BLOCKS = 12;

/** Soft maximum characters of learner-facing prose in one Lesson. */
export const MAX_LESSON_TEXT_LENGTH = 6_000;

/** Soft maximum characters of code in one Lesson, including comments. */
export const MAX_LESSON_CODE_LENGTH = 6_000;

/** Soft maximum Code Blocks in one Lesson. Comparison Blocks are not counted. */
export const MAX_LESSON_CODE_BLOCKS = 3;

/**
 * Ops in one edit_lesson_blocks call. Enough to rewrite a Lesson of the
 * recommended size and reorder its Blocks, and small enough to validate
 * before a single write.
 */
export const MAX_LESSON_BLOCK_OPS = 50;

/**
 * A Track description shorter than this, after trimming, is a warning.
 * One or two sentences on the learning outcome exceed it.
 */
export const MIN_TRACK_DESCRIPTION_LENGTH = 40;

/**
 * Correct answers are skewed when at least this many in-range answers exist
 * and one correctIndex holds at least three quarters of them. 4 of 5 qualifies.
 */
export const ANSWER_SKEW_MIN_QUESTIONS = 4;
export const ANSWER_SKEW_MIN_SHARE_NUMERATOR = 3;
export const ANSWER_SKEW_MIN_SHARE_DENOMINATOR = 4;

export interface LessonCharCounts {
  /** Learner-facing prose. */
  textChars: number;
  /** Code in Code Blocks, Quizzes, Exercises and Comparisons, including comments. */
  codeChars: number;
}

export interface LessonCharChange {
  textCharsBefore: number;
  textCharsAfter: number;
  textCharsDelta: number;
  codeCharsBefore: number;
  codeCharsAfter: number;
  codeCharsDelta: number;
}

export interface LessonSizeMetrics extends LessonCharCounts {
  blocks: number;
  codeBlocks: number;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
}

/** Visit counted fields in reading order, with paths accepted by Block patches.
 * Stored content can predate validation, so ignore missing or non-string fields.
 */
export function visitBlockFields(
  block: unknown,
  visit: (path: string, value: string, group: "text" | "code") => void,
) {
  const row = asRecord(block);
  if (!row) return;
  function field(path: string, value: unknown, group: "text" | "code" = "text") {
    if (typeof value === "string") visit(path, value, group);
  }
  function source(file: Record<string, unknown> | undefined, prefix = "") {
    field(prefix + "code", file?.code, "code");
    if (Array.isArray(file?.notes))
      for (const [j, note] of file.notes.entries())
        field(`${prefix}notes[${j}].text`, asRecord(note)?.text);
  }
  field("title", row.title);
  switch (row.type) {
    case "theory":
    case "callout":
      field("markdown", row.markdown);
      break;
    case "code":
      field("prediction", row.prediction);
      field("explanation", row.explanation);
      source(row);
      if (Array.isArray(row.files))
        for (const [i, file] of row.files.entries()) source(asRecord(file), `files[${i}].`);
      break;
    case "comparison": {
      const group = row.language === "text" ? "text" : "code";
      field("before", row.before, group);
      field("after", row.after, group);
      field("explanation", row.explanation);
      break;
    }
    case "diagram":
      field("caption", row.caption);
      field("source", row.source);
      break;
    case "link":
    case "video":
      field("note", row.note);
      break;
    case "quiz":
      if (!Array.isArray(row.questions)) break;
      for (const [i, item] of row.questions.entries()) {
        const question = asRecord(item);
        if (!question) continue;
        field(`questions[${i}].prompt`, question.prompt);
        field(`questions[${i}].code.source`, asRecord(question.code)?.source, "code");
        if (Array.isArray(question.variants))
          for (const [j, value] of question.variants.entries()) {
            const variant = asRecord(value);
            field(`questions[${i}].variants[${j}].prompt`, variant?.prompt);
            field(
              `questions[${i}].variants[${j}].code.source`,
              asRecord(variant?.code)?.source,
              "code",
            );
          }
        if (Array.isArray(question.options))
          for (const [j, option] of question.options.entries()) {
            field(`questions[${i}].options[${j}].text`, option?.text);
            field(`questions[${i}].options[${j}].feedback`, option?.feedback);
          }
        field(`questions[${i}].explanation`, question.explanation);
      }
      break;
    case "exercise":
      if ("statement" in row) {
        const statement = asRecord(row.statement);
        field("introduction", row.introduction);
        field("statement.goal", statement?.goal);
        for (const key of ["requirements", "constraints"]) {
          const items = statement?.[key];
          if (Array.isArray(items))
            items.forEach((value, i) => field(`statement.${key}[${i}]`, value));
        }
        if (Array.isArray(statement?.examples))
          for (const [i, example] of statement.examples.entries()) {
            field(`statement.examples[${i}].input`, asRecord(example)?.input);
            field(`statement.examples[${i}].output`, asRecord(example)?.output);
          }
        // Search patch paths use the original indices, even after a hidden file.
        for (const [i, entry] of (Array.isArray(row.steps) ? row.steps : [row]).entries()) {
          const prefix = row.steps ? `steps[${i}].` : "";
          const task = asRecord(entry);
          field(prefix + "instructions", task?.instructions);
          if (Array.isArray(task?.files))
            for (const [j, item] of task.files.entries()) {
              const file = asRecord(item);
              if (file?.role === "starter" || file?.role === "test" || file?.role === "readonly")
                field(`${prefix}files[${j}].content`, file.content, "code");
            }
          if (Array.isArray(task?.checks))
            for (const [j, item] of task.checks.entries()) {
              const check = asRecord(item);
              if (check?.visibility === "visible")
                field(`${prefix}checks[${j}].title`, check.title);
            }
        }
        break;
      }
      field("prompt", row.prompt);
      field("starterCode", row.starterCode, "code");
      if (Array.isArray(row.hints))
        for (const [i, hint] of row.hints.entries()) field(`hints[${i}]`, hint);
      field("solution", row.solution, "code");
      break;
  }
}

export function lessonCharCounts(blocks: unknown): LessonCharCounts {
  const total: LessonCharCounts = { textChars: 0, codeChars: 0 };
  if (Array.isArray(blocks)) {
    for (const block of blocks)
      visitBlockFields(block, (_path, value, group) => {
        total[group === "text" ? "textChars" : "codeChars"] += value.length;
      });
  }
  return total;
}

/** Learner-facing text in one Lesson. Same number as `lessonCharCounts().textChars`. */
export function lessonTextLength(blocks: unknown): number {
  return lessonCharCounts(blocks).textChars;
}

const noChars: LessonCharCounts = { textChars: 0, codeChars: 0 };

/** Before and after counts for one Block, or for a Lesson. A missing Block counts as zero. */
export function lessonCharChange(
  before: LessonCharCounts | undefined,
  after: LessonCharCounts | undefined,
): LessonCharChange {
  const from = before ?? noChars;
  const to = after ?? noChars;
  return {
    textCharsBefore: from.textChars,
    textCharsAfter: to.textChars,
    textCharsDelta: to.textChars - from.textChars,
    codeCharsBefore: from.codeChars,
    codeCharsAfter: to.codeChars,
    codeCharsDelta: to.codeChars - from.codeChars,
  };
}

export function blockCharChange(before: unknown, after: unknown): LessonCharChange {
  return lessonCharChange(
    before === undefined ? undefined : lessonCharCounts([before]),
    after === undefined ? undefined : lessonCharCounts([after]),
  );
}

export function lessonSizeMetrics(blocks: unknown): LessonSizeMetrics {
  const list = Array.isArray(blocks) ? blocks : [];
  return {
    blocks: list.length,
    ...lessonCharCounts(list),
    codeBlocks: list.filter((block) => asRecord(block)?.type === "code").length,
  };
}

/** With a baseline, report only exceeded metrics that grew during the edit. */
export function lessonSizeWarnings(blocks: unknown, before?: LessonSizeMetrics): string[] {
  const metrics = lessonSizeMetrics(blocks);
  function exceeds(metric: keyof LessonSizeMetrics, limit: number) {
    return metrics[metric] > Math.max(limit, before?.[metric] ?? 0);
  }
  const warnings: string[] = [];
  if (exceeds("blocks", MAX_LESSON_BLOCKS)) {
    warnings.push(
      `This Lesson has ${metrics.blocks} Blocks. The recommended maximum is ${MAX_LESSON_BLOCKS}. Teach one concept in about ${LESSON_TARGET_MINUTES.min}–${LESSON_TARGET_MINUTES.max} minutes and split the rest into more Lessons.`,
    );
  }
  if (exceeds("textChars", MAX_LESSON_TEXT_LENGTH)) {
    warnings.push(
      `This Lesson has ${metrics.textChars} characters of text. The recommended maximum is ${MAX_LESSON_TEXT_LENGTH}.`,
    );
  }
  if (exceeds("codeChars", MAX_LESSON_CODE_LENGTH)) {
    warnings.push(
      `This Lesson has ${metrics.codeChars} characters of code. The recommended maximum is ${MAX_LESSON_CODE_LENGTH}.`,
    );
  }
  if (exceeds("codeBlocks", MAX_LESSON_CODE_BLOCKS)) {
    warnings.push(
      `This Lesson has ${metrics.codeBlocks} Code Blocks. The recommended maximum is ${MAX_LESSON_CODE_BLOCKS}.`,
    );
  }
  return warnings;
}
