import {
  blockHash,
  canonicalHash,
  TrackExerciseInput,
  type ExerciseTranslation,
  type StoredExercise,
  type TranslationLanguage,
} from "@startodel/core";
import { sql } from "drizzle-orm";
import { trackExercises } from "./schema.ts";

type Body = TrackExerciseInput["body"];
type Translation = { language: TranslationLanguage; exercise: ExerciseTranslation };
type Row = Translation & { sourceHash: string };

// Read in the same statement as the source, also for the five recent Attempts.
// Do not join into Lesson links: that would duplicate them for each language.
export const exerciseTranslations = sql<Row[]>`coalesce((
  select jsonb_agg(jsonb_build_object('language',t.language,'exercise',t.exercise,'sourceHash',t.source_hash) order by t.language)
  from track_exercise_translations t
  where t.user_id=${trackExercises.userId} and t.exercise_id=${trackExercises.id}
), '[]'::jsonb)`;

export function exerciseVersionData(body: StoredExercise, rows: Row[]) {
  const sourceHash = blockHash(body);
  const translations = rows.filter((row) => row.sourceHash === sourceHash);
  // A Step cannot keep credit against a replaced translated answer. Use one
  // version across reading languages so a learner can switch between Steps.
  const keys = translations.flatMap(({ language, exercise }) => {
    const tasks = exercise.steps ?? [{ id: null, acceptedAnswers: exercise.acceptedAnswers }];
    return tasks.flatMap(({ id, acceptedAnswers }) =>
      acceptedAnswers ? [{ language, id, acceptedAnswers }] : [],
    );
  });
  const hash = keys.length ? canonicalHash({ sourceHash, keys }) : sourceHash;
  return { translations, hash };
}

type WithKeys = { acceptedAnswers?: string[]; value?: number; tolerance?: number };
function removeKeys(task: WithKeys) {
  delete task.acceptedAnswers;
  delete task.value;
  delete task.tolerance;
}

export function ownerBody<T extends StoredExercise | ExerciseTranslation>(body: T) {
  const copy = structuredClone(body);
  for (const step of "steps" in copy && copy.steps ? copy.steps : [copy]) {
    if ("acceptedAnswers" in step || "value" in step || "tolerance" in step) removeKeys(step);
  }
  return copy;
}

// A redacted key means "keep", never "guess from position". The enclosing
// transaction has already checked the Owner, parent lock and expectedRevision.
export function completeKeys(body: Body, current: StoredExercise) {
  const next = structuredClone(body);
  for (const task of "steps" in next ? next.steps : [next]) {
    if (
      task.kind !== "answer" ||
      task.acceptedAnswers !== undefined ||
      task.value !== undefined ||
      task.tolerance !== undefined
    )
      continue;
    const previous =
      "steps" in current
        ? current.steps.find((step) => step.id === task.id)
        : "steps" in next
          ? undefined
          : current;
    if (previous?.kind !== "answer" || previous.mode !== task.mode)
      throw new RangeError("Supply the complete key for a new or changed answer Step.");
    if (task.mode === "text") task.acceptedAnswers = previous.acceptedAnswers;
    else {
      task.value = previous.value;
      task.tolerance = previous.tolerance;
    }
  }
  return next;
}

type Overlay = Omit<ExerciseTranslation, "title" | "introduction" | "statement" | "steps">;
function overlayTask(
  task: Extract<Body, { kind: string }> | Extract<Body, { steps: unknown }>["steps"][number],
  fields: Overlay,
  previous?: Overlay,
) {
  if (task.kind === "answer" && task.mode === "text") {
    fields.acceptedAnswers ??= previous?.acceptedAnswers;
    if (!fields.acceptedAnswers?.length)
      throw new RangeError("Translate acceptedAnswers for every text answer Step.");
  } else if (fields.acceptedAnswers !== undefined)
    throw new RangeError("Only text answers have translated keys.");
  if (fields.instructions !== undefined) task.instructions = fields.instructions;
  if (fields.explanation !== undefined) task.explanation = fields.explanation;
  if (fields.hints) {
    if (
      fields.hints.length !== task.hints.length ||
      fields.hints.some((h, i) => h.tier !== task.hints[i]?.tier)
    )
      throw new RangeError("Keep the original Hint tiers.");
    task.hints = fields.hints;
  }
  if (fields.checks) {
    const checks = fields.checks;
    if (checks.length !== task.checks.length || checks.some((c, i) => c.id !== task.checks[i]?.id))
      throw new RangeError("Keep the original Checks.");
    task.checks = task.checks.map((check, i) => ({ ...check, ...checks[i] }));
  }
  if (fields.rubric) {
    if (task.kind !== "explain" || fields.rubric.length !== task.rubric?.length)
      throw new RangeError("Keep the original rubric.");
    task.rubric = fields.rubric;
  }
  if (task.kind === "answer" && task.mode === "text")
    task.acceptedAnswers = [...task.acceptedAnswers!, ...fields.acceptedAnswers!];
}

// Structure and numbers are always the source's. Validate the same projection
// at write and read; callers never serialize the private merged task.
export function localizedExercise(
  body: Body,
  fields: ExerciseTranslation,
  previous?: ExerciseTranslation,
) {
  const next = structuredClone(body);
  const { title, introduction, statement, steps, ...single } = fields;
  if (title !== undefined) next.title = title;
  if (introduction !== undefined) next.introduction = introduction;
  for (const key of ["requirements", "constraints", "examples"] as const) {
    if (statement?.[key] && statement[key].length !== next.statement[key].length)
      throw new RangeError("Keep the original Statement structure.");
  }
  next.statement = { ...next.statement, ...statement };
  if ("steps" in next) {
    if (Object.keys(single).length || steps?.length !== next.steps.length)
      throw new RangeError("Translate each Step by its original id.");
    for (const [i, task] of next.steps.entries()) {
      const match = steps[i];
      if (match?.id !== task.id) throw new RangeError("Translate each Step in the original order.");
      overlayTask(
        task,
        match,
        previous?.steps?.find((s) => s.id === task.id),
      );
    }
  } else {
    if (steps) throw new RangeError("A single task has no Step ids.");
    overlayTask(next, single, previous);
    if (single.acceptedAnswers) fields.acceptedAnswers = single.acceptedAnswers;
  }
  return next;
}
