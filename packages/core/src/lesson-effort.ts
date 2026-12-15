import { visitBlockFields } from "./lesson-limits.ts";

/** What a Lesson asks of a learner: the estimated study time and the practice in it. */
export interface LessonEffort {
  /** Estimated minutes of study, at least one. */
  minutes: number;
  /** Quiz questions in the Lesson. */
  questions: number;
  /** Exercises in the Lesson. */
  exercises: number;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** Count whitespace-separated words containing at least one letter or number. */
export function lessonWordCount(text: string) {
  return text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/**
 * Read 200 words/minute, plus one minute per code example or Quiz question.
 * A legacy Exercise adds three minutes. Exercise v2 adds statement.estimatedMinutes.
 * Count only learner-visible prose. Round the total up, with a minimum of one minute.
 * Stored content can predate validation, so a missing list counts as empty.
 */
export function lessonEffort(blocks: readonly unknown[]): LessonEffort {
  let words = 0;
  let practice = 0;
  let questions = 0;
  let exercises = 0;
  let exerciseMinutes = 0;
  function count(text: unknown) {
    if (typeof text === "string") words += lessonWordCount(text);
  }
  for (const entry of blocks) {
    const block = record(entry);
    switch (block.type) {
      case "theory":
      case "callout":
        count(block.markdown);
        break;
      case "link":
      case "video":
        count(block.note);
        break;
      case "diagram":
        count(block.caption);
        break;
      case "comparison":
      case "code":
        visitBlockFields(block, (path, text) => {
          if (path === "prediction" || path === "explanation" || path.includes("notes["))
            count(text);
        });
        practice += 1;
        break;
      case "quiz":
        for (const item of Array.isArray(block.questions) ? block.questions : []) {
          const question = record(item);
          count(question.prompt);
          if (Array.isArray(question.options))
            for (const option of question.options)
              count(typeof option === "string" ? option : record(option).text);
          questions += 1;
        }
        break;
      case "exercise": {
        exercises += 1;
        const statement = record(block.statement);
        if ("statement" in block) {
          count(block.introduction);
          count(statement.goal);
          for (const key of ["requirements", "constraints"]) {
            const items = statement[key];
            if (Array.isArray(items)) for (const item of items) count(item);
          }
          const tasks = Array.isArray(block.steps) ? block.steps : [block];
          for (const task of tasks) count(record(task).instructions);
          const estimate = statement.estimatedMinutes;
          exerciseMinutes += typeof estimate === "number" && estimate > 0 ? estimate : 3;
        } else {
          count(block.prompt);
          if (Array.isArray(block.hints)) for (const hint of block.hints) count(hint);
          exerciseMinutes += 3;
        }
        break;
      }
    }
  }
  practice += questions + exerciseMinutes;
  return { minutes: Math.max(1, Math.ceil(words / 200 + practice)), questions, exercises };
}
