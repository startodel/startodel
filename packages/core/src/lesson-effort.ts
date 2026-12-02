import type { PublicBlock } from "./public.ts";

/** What a Lesson asks of a learner: the estimated study time and the practice in it. */
export interface LessonEffort {
  /** Estimated minutes of study, at least one. */
  minutes: number;
  /** Quiz questions in the Lesson. */
  questions: number;
  /** Exercises in the Lesson. */
  exercises: number;
}

const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

/**
 * Read 200 words/minute, plus one minute per code example or Quiz question and three per Exercise.
 * Include only learner-visible prose. Round the total up, with a minimum of one minute.
 * Stored content can predate validation, so a missing list counts as empty.
 */
export function lessonEffort(blocks: readonly PublicBlock[]): LessonEffort {
  let words = 0;
  let practice = 0;
  let questions = 0;
  let exercises = 0;
  function count(text?: string) {
    if (typeof text !== "string") return;
    words += text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  }
  for (const block of blocks) {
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
        count(block.explanation);
        practice += 1;
        break;
      case "quiz":
        for (const question of list(block.questions)) {
          count(question.prompt);
          list(question.options).forEach(count);
          questions += 1;
        }
        break;
      case "exercise":
        count(block.prompt);
        list(block.hints).forEach(count);
        exercises += 1;
        break;
    }
  }
  practice += questions + exercises * 3;
  return { minutes: Math.max(1, Math.ceil(words / 200 + practice)), questions, exercises };
}
