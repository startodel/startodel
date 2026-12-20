import type { LessonTerms, StoredExercise } from "./content.ts";
import { lessonMarkdownText, lessonTermOccursIn } from "./lesson-terms.ts";

export type LessonTermCoverage = {
  termId: string;
  lessonId: string;
  tested: boolean;
  matchedBy?: "quiz" | "exercise";
  matchedAlias?: string;
  sourceLessonId?: string;
  exerciseId?: string;
};

export type TermCoverageLesson = {
  id: string;
  position?: number;
  blocks: unknown;
  terms?: LessonTerms;
};

export type TermCoverageExercise = {
  id: string;
  unlockedBy: readonly string[];
  relatedLessons: readonly string[];
  body: StoredExercise;
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
}

/** Quiz fields scanned for a Term: prompt, options, feedback, explanation, variants and code. */
export function* quizTermScanTexts(question: Record<string, unknown>) {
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

/** Learner-visible Track Exercise prose. File contents and solutions stay out. */
export function* exerciseLearnerTexts(body: StoredExercise) {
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

function quizScanTexts(blocks: unknown) {
  const texts: string[] = [];
  if (!Array.isArray(blocks)) return texts;
  for (const block of blocks) {
    const record = asRecord(block);
    if (record?.type !== "quiz" || !Array.isArray(record.questions)) continue;
    for (const question of record.questions) {
      const row = asRecord(question);
      if (row) texts.push(...quizTermScanTexts(row));
    }
  }
  return texts;
}

function matchTerm(term: LessonTerms[number], texts: readonly string[]) {
  const named = { ...term, aliases: [] as string[] };
  if (texts.some((text) => lessonTermOccursIn(text, named))) return {};
  for (const alias of term.aliases ?? []) {
    const aliased = { ...term, term: alias, aliases: [] as string[] };
    if (texts.some((text) => lessonTermOccursIn(text, aliased))) return { matchedAlias: alias };
  }
}

function orderedLessons(lessons: readonly TermCoverageLesson[]) {
  if (lessons.every((lesson) => typeof lesson.position === "number"))
    return [...lessons].sort(
      (left, right) =>
        left.position! - right.position! || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
    );
  return lessons;
}

/**
 * Decide whether each Lesson Term is tested.
 *
 * A Term is tested when its name or any alias matches with `lessonTermOccursIn`
 * word-boundary rules in:
 * 1. Quiz scan text of that Lesson or a later Lesson in the same Topic, or
 * 2. learner-visible text of a Track Exercise listing that Lesson in
 *    `unlockedBy` or `relatedLessons`.
 *
 * `checkTrack` layers `lesson_term_unused` on top: a Term missing from teaching
 * prose reports `lesson_term_unused` and skips `lesson_term_never_tested`. The
 * scorecard still counts every Term in `glossaryTermsTestedPct`, including
 * unused Terms.
 */
export function lessonTermCoverage(
  topics: readonly { lessons: readonly TermCoverageLesson[] }[],
  exercises: readonly TermCoverageExercise[] = [],
): LessonTermCoverage[] {
  const exerciseTexts = exercises.map((exercise) => ({
    id: exercise.id,
    lessonIds: new Set([...exercise.unlockedBy, ...exercise.relatedLessons]),
    texts: [...exerciseLearnerTexts(exercise.body)],
  }));
  const rows: LessonTermCoverage[] = [];
  for (const topic of topics) {
    const lessons = orderedLessons(topic.lessons);
    const quizByLesson = lessons.map((lesson) => ({
      id: lesson.id,
      texts: quizScanTexts(lesson.blocks),
    }));
    for (const [index, lesson] of lessons.entries()) {
      for (const term of lesson.terms ?? []) {
        const row: LessonTermCoverage = { termId: term.id, lessonId: lesson.id, tested: false };
        let matched = false;
        for (const source of quizByLesson.slice(index)) {
          const match = matchTerm(term, source.texts);
          if (!match) continue;
          rows.push({
            ...row,
            tested: true,
            matchedBy: "quiz",
            sourceLessonId: source.id,
            ...match,
          });
          matched = true;
          break;
        }
        if (matched) continue;
        for (const exercise of exerciseTexts) {
          if (!exercise.lessonIds.has(lesson.id)) continue;
          const match = matchTerm(term, exercise.texts);
          if (!match) continue;
          rows.push({
            ...row,
            tested: true,
            matchedBy: "exercise",
            exerciseId: exercise.id,
            ...match,
          });
          matched = true;
          break;
        }
        if (!matched) rows.push(row);
      }
    }
  }
  return rows;
}
