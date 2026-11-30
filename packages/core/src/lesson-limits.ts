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

/** Soft maximum characters of learner-facing text in one Lesson. */
export const MAX_LESSON_TEXT_LENGTH = 6_000;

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

export interface LessonSizeMetrics {
  blocks: number;
  textLength: number;
  codeBlocks: number;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
}

function addText(total: { n: number }, value: unknown) {
  if (typeof value === "string") total.n += value.length;
}

/** Characters a learner reads or an author wrote as Lesson content. Ids, URLs and labels are omitted. */
export function lessonTextLength(blocks: unknown): number {
  if (!Array.isArray(blocks)) return 0;
  const total = { n: 0 };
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
        addText(total, record.code);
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
  return total.n;
}

export function lessonSizeMetrics(blocks: unknown): LessonSizeMetrics {
  const list = Array.isArray(blocks) ? blocks : [];
  return {
    blocks: list.length,
    textLength: lessonTextLength(list),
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
  if (metrics.textLength > MAX_LESSON_TEXT_LENGTH) {
    warnings.push(
      `This Lesson has ${metrics.textLength} characters of text. The recommended maximum is ${MAX_LESSON_TEXT_LENGTH}.`,
    );
  }
  if (metrics.codeBlocks > MAX_LESSON_CODE_BLOCKS) {
    warnings.push(
      `This Lesson has ${metrics.codeBlocks} Code Blocks. The recommended maximum is ${MAX_LESSON_CODE_BLOCKS}.`,
    );
  }
  return warnings;
}
