/** One Lesson teaches one concept and takes about this long to study. */
export const LESSON_TARGET_MINUTES = { min: 5, max: 10 } as const;

/** Quiz questions in one Lesson. */
export const LESSON_QUIZ_QUESTION_COUNT = { min: 2, max: 4 } as const;

/** Lessons that belong to one Topic. */
export const TOPIC_LESSON_COUNT = { min: 2, max: 4 } as const;

/**
 * Soft maximum Blocks in one Lesson. The schema still accepts 200.
 * The worked browser-tasks Lesson uses 8.
 */
export const MAX_LESSON_BLOCKS = 12;

/**
 * Soft maximum characters of learner-facing text in one Lesson.
 * Code Block source is not included. See `MAX_LESSON_CODE_LENGTH`.
 */
export const MAX_LESSON_TEXT_LENGTH = 6_000;

/**
 * Soft maximum characters of Code Block source in one Lesson, including comments.
 * A Code Block title and explanation stay in the text limit. Exercise `starterCode`,
 * Comparison text and diagram source stay in the text limit too.
 */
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
  /** Learner-facing prose. Code Block source is not included. */
  textChars: number;
  /** Code Block `code`, including comments. */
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

function addText(total: LessonCharCounts, value: unknown) {
  if (typeof value === "string") total.textChars += value.length;
}

function addCode(total: LessonCharCounts, value: unknown) {
  if (typeof value === "string") total.codeChars += value.length;
}

/**
 * Learner-facing text and Code Block source, counted separately.
 * Ids, URLs and the code `language` label are omitted. A Code Block's `code`
 * field, including comments, is `codeChars`. Its title and explanation are text.
 * Exercise `starterCode`, Comparison `before` and `after`, diagram `source`
 * and Markdown fences inside prose are text.
 */
export function lessonCharCounts(blocks: unknown): LessonCharCounts {
  const total: LessonCharCounts = { textChars: 0, codeChars: 0 };
  if (!Array.isArray(blocks)) return total;
  for (const block of blocks) {
    const record = asRecord(block);
    if (!record) continue;
    addText(total, record.title);
    switch (record.type) {
      case "theory":
      case "callout":
        addText(total, record.markdown);
        break;
      case "code":
        addCode(total, record.code);
        addText(total, record.explanation);
        break;
      case "comparison":
        addText(total, record.before);
        addText(total, record.after);
        addText(total, record.explanation);
        break;
      case "diagram":
        addText(total, record.caption);
        addText(total, record.source);
        break;
      case "link":
      case "video":
        addText(total, record.note);
        break;
      case "quiz":
        if (!Array.isArray(record.questions)) break;
        for (const question of record.questions) {
          const row = asRecord(question);
          if (!row) continue;
          addText(total, row.prompt);
          addText(total, row.explanation);
          if (Array.isArray(row.options)) for (const option of row.options) addText(total, option);
        }
        break;
      case "exercise":
        addText(total, record.prompt);
        addText(total, record.solution);
        addText(total, record.starterCode);
        if (Array.isArray(record.hints)) for (const hint of record.hints) addText(total, hint);
        break;
      default:
        break;
    }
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

/** Non-blocking size warnings for a Lesson that was just saved. */
export function lessonSizeWarnings(blocks: unknown): string[] {
  const metrics = lessonSizeMetrics(blocks);
  const warnings: string[] = [];
  if (metrics.blocks > MAX_LESSON_BLOCKS) {
    warnings.push(
      `This Lesson has ${metrics.blocks} Blocks. The recommended maximum is ${MAX_LESSON_BLOCKS}. Teach one concept in about ${LESSON_TARGET_MINUTES.min}–${LESSON_TARGET_MINUTES.max} minutes and split the rest into more Lessons.`,
    );
  }
  if (metrics.textChars > MAX_LESSON_TEXT_LENGTH) {
    warnings.push(
      `This Lesson has ${metrics.textChars} characters of text. The recommended maximum is ${MAX_LESSON_TEXT_LENGTH}.`,
    );
  }
  if (metrics.codeChars > MAX_LESSON_CODE_LENGTH) {
    warnings.push(
      `This Lesson has ${metrics.codeChars} characters of code. The recommended maximum is ${MAX_LESSON_CODE_LENGTH}.`,
    );
  }
  if (metrics.codeBlocks > MAX_LESSON_CODE_BLOCKS) {
    warnings.push(
      `This Lesson has ${metrics.codeBlocks} Code Blocks. The recommended maximum is ${MAX_LESSON_CODE_BLOCKS}.`,
    );
  }
  return warnings;
}
