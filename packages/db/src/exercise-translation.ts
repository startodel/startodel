import {
  blockHash,
  canonicalHash,
  itemsInOrder,
  TrackExerciseInput,
  type ExerciseTranslation,
  type LanguageTranslationStatus,
  type MissingTranslationField,
  type StoredExercise,
  type TranslationLanguage,
} from "@startodel/core";
import { sql } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";
import { trackExercises } from "./schema.ts";

// Discount writes confined to a Translation for both grades and Runner evidence.
export const originalExerciseRevision = sql<number>`${trackExercises.revision} - ${trackExercises.translationEdits}`;

type Body = TrackExerciseInput["body"];
type Translation = { language: TranslationLanguage; exercise: ExerciseTranslation };
type Row = Translation & { sourceHash: string; published: boolean };

// Read in the same statement as the source, also for the five recent Attempts.
// Do not join into Lesson links: that would duplicate them for each language.
export const exerciseTranslations = sql<Row[]>`coalesce((
  select jsonb_agg(jsonb_build_object('language',t.language,'exercise',t.exercise,'sourceHash',t.source_hash,'published',t.language = any(parent.available_languages)) order by t.language)
  from track_exercise_translations t
  join tracks parent on parent.id=${trackExercises.trackId}
  where t.user_id=${trackExercises.userId} and t.exercise_id=${trackExercises.id}
), '[]'::jsonb)`;

export function exerciseVersionData(body: StoredExercise, rows: Row[]) {
  const sourceHash = blockHash(body);
  const translations = rows.filter((row) => row.sourceHash === sourceHash);
  // A Step cannot keep credit against a replaced translated answer. Use one
  // version across reading languages so a learner can switch between Steps.
  // Unpublished keys cannot be used for grading or invalidate existing Attempts.
  const keys = translations
    .filter((row) => row.published)
    .flatMap(({ language, exercise }) => {
      const tasks = exercise.steps ?? [{ id: null, acceptedAnswers: exercise.acceptedAnswers }];
      return tasks.flatMap(({ id, acceptedAnswers }) =>
        acceptedAnswers ? [{ language, id, acceptedAnswers }] : [],
      );
    });
  const hash = keys.length ? canonicalHash({ sourceHash, keys }) : sourceHash;
  return { translations, hash };
}

type StepKinds = { kind: string } | { steps: { kind: string }[] };
export function hasOrder(body: StepKinds) {
  return ("steps" in body ? body.steps : [body]).some((step) => step.kind === "order");
}

// A content digest of a small permutation can be exhaustively matched to
// an Owner's otherwise complete body. Expose a revision token instead.
export function visibleVersion(row: {
  body: StepKinds;
  id: string;
  revision: number;
  hash: string;
}) {
  return hasOrder(row.body) ? canonicalHash({ id: row.id, revision: row.revision }) : row.hash;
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
    if ("items" in step && step.items)
      step.items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if ("correctOrder" in step) delete step.correctOrder;
    if ("acceptedAnswers" in step || "value" in step || "tolerance" in step) removeKeys(step);
  }
  return copy;
}

// A redacted key means "keep", never "guess from position". The enclosing
// transaction has already checked the Owner, parent lock and expectedRevision.
export function completeKeys(body: Body, current: StoredExercise) {
  const next = structuredClone(body);
  for (const task of "steps" in next ? next.steps : [next]) {
    if (task.kind !== "answer" && task.kind !== "order") continue;
    const previous =
      "steps" in current
        ? current.steps.find((step) => step.id === task.id)
        : "steps" in next
          ? undefined
          : current;
    if (task.kind === "order") {
      const order =
        task.correctOrder ??
        (previous?.kind === "order" ? previous.items.map((item) => item.id) : undefined);
      if (!order) throw new RangeError("Supply correctOrder for a new order Step.");
      task.items = itemsInOrder(task.items, order);
      delete task.correctOrder;
      continue;
    }
    if (
      task.acceptedAnswers !== undefined ||
      task.value !== undefined ||
      task.tolerance !== undefined
    )
      continue;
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
  priorTask?: { kind: string; mode?: string; acceptedAnswers?: string[] },
  priorFields?: Overlay,
) {
  if (task.kind === "answer" && task.mode === "text") {
    if (
      fields.acceptedAnswers === undefined &&
      priorTask?.kind === "answer" &&
      priorTask.mode === "text" &&
      isDeepStrictEqual(priorTask.acceptedAnswers, task.acceptedAnswers)
    )
      fields.acceptedAnswers = priorFields?.acceptedAnswers;
    if (!fields.acceptedAnswers?.length)
      throw new RangeError("Translate acceptedAnswers for every text answer Step.");
  } else if (fields.acceptedAnswers !== undefined)
    throw new RangeError("Only text answers have translated keys.");
  if (task.kind === "order") {
    if (!fields.items) throw new RangeError("Translate all order items by id.");
    task.items = itemsInOrder(
      fields.items,
      task.items.map((item) => item.id),
    );
  } else if (fields.items !== undefined)
    throw new RangeError("Only order Steps have translated items.");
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
    if (task.kind !== "explain") throw new RangeError("Keep the original rubric.");
    if (fields.rubric.length !== task.rubric?.length)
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
  previous?: { body: StoredExercise; exercise: ExerciseTranslation },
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
        previous && "steps" in previous.body
          ? previous.body.steps.find((step) => step.id === task.id)
          : undefined,
        previous?.exercise.steps?.find((step) => step.id === task.id),
      );
    }
  } else {
    if (steps) throw new RangeError("A single task has no Step ids.");
    overlayTask(
      next,
      single,
      previous && !("steps" in previous.body) ? previous.body : undefined,
      previous?.exercise,
    );
    if (single.acceptedAnswers) fields.acceptedAnswers = single.acceptedAnswers;
  }
  return next;
}

// Use the same overlay units as localizedExercise. Files and answer keys are shared
// or private. Only Hidden Checks present their onFail clue to the learner.
export function exerciseTranslationStatus(
  body: StoredExercise,
  original: string,
  language: string,
  row?: { status: "current" | "stale"; exercise: ExerciseTranslation },
): LanguageTranslationStatus {
  if (language === original) return { language, status: "original" };
  if (!row) return { language, status: "missing" };
  const missingFields: MissingTranslationField[] = [];
  const text = row.exercise;
  function check(
    patchPath: string,
    value: string | undefined,
    translated: string | undefined,
    stepId?: string,
  ) {
    if (value?.trim() && !translated?.trim())
      missingFields.push({ patchPath, ...(stepId && { stepId }) });
  }
  check("title", body.title, text.title);
  check("introduction", body.introduction, text.introduction);
  check("statement.goal", body.statement.goal, text.statement?.goal);
  for (const key of ["requirements", "constraints"] as const)
    for (const [i, value] of body.statement[key].entries())
      check(`statement.${key}[${i}]`, value, text.statement?.[key]?.[i]);
  for (const [i, example] of body.statement.examples.entries())
    for (const key of ["input", "output"] as const)
      check(`statement.examples[${i}].${key}`, example[key], text.statement?.examples?.[i]?.[key]);

  for (const [i, task] of ("steps" in body ? body.steps : [body]).entries()) {
    const stepId = "steps" in body ? body.steps[i]!.id : undefined;
    const overlay = stepId ? text.steps?.find((step) => step.id === stepId) : text;
    const field = (path: string, value: string | undefined, translated: string | undefined) =>
      check(stepId ? `steps[${i}].${path}` : path, value, translated, stepId);
    if ("instructions" in task) field("instructions", task.instructions, overlay?.instructions);
    field("explanation", task.explanation, overlay?.explanation);
    for (const [j, hint] of task.hints.entries())
      field(`hints[${j}].text`, hint.text, overlay?.hints?.find((h) => h.tier === hint.tier)?.text);
    for (const [j, item] of task.checks.entries()) {
      const match = overlay?.checks?.find((c) => c.id === item.id);
      field(`checks[${j}].title`, item.title, match?.title);
      if (item.visibility === "hidden") field(`checks[${j}].onFail`, item.onFail, match?.onFail);
    }
    if (task.kind === "explain" && task.rubric)
      for (const [j, criterion] of task.rubric.entries())
        field(`rubric[${j}]`, criterion, overlay?.rubric?.[j]);
    if (task.kind === "order")
      for (const [j, item] of task.items.entries())
        field(
          `items[${j}].text`,
          item.text,
          overlay?.items?.find((entry) => entry.id === item.id)?.text,
        );
  }
  return {
    language,
    status: row.status === "current" ? "up_to_date" : "stale",
    ...(missingFields.length && { missingFields }),
  };
}
