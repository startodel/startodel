import {
  CODE_GROUP_FILES,
  MAX_CODE_FILE_LENGTH,
  MAX_CODE_GROUP_LENGTH,
  MAX_PREDICTION_LENGTH,
} from "./lesson-limits.ts";
import { MAX_EXPECTED_OUTPUT_BYTES, NODE_RUNTIME, PYTHON_RUNTIME, runtimeEntry } from "./runner.ts";
import { effectiveCodeMode } from "./code-mode.ts";
import { BoardVersionId } from "./board.ts";
import { quizTextIssues, quizWriteError } from "./quiz-text.ts";
import { z } from "zod";

export const NonemptyText = z.string().regex(/\S/, "Expected nonempty text");

const singleLine = z
  .string()
  .regex(/^[^\r\n]*$/, "Expected a single line")
  .trim();
export const TrackAudience = singleLine
  .max(300)
  .transform((line) => line || null)
  .nullish();
export const TopicObjectives = z.array(singleLine.min(1).max(160)).max(8);

export const TopicSlug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/);
export type TopicSlug = z.infer<typeof TopicSlug>;

export function parseHttpUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url;
  } catch {
    /* Legacy content may contain an invalid URL. */
  }
}

const httpUrl = z.url({ protocol: /^https?$/ }).max(4096);
const repo = httpUrl
  .pipe(z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/?$/))
  .refine((value) => new URL(value).pathname.split("/").filter(Boolean).length === 2);
export const TrackVisibility = z.enum(["private", "invite", "public"]);
export type TrackVisibility = z.infer<typeof TrackVisibility>;

export const InviteCodeBatch = z.strictObject({
  label: z.string().trim().min(1).max(120),
  count: z.int().min(1).max(100),
});

export type InviteCodeBatch = z.infer<typeof InviteCodeBatch>;

export const TrackSources = z.strictObject({
  repo: repo.optional(),
  docs: z.array(httpUrl).max(20).optional(),
});
export type TrackSources = z.infer<typeof TrackSources>;

export const ProfileQuestionnaire = z.strictObject({
  stack: z.array(z.string()),
  experience: z.enum(["junior", "middle", "senior", "lead"]).nullable(),
  yearsOfExperience: z.int().min(0).max(60).nullable(),
  goals: z.array(z.string()),
  notes: z.string().nullable(),
  onboardedAt: z.date().nullable(),
});
export type ProfileQuestionnaire = z.infer<typeof ProfileQuestionnaire>;

/** Lowercase BCP-47 tags with a two- or three-letter primary language (e.g. en, pt-br, zh-hant-tw). */
export const TrackLanguage = z
  .string()
  .max(255)
  .regex(/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/)
  .refine((tag) => {
    try {
      // Intl checks subtag order, repetitions and extensions. Keep the author's lowercase tag.
      return Intl.getCanonicalLocales(tag).length === 1;
    } catch {
      return false;
    }
  }, "Expected a lowercase language tag");
export type TrackLanguage = z.infer<typeof TrackLanguage>;

export const PreferredLanguage = z.enum(["ru", "en"]);
export type PreferredLanguage = z.infer<typeof PreferredLanguage>;
export const ProfilePatch = ProfileQuestionnaire.extend({
  preferredLanguage: PreferredLanguage.nullable(),
}).partial();
export type ProfilePatch = z.infer<typeof ProfilePatch>;

const id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
export const FlagKind = z.enum(["unclear", "error", "too-hard", "outdated"]);
export type FlagKind = z.infer<typeof FlagKind>;
export const FlagStatus = z.enum(["open", "resolved"]);
export type FlagStatus = z.infer<typeof FlagStatus>;
export const FlagInput = z.strictObject({
  kind: FlagKind,
  blockId: id.optional(),
  comment: z.string().trim().max(500).optional(),
});
export type FlagInput = z.infer<typeof FlagInput>;

export class FlagAlreadyOpen extends RangeError {
  constructor() {
    super("Another flag of this kind is already open.");
  }
}

export class FlagRateLimit extends RangeError {
  constructor() {
    super("You can submit 20 flags per hour. Try again later.");
  }
}

const markdown = z.string().min(1).max(50_000);
const title = z.string().min(1).max(500);
const shortTitle = z.string().trim().min(1).max(120).optional();
const videoUrl = httpUrl.pipe(
  z.string().refine((value) => {
    const url = new URL(value);
    if (url.hostname === "youtu.be") return /^\/[\w-]+\/?$/.test(url.pathname);
    if (!["youtube.com", "www.youtube.com"].includes(url.hostname)) return false;
    if (url.pathname === "/watch") return /^[\w-]+$/.test(url.searchParams.get("v") ?? "");
    return /^\/shorts\/[\w-]+\/?$/.test(url.pathname);
  }, "Expected a YouTube video URL"),
);

// Bound both dimensions of the line-by-line comparison.
const comparisonText = NonemptyText.max(12_000).refine(
  (text) => text.replace(/(?:\r\n|[\r\n])$/u, "").split(/\r\n|[\r\n]/u).length <= 200,
  "Expected at most 200 lines per version",
);

const maxQuizQuestions = 10;
const optionIndex = z.int().nonnegative();
export const QuizConfidence = z.enum(["sure", "unsure"]);
export type QuizConfidence = z.infer<typeof QuizConfidence>;
export const QuizResponse = z.union([
  z.strictObject({ choice: optionIndex, confidence: QuizConfidence.optional() }),
  z.strictObject({ unknown: z.literal(true) }),
]);
export type QuizResponse = z.infer<typeof QuizResponse>;

export class StaleLessonQuiz extends Error {
  constructor() {
    super("The Lesson has changed. Restart the Quiz.");
  }
}

type FeedbackQuestion = { options: QuizOption[]; correctIndex: number; explanation?: string };

export function quizAnswerFeedback(question: FeedbackQuestion, choice: number | null) {
  const optionFeedback = choice === null ? undefined : question.options[choice]?.feedback;
  return {
    correctIndex: question.correctIndex,
    explanation: question.explanation,
    ...(optionFeedback !== undefined && { optionFeedback }),
  };
}

export function checkQuizResponse(question: FeedbackQuestion | undefined, response: QuizResponse) {
  if (!question || ("choice" in response && question.options[response.choice] === undefined))
    throw new RangeError("Invalid Quiz question or option");
  return {
    correct: "choice" in response ? response.choice === question.correctIndex : null,
    ...quizAnswerFeedback(question, "choice" in response ? response.choice : null),
  };
}
export const quizAnswersMessage =
  "Submit one option index per question, or one response with either choice or unknown: true. Only a choice accepts confidence (sure or unsure).";
export const QuizAnswers = z.union(
  [
    z.array(optionIndex).min(1).max(maxQuizQuestions),
    z.array(QuizResponse).min(1).max(maxQuizQuestions),
  ],
  { error: quizAnswersMessage },
);
export type QuizAnswers = z.infer<typeof QuizAnswers>;
export const QuizSubmissionId = z.uuid();

const codeLanguage = z.string().min(1).max(100);
export const QuizCode = z.strictObject({ language: codeLanguage, source: markdown });

const quizInlineDescription =
  "Single-line inline text: `code`, **bold**, *italic* or _italic_; put code snippets in `code`.";
const optionText = z.string().min(1).max(5000).describe(quizInlineDescription);
export const QuizOption = z.strictObject({ text: optionText, feedback: optionText.optional() });
export type QuizOption = z.infer<typeof QuizOption>;
const quizOptions = z.array(QuizOption).min(2).max(6);
export const QuizOptionsInput = z.preprocess(
  (options) =>
    Array.isArray(options)
      ? options.map((option) => (typeof option === "string" ? { text: option } : option))
      : options,
  quizOptions,
);
const quizPrompt = z.string().min(1).max(50_000).describe(quizInlineDescription);
export const QuestionVariant = z.strictObject({
  prompt: quizPrompt.optional(),
  code: QuizCode.optional(),
});
export type QuestionVariant = z.infer<typeof QuestionVariant>;

export const QuizReasks = z
  .array(
    z.strictObject({
      questionIndex: optionIndex.max(maxQuizQuestions - 1),
      variant: optionIndex.max(2).nullable(),
      response: QuizResponse,
    }),
  )
  .max(maxQuizQuestions);
export type QuizReasks = z.infer<typeof QuizReasks>;

const questionPayload = z
  .strictObject({
    prompt: quizPrompt,
    variants: z
      .array(QuestionVariant)
      .max(3)
      .optional()
      .describe(
        "Alternative prompts or snippets testing the same idea with the same options and correct answer.",
      ),
    code: QuizCode.optional().describe(
      'Snippet shown between prompt and options, for example {"language":"js","source":"console.log(42)"} for "What will this print?".',
    ),
    options: QuizOptionsInput,
    correctIndex: z.int().nonnegative(),
    explanation: markdown.optional(),
  })
  .refine((q) => q.correctIndex < q.options.length, {
    path: ["correctIndex"],
    message: "Expected an option index",
  });
const authoredQuestion = questionPayload.superRefine((q, ctx) => {
  const key = ({ prompt = q.prompt, code = q.code }: QuestionVariant) =>
    JSON.stringify([prompt.trim(), code?.language, code?.source]);
  const used = new Set([key(q)]);
  q.variants?.forEach((variant, index) => {
    const wording = key(variant);
    if (used.has(wording))
      ctx.addIssue({
        code: "custom",
        path: ["variants", index],
        message: "Expected a distinct prompt or code snippet",
      });
    used.add(wording);
  });
});

const sourceCode = z.string().min(1).max(MAX_CODE_FILE_LENGTH);
const utf8 = new TextEncoder();
const codePath = z
  .string()
  .refine(
    (path) =>
      !/^[a-z]:/i.test(path) &&
      !path.includes("\\") &&
      !path.includes("\0") &&
      utf8.encode(path).length <= 1024 &&
      path
        .split("/")
        .every((part) => part && part !== "." && part !== ".." && utf8.encode(part).length <= 255),
    "Expected a relative file path below the working directory",
  );
// Check integers together with the file bounds so errors identify the authored file and note.
const lineNumber = z.number().meta({ type: "integer", minimum: 1 });
const noteText = NonemptyText.max(500);
const codeBlockMode = z.enum(["predict-output", "run-only", "edit-code"]);
export type CodeBlockMode = z.infer<typeof codeBlockMode>;
export const CodeBlockExperiment = z.strictObject({
  instructions: NonemptyText.max(1000).describe("Markdown steps for changing the editable copy."),
  interpretation: NonemptyText.max(1000).describe("Markdown explanation to reveal on request."),
});
export type CodeBlockExperiment = z.infer<typeof CodeBlockExperiment>;
const prediction = NonemptyText.max(MAX_PREDICTION_LENGTH)
  .optional()
  .describe("One plain-text question about the output before Run. Runnable Blocks only.");
const codeNote = z.union([
  z.strictObject({ line: lineNumber, text: noteText }),
  z.strictObject({ from: lineNumber, to: lineNumber, text: noteText }),
]);
export type CodeNote = z.infer<typeof codeNote>;
const maxNotes = 20;
const codeNotes = z
  .array(codeNote)
  .max(maxNotes)
  .optional()
  .describe(
    "Ordered Markdown walkthrough. Use one-based inclusive lines of this source, ignoring a final newline. Up to 20 notes across the Block.",
  );

export function hasCodeNotes(block: { notes?: CodeNote[]; files?: { notes?: CodeNote[] }[] }) {
  return !!block.notes?.length || !!block.files?.some((file) => file.notes?.length);
}

export function displayedCode(code: string) {
  return code.replace(/\r\n?/g, "\n").replace(/\n$/, "");
}

// Malformed notes abort parsing before the line bounds check can name the file.
const noteErrors = z.superRefine<{ notes?: CodeNote[]; path?: string }>(
  (source, ctx) => {
    for (const [i, issue] of ctx.issues.entries()) {
      const [key, index, field] = issue.path ?? [];
      if (key !== "notes" || typeof index !== "number") continue;
      const expected =
        field === "text"
          ? "nonblank Markdown up to 500 characters"
          : "{line, text} or {from, to, text}";
      ctx.issues[i] = {
        ...issue,
        message: `${source.path ?? "code"} notes[${index}] must contain ${expected}.`,
      };
    }
  },
  { when: ({ issues }) => issues.some((issue) => issue.path?.[0] === "notes") },
);

function validateNotes(
  { code, notes, path }: { code?: string; notes?: CodeNote[]; path?: string },
  ctx: z.RefinementCtx,
) {
  // A Translation can inherit the source. Its merged Block is checked again on write.
  if (code === undefined || !notes?.length || notes.length > maxNotes) return;
  const lines = displayedCode(code).split("\n").length;
  for (const [i, note] of notes.entries()) {
    function check(field: string, value: number, min = 1) {
      if (Number.isInteger(value) && value >= min && value <= lines) return true;
      ctx.addIssue({
        code: "custom",
        path: ["notes", i, field],
        message: `${path ?? "code"} notes[${i}].${field} must be a whole line number from ${min} to ${lines}.`,
      });
      return false;
    }
    if ("line" in note) check("line", note.line);
    else if (check("from", note.from)) check("to", note.to, note.from);
  }
}

function validatePaths(files: { path: string }[], ctx: z.RefinementCtx) {
  for (const [index, { path }] of files.entries()) {
    if (
      files.some(
        (other, i) => i !== index && (path === other.path || path.startsWith(other.path + "/")),
      )
    )
      ctx.addIssue({
        code: "custom",
        path: [index, "path"],
        message: "File paths must be unique and cannot name directories of other files",
      });
  }
}

const hintTiers = ["nudge", "concept", "near-solution"] as const;
export const ExerciseHintTier = z.enum(hintTiers);
const exerciseText = NonemptyText.max(5000);
const criteria = z.array(exerciseText).max(20);
const statement = z.strictObject({
  goal: NonemptyText.max(500),
  requirements: criteria,
  examples: z
    .array(z.strictObject({ input: z.string().max(5000), output: z.string().max(5000) }))
    .max(10),
  constraints: criteria,
  estimatedMinutes: z.int().positive().max(120),
});
const exerciseFile = z
  .strictObject({
    path: codePath,
    role: z.enum(["starter", "test", "hiddenTest", "solution", "readonly"]),
    content: z.string().max(MAX_CODE_FILE_LENGTH),
  })
  .refine((file) => file.role === "starter" || /\S/.test(file.content), {
    path: ["content"],
    message: "Only a starter file may be blank",
  });
const exerciseCheck = z.strictObject({
  id,
  title: NonemptyText.max(500),
  visibility: z.enum(["visible", "hidden"]),
  onFail: exerciseText,
});
const runtimeId = z.enum([NODE_RUNTIME.id, PYTHON_RUNTIME.id]);
function exerciseHints(text: typeof exerciseText) {
  return z
    .array(z.strictObject({ tier: ExerciseHintTier, text }))
    .max(3)
    .refine(
      (hints) =>
        hints.every(
          ({ tier }, i) => !i || hintTiers.indexOf(tier) > hintTiers.indexOf(hints[i - 1]!.tier),
        ),
      "Order hints from nudge to concept to near-solution, at most one per tier",
    );
}

const exerciseTask = {
  kind: z.enum(["write", "fix", "predict", "explain"]),
  instructions: exerciseText.optional(),
  files: z
    .array(exerciseFile)
    .max(CODE_GROUP_FILES.max)
    .superRefine((files, ctx) => {
      if (files.length <= CODE_GROUP_FILES.max) validatePaths(files, ctx);
    })
    .default([]),
  checks: z
    .array(exerciseCheck)
    .max(20)
    .refine(uniqueIds, "Check ids must be unique within a task or Step")
    .default([]),
  hints: exerciseHints(exerciseText),
  explanation: NonemptyText.max(50_000),
  rubric: criteria.optional(),
};
const acceptedAnswers = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .regex(/[^\s\p{P}]/u, "Supply a non-empty answer before trailing punctuation"),
  )
  .min(1)
  .max(100);
const verifiedTask = {
  instructions: exerciseTask.instructions,
  hints: exerciseTask.hints,
  explanation: exerciseTask.explanation,
  // Keep the shared file and Check projections uniform without accepting Runner work.
  files: z.array(exerciseFile).max(0).default([]),
  checks: z.array(exerciseCheck).max(0).default([]),
  // Rubric is omitted. strictObject rejects one on answer and order tasks.
  // z.never() would advertise {"not":{}}, which ChatGPT Apps rejects.
};
const answerTask = {
  ...verifiedTask,
  kind: z.literal("answer"),
  mode: z.enum(["text", "number"]),
  acceptedAnswers: acceptedAnswers.optional(),
  value: z.number().optional(),
  tolerance: z.number().nonnegative().optional(),
};
const orderItems = z
  .array(z.strictObject({ id, text: NonemptyText.max(1000) }))
  .min(3, "Supply at least 3 items")
  .max(10, "Supply at most 10 items")
  .refine(uniqueIds, "Item ids must be unique");
export type OrderItem = z.infer<typeof orderItems>[number];
export const ExerciseOrder = z.array(id).min(3).max(10);
const orderTask = {
  ...verifiedTask,
  kind: z.literal("order"),
  items: orderItems,
  // Edit-only instruction; persisted bodies contain just the ordered items.
  correctOrder: ExerciseOrder.optional(),
};
const stepFields = { id, instructions: exerciseText };
const exerciseStep = z.discriminatedUnion("kind", [
  z.strictObject({ ...exerciseTask, ...stepFields }),
  z.strictObject({ ...answerTask, ...stepFields }),
  z.strictObject({ ...orderTask, ...stepFields }),
]);
export type AnswerTask = Extract<z.infer<typeof exerciseStep>, { kind: "answer" }>;
type TaskFields<T> = T extends unknown ? Omit<T, "id" | "instructions"> : never;
export type ExerciseTask = TaskFields<z.infer<typeof exerciseStep>>;

export function programTask(task: ExerciseTask) {
  return task.kind === "write" || task.kind === "fix" || task.kind === "predict";
}

export function exerciseTaskForStep(block: ExerciseV2 | MigratedExercise, stepId?: string) {
  return "steps" in block
    ? block.steps.find((step) => step.id === stepId)
    : stepId === undefined
      ? block
      : undefined;
}

export function executableTask(task: ExerciseTask) {
  return (
    (task.kind === "write" || task.kind === "fix") &&
    task.files.some((file) => file.role === "test" || file.role === "hiddenTest")
  );
}

function validateExercise(
  block: {
    statement: z.infer<typeof statement>;
    capstone: boolean;
    runtime?: string;
    command?: string;
  } & (ExerciseTask | { steps: ExerciseTask[] }),
  ctx: z.RefinementCtx,
  editing = false,
) {
  function issue(path: (string | number)[], message: string) {
    ctx.addIssue({ code: "custom", path, message });
  }
  if (block.statement.estimatedMinutes > 15 && !block.capstone)
    issue(["capstone"], "Set capstone to true above 15 minutes");
  let length = 0;
  let executable = false;
  for (const [i, task] of ("steps" in block ? block.steps : [block]).entries()) {
    const prefix = "steps" in block ? ["steps", i] : [];
    if (task.kind === "order") {
      if (!editing && task.correctOrder !== undefined)
        issue([...prefix, "correctOrder"], "On creation put items in the correct order instead");
      continue;
    }
    if (task.kind === "answer") {
      const { acceptedAnswers, value, tolerance } = task;
      if (
        editing &&
        acceptedAnswers === undefined &&
        value === undefined &&
        tolerance === undefined
      )
        continue;
      if (task.mode === "text") {
        if (!acceptedAnswers)
          issue([...prefix, "acceptedAnswers"], "Supply at least one accepted answer");
        if (value !== undefined || tolerance !== undefined)
          issue(prefix, "Only number answers take value and tolerance");
      } else {
        if (acceptedAnswers !== undefined) issue(prefix, "Only text answers take acceptedAnswers");
        if (value === undefined) issue([...prefix, "value"], "Supply a numeric target");
        if (tolerance === undefined)
          issue([...prefix, "tolerance"], "Supply an absolute tolerance of zero or greater");
      }
      continue;
    }
    const { files, kind, checks, rubric } = task;
    for (const file of files) length += file.content.length;
    const has = (role: z.infer<typeof exerciseFile>["role"]) =>
      files.some((file) => file.role === role);
    if ((kind === "write" || kind === "fix") && !has("starter"))
      issue([...prefix, "files"], "Supply an editable starter file for write or fix");
    if (kind !== "explain" && !has("solution"))
      issue([...prefix, "files"], "Supply the reference answer in a nonblank solution file");
    if (kind === "predict" && !has("readonly") && !has("test"))
      issue([...prefix, "files"], "Show the program in a readonly or test file for predict");
    if (kind === "explain" && !rubric?.length)
      issue([...prefix, "rubric"], "Supply at least one rubric criterion for explain");
    if (kind !== "explain" && rubric) issue([...prefix, "rubric"], "Use a rubric only for explain");
    if (kind === "predict" || kind === "explain") {
      if (checks.length || has("hiddenTest") || has("starter"))
        issue(prefix, "Only write and fix accept Checks, hidden tests or starters");
      continue;
    }
    if (executableTask(task)) {
      executable = true;
      if (block.runtime === PYTHON_RUNTIME.id) {
        for (const [index, file] of files.entries()) {
          if (
            (file.role === "test" || file.role === "hiddenTest") &&
            !/(?:^|\/)test_[A-Za-z0-9_]+\.py$/.test(file.path)
          )
            issue([...prefix, "files", index, "path"], "Name Python unittest files test_<name>.py");
          if (file.role === "starter" && !file.path.endsWith(".py"))
            issue(
              [...prefix, "files", index, "path"],
              "Name Python starter files with a .py extension",
            );
        }
      }
      if (!checks.length)
        issue([...prefix, "checks"], "Supply at least one Check for executable work");
    }
    for (const [visibility, role] of [
      ["visible", "test"],
      ["hidden", "hiddenTest"],
    ] as const) {
      if (checks.some((check) => check.visibility === visibility) !== has(role))
        issue([...prefix, "checks"], `Pair ${visibility} Checks with ${role} files`);
    }
    // Require a literal reference. Only a harness report can confirm which tests ran.
    for (const [index, check] of checks.entries()) {
      const role = check.visibility === "visible" ? "test" : "hiddenTest";
      const python = block.runtime === PYTHON_RUNTIME.id;
      const named = files.some(
        (file) =>
          file.role === role &&
          (python
            ? /^test_[A-Za-z0-9_]+$/.test(check.id) &&
              new RegExp(`^[ \\t]*(?:async[ \\t]+)?def[ \\t]+${check.id}[ \\t]*\\(`, "m").test(
                file.content,
              )
            : ["'", '"', "`"].some((quote) => file.content.includes(quote + check.id + quote))),
      );
      if (!named)
        issue(
          [...prefix, "checks", index, "id"],
          python
            ? `Use the unittest method name test_<name> as the Check id in a ${role} file`
            : `Quote the Check id in a ${role} file`,
        );
    }
  }
  if (length > MAX_CODE_GROUP_LENGTH)
    issue(
      ["steps" in block ? "steps" : "files"],
      `Expected at most ${MAX_CODE_GROUP_LENGTH} file characters per Exercise`,
    );
  if (!!block.runtime !== executable || !!block.command !== executable)
    issue(
      ["runtime"],
      "Supply runtime and command test exactly when a write or fix task has tests",
    );
}

// Accept a missing or undefined id and reject any real value. z.never() would
// advertise {"not":{}}. x-mcp-omit keeps the field out of tools/list.
const unstoredId = z
  .any()
  .superRefine((value, ctx) => {
    if (value !== undefined) ctx.addIssue({ code: "custom", message: 'Unrecognized key: "id"' });
  })
  .meta({ "x-mcp-omit": true })
  .optional();
function exerciseBodies<T extends z.ZodType>(idSchema: T, editing = false) {
  const validate = (body: Parameters<typeof validateExercise>[0], ctx: z.RefinementCtx) =>
    validateExercise(body, ctx, editing);
  const shared = {
    type: z.literal("exercise"),
    id: idSchema,
    title: shortTitle,
    introduction: exerciseText,
    statement,
    difficulty: z.enum(["easy", "medium", "hard"]),
    capstone: z.boolean(),
    runtime: runtimeId.optional(),
    command: z.literal("test").optional(),
  };
  return [
    z.strictObject({ ...shared, ...exerciseTask }).superRefine(validate),
    z.strictObject({ ...shared, ...answerTask }).superRefine(validate),
    z.strictObject({ ...shared, ...orderTask }).superRefine(validate),
    z
      .strictObject({
        ...shared,
        steps: z
          .array(exerciseStep)
          .min(1)
          .max(8)
          .refine(uniqueIds, "Step ids must be unique within an Exercise"),
      })
      .superRefine(validate),
  ] as const;
}

export { id as BlockId };
function answerIssue(issue: z.core.$ZodRawIssue) {
  if (issue.code !== "invalid_union") return;
  // Only surface errors from a matching kind, not a missing items
  // field from the order branch of an unrelated union.
  for (const branch of issue.errors) {
    if (branch.some((e) => e.path[0] === "kind")) continue;
    for (const nested of branch) {
      if (
        nested.path.includes("items") ||
        nested.path.includes("correctOrder") ||
        nested.path.includes("checks") ||
        nested.path.includes("files") ||
        nested.path.includes("id") ||
        nested.path.includes("rubric")
      )
        return nested.path.join(".") + ": " + nested.message;
    }
  }
  for (const nested of issue.errors.flat()) {
    if (
      nested.path.some(
        (field) => field === "acceptedAnswers" || field === "value" || field === "tolerance",
      )
    )
      return nested.path.join(".") + ": " + nested.message;
  }
}
export const ExerciseV2Input = z.union(exerciseBodies(id.optional()), { error: answerIssue });
export type ExerciseV2Input = z.infer<typeof ExerciseV2Input>;
export type ExerciseV2 = ExerciseV2Input & { id: string };

const lessonIds = z
  .array(z.guid().toLowerCase())
  .refine((ids) => new Set(ids).size === ids.length, "Supply distinct Lesson ids");
export type ExerciseTranslation = z.infer<typeof ExerciseTranslationFields>;
const translatedTask = z
  .strictObject({
    instructions: exerciseText,
    acceptedAnswers,
    items: orderItems,
    checks: z.array(exerciseCheck.omit({ visibility: true })).max(20),
    hints: exerciseTask.hints,
    explanation: exerciseTask.explanation,
    rubric: criteria,
  })
  .partial();
export const ExerciseTranslationFields = translatedTask.extend({
  title: shortTitle,
  introduction: exerciseText.optional(),
  statement: statement.omit({ estimatedMinutes: true }).partial().optional(),
  steps: z.array(translatedTask.extend({ id })).min(1).max(8).optional(),
});

export const TrackExerciseTranslation = z.strictObject({
  language: PreferredLanguage,
  exercise: ExerciseTranslationFields,
});

// Only update can defer complete key validation until the stored row is locked.
export const TrackExerciseEdit = z.union(exerciseBodies(unstoredId, true), {
  error: answerIssue,
});
export const TrackExerciseInput = z.strictObject({
  body: z.union(exerciseBodies(unstoredId), { error: answerIssue }).superRefine((body, ctx) => {
    for (const [i, task] of ("steps" in body ? body.steps : [body]).entries()) {
      if ((task.kind === "write" || task.kind === "fix") && !executableTask(task))
        ctx.addIssue({
          code: "custom",
          path: "steps" in body ? ["steps", i, "checks"] : ["checks"],
          message: "Track Exercises require executable Checks for write and fix",
        });
    }
  }),
  translation: TrackExerciseTranslation.optional(),
  unlockedBy: lessonIds.min(1),
  relatedLessons: lessonIds.optional(),
  position: z.int().nonnegative().optional(),
});
export type TrackExerciseInput = z.infer<typeof TrackExerciseInput>;

// ADR 0058: only the operator can construct this storage shape. In particular,
// none of the author schemas, including inline validation, accept these exceptions.
const referenceFile = exerciseFile.safeExtend({
  role: z.enum(["starter", "readonly", "solution"]),
  content: z.string().max(50_000),
});
export const MigratedExercise = z
  .strictObject({
    type: z.literal("exercise"),
    title: shortTitle,
    kind: z.enum(["write", "predict", "explain"]),
    introduction: NonemptyText.max(50_000),
    statement: statement.omit({ estimatedMinutes: true }),
    capstone: z.literal(false),
    hints: exerciseHints(NonemptyText.max(50_000)),
    files: z.array(referenceFile).min(1).max(2).superRefine(validatePaths),
    // Empty only. A non-empty list fails the tuple length. z.never() would advertise {"not":{}}.
    checks: z.tuple([]),
    explanation: exerciseTask.explanation,
  })
  .refine(({ kind, files }) => {
    const role = kind === "write" ? "starter" : "readonly";
    return (
      files.at(-1)?.role === "solution" &&
      (files.length === 2 ? files[0]?.role === role : kind !== "write")
    );
  }, "Supply the source file when required and one reference solution");
export type MigratedExercise = z.infer<typeof MigratedExercise> & {
  id?: string;
  difficulty?: never;
  runtime?: never;
  command?: never;
  rubric?: never;
  statement: { estimatedMinutes?: never };
};
export type StoredExercise = TrackExerciseInput["body"] | MigratedExercise;

const codeFile = z.strictObject({ path: codePath, code: sourceCode, notes: codeNotes });
const codeFiles = z
  .array(codeFile.check(noteErrors).superRefine(validateNotes))
  .min(CODE_GROUP_FILES.min)
  .max(CODE_GROUP_FILES.max)
  .superRefine((files, ctx) => {
    if (files.length > CODE_GROUP_FILES.max) return;
    if (files.reduce((sum, file) => sum + file.code.length, 0) > MAX_CODE_GROUP_LENGTH)
      ctx.addIssue({
        code: "custom",
        message: `Expected at most ${MAX_CODE_GROUP_LENGTH} source characters across files`,
      });
    validatePaths(files, ctx);
    let count = 0;
    for (const [index, { notes }] of files.entries()) {
      count += notes?.length ?? 0;
      if (count > maxNotes) {
        ctx.addIssue({
          code: "custom",
          path: [index, "notes"],
          message: `Expected at most ${maxNotes} Code Notes across all files.`,
        });
        break;
      }
    }
  });

function lessonBlock<T extends z.ZodType, Q extends z.ZodType>(idSchema: T, question: Q) {
  return z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("theory"), id: idSchema, title: shortTitle, markdown }),
    z
      .strictObject({
        type: z.literal("code"),
        id: idSchema,
        title: shortTitle,
        language: codeLanguage,
        code: sourceCode.optional().describe("Single file source. Omit for a Code Block group."),
        notes: codeNotes,
        files: codeFiles
          .optional()
          .describe(
            "Ordered files with unique relative paths. Supply entry instead of a top-level code field.",
          ),
        entry: z.string().optional().describe("Path of the file to start in a group."),
        runnable: z
          .boolean()
          .optional()
          .describe("Enable Run for this example. Defaults to false."),
        runtime: runtimeId.optional().describe("Required only when runnable is true."),
        mode: codeBlockMode
          .optional()
          .describe("Runnable Blocks only. Supply prediction for predict-output."),
        prediction,
        experiment: CodeBlockExperiment.optional(),
        expectedOutput: z
          .string()
          .max(MAX_EXPECTED_OUTPUT_BYTES)
          .refine(
            (text) => utf8.encode(text).length <= MAX_EXPECTED_OUTPUT_BYTES,
            `Expected at most ${MAX_EXPECTED_OUTPUT_BYTES} UTF-8 bytes`,
          )
          .optional()
          .describe("Complete deterministic stdout including newlines. Runnable Blocks only."),
        explanation: markdown.optional().describe("One-sentence lead for the example."),
      })
      .check(noteErrors)
      .superRefine((block, ctx) => {
        if (
          block.experiment &&
          (!block.runnable || effectiveCodeMode(block) !== "edit-code" || block.prediction)
        )
          ctx.addIssue({
            code: "custom",
            path: ["experiment"],
            message: "An experiment requires a runnable edit-code Block without a Prediction.",
          });
        if (block.files && block.notes)
          ctx.addIssue({
            code: "custom",
            path: ["notes"],
            message: "Put notes inside each file of a Code Block group.",
          });
        validateNotes(block, ctx);
        if ((block.runnable === true) !== (block.runtime !== undefined))
          ctx.addIssue({
            code: "custom",
            path: ["runtime"],
            message: "Supply runtime exactly when runnable is true",
          });
        if (!block.runnable)
          for (const field of ["mode", "prediction", "expectedOutput"] as const)
            if (block[field] !== undefined)
              ctx.addIssue({
                code: "custom",
                path: [field],
                message: `Supply ${field} only when runnable is true`,
              });
        if (block.runnable && runtimeEntry(block.language)?.runtime !== block.runtime)
          ctx.addIssue({
            code: "custom",
            path: ["language"],
            message:
              "Choose the Node runtime for JavaScript or TypeScript and the Python runtime for Python",
          });
        if (block.runtime === PYTHON_RUNTIME.id && block.files && !block.entry?.endsWith(".py"))
          ctx.addIssue({
            code: "custom",
            path: ["entry"],
            message: "Choose a .py entry for Python",
          });
        if ((block.code === undefined) === (block.files === undefined))
          ctx.addIssue({
            code: "custom",
            path: ["code"],
            message: "Supply exactly one of code or files",
          });
        if (
          block.files
            ? !block.files.some((file) => file.path === block.entry)
            : block.entry !== undefined
        )
          ctx.addIssue({
            code: "custom",
            path: ["entry"],
            message: "Supply an entry matching a file path only for a group",
          });
      }),
    z.strictObject({
      type: z
        .literal("comparison")
        .describe(
          "Compare two passages or revisions. Omit labels for equal texts. Code always uses a diff.",
        ),
      id: idSchema,
      title: shortTitle,
      before: comparisonText,
      after: comparisonText,
      language: NonemptyText.max(100).describe(
        "Use text for prose or a code language for snippets.",
      ),
      labels: z.enum(["before-after", "bad-good"]).optional(),
      beforeTitle: shortTitle,
      afterTitle: shortTitle,
      explanation: NonemptyText.max(1000).optional(),
    }),
    z.strictObject({
      type: z
        .literal("diagram")
        .describe("Show a flow, lifecycle or relationship with a small Mermaid diagram."),
      id: idSchema,
      title: z.string().trim().min(1).max(120),
      caption: NonemptyText.max(1000).describe(
        "Explain the relationships in words for someone who cannot see the drawing.",
      ),
      source: NonemptyText.max(4000)
        .refine((source) => {
          const header = source
            .split(/[\r\n]/)
            .map((line) => line.trim())
            .find((line) => line && !line.startsWith("%%"));
          return header !== undefined && /^[a-z]/i.test(header);
        }, "Start with a Mermaid diagram type")
        .refine(
          (source) => !/%%\s*\{|^\s*---/m.test(source),
          "Omit Mermaid configuration directives and frontmatter",
        ),
    }),
    z.strictObject({
      type: z.literal("board").describe("Pin a published Board version for optional exploration."),
      id: idSchema,
      versionId: BoardVersionId.describe(
        "Use the UUID from the chosen public /b/ link. Never pass a URL, draft ID or revision.",
      ),
      title: z.string().trim().min(1).max(120),
      caption: NonemptyText.max(1000).describe(
        "Explain the relationship in plain text and tell the learner what to trace.",
      ),
    }),
    z.strictObject({
      type: z.literal("callout"),
      id: idSchema,
      title: shortTitle,
      variant: z.enum(["gotcha", "production", "tip"]),
      markdown,
    }),
    z.strictObject({
      type: z.literal("link"),
      id: idSchema,
      url: httpUrl,
      title,
      note: markdown.optional(),
    }),
    z.strictObject({
      type: z.literal("video"),
      id: idSchema,
      url: videoUrl,
      title,
      note: markdown.optional(),
    }),
    z.strictObject({
      type: z.literal("quiz"),
      id: idSchema,
      title: shortTitle,
      questions: z.array(question).min(1).max(maxQuizQuestions),
    }),
  ]);
}
function validateQuiz(
  block: { id?: string; type: string; questions?: unknown },
  ctx: z.RefinementCtx,
) {
  if (block.type !== "quiz") return;
  for (const { path, message, ...location } of quizTextIssues(block.questions)) {
    ctx.addIssue({ code: "custom", path, message, params: { blockId: block.id, ...location } });
  }
}

// The transport checks the payload shape. The write validates Quiz text with the
// resolved Lesson and Block ids, including after applying a patch or Translation.
export const BlockPayload = lessonBlock(id.optional(), authoredQuestion);
// Update Tools also accept translated Code Blocks with inherited source. The write
// checks any supplied program fields against the proposed original and validates the merged Block.
export const CodeTranslationFields = z.strictObject({
  experiment: CodeBlockExperiment.optional(),
  notes: codeNotes,
  files: z
    .array(codeFile.partial({ code: true }).check(noteErrors).superRefine(validateNotes))
    .min(CODE_GROUP_FILES.min)
    .max(CODE_GROUP_FILES.max)
    .optional(),
});
// MCP reports only the outer union issue. Keep the specific note error through update and batch ops.
export function blockUnionError(
  issue: z.core.$ZodRawIssue | z.core.$ZodIssueInvalidUnion,
): string | undefined {
  if (issue.code !== "invalid_union") return;
  for (const nested of issue.errors.flat()) {
    if (nested.path.includes("notes")) return nested.message;
    if (nested.code === "invalid_union") {
      const detail = blockUnionError(nested);
      if (detail) return detail;
    }
  }
  // A patch set shares this union with replace, update, and insert. Surface a
  // set error only for an input that is itself a patch set. Other ops fail the
  // set branch too, and that branch's "expected record" message is not theirs.
  const input = issue.input;
  if (
    !input ||
    typeof input !== "object" ||
    !("op" in input) ||
    input.op !== "patch" ||
    !("set" in input)
  )
    return;
  for (const nested of issue.errors.flat()) {
    if (nested.path[0] === "set") return nested.path.join(".") + ": " + nested.message;
  }
}

// A link missing `url` fails the Block branch on that field and the Code Translation
// branch on `type`. MCP prints only this union issue, so `blocks.9` becomes
// "Invalid input" unless the matching branch's field issues replace it.
type UnionIssue = {
  code?: string;
  path?: PropertyKey[];
  note?: string;
  message?: string;
  errors?: UnionIssue[][];
};
function typeMismatch(issue: UnionIssue) {
  return issue.path?.[0] === "type" || issue.note === "No matching discriminator";
}
function matchedUnionBranch(issue: UnionIssue) {
  if (issue.code !== "invalid_union" || !issue.errors?.length) return;
  const matched = issue.errors.filter(
    (branch) => branch.length > 0 && branch.every((item) => !typeMismatch(item)),
  );
  const [only] = matched;
  if (!only || matched.length !== 1) return;
  return only.map((item) => ({ ...item, path: [...(item.path ?? [])] }));
}
function surfaceMatchedUnionBranch<T extends z.ZodType>(schema: T): T {
  type Parse = (
    payload: { value: unknown; issues: UnionIssue[] },
    ctx: unknown,
  ) => { issues: UnionIssue[] } | Promise<{ issues: UnionIssue[] }>;
  const internals = schema._zod as unknown as { parse: Parse; run: Parse };
  const parse = internals.parse;
  const wrapped: Parse = (payload, ctx) => {
    const finish = (parsed: { issues: UnionIssue[] }) => {
      const issues: UnionIssue[] = [];
      for (const issue of parsed.issues) {
        const branch = matchedUnionBranch(issue);
        if (branch) issues.push(...branch);
        else issues.push(issue);
      }
      parsed.issues = issues;
      return parsed;
    };
    const parsed = parse(payload, ctx);
    return parsed instanceof Promise ? parsed.then(finish) : finish(parsed);
  };
  internals.parse = wrapped;
  // A union without checks snapshots `parse` into `run` during construction.
  if (internals.run === parse) internals.run = wrapped;
  return schema;
}

export const BlockUpdatePayload = surfaceMatchedUnionBranch(
  z.union(
    [
      BlockPayload,
      z
        .strictObject({
          ...CodeTranslationFields.shape,
          type: z.literal("code"),
          id: id.optional(),
          title: shortTitle,
          language: codeLanguage.optional(),
          code: sourceCode.optional(),
          entry: codePath.optional(),
          runnable: z.boolean().optional(),
          runtime: runtimeId.optional(),
          mode: codeBlockMode.optional(),
          prediction,
          explanation: markdown.optional(),
        })
        .check(noteErrors)
        .superRefine(validateNotes)
        .refine(
          (block) => !(block.code || block.notes) || !(block.files || block.entry),
          "A Code Block group takes code and notes inside files only.",
        )
        .describe(
          "Code Block Translation only. Omit the program or repeat any of its fields unchanged. Omit expectedOutput.",
        ),
    ],
    { error: blockUnionError },
  ),
);
export const BlockInput = BlockPayload.superRefine(validateQuiz);
export type BlockInput = z.infer<typeof BlockInput>;
// An existing Translation must stay readable and patchable while its author repairs legacy text.
// A variant falling back to the original can coincide with a translated prompt.
export const ReadableBlock = lessonBlock(id, questionPayload.safeExtend({ options: quizOptions }));
export const Block = lessonBlock(
  id,
  authoredQuestion.safeExtend({ options: quizOptions }),
).superRefine(validateQuiz);
export type Block = z.infer<typeof Block>;

const uniqueBlockIds = "Block ids must be unique within a Lesson";
function uniqueIds(blocks: { id?: string }[]) {
  const ids = blocks.flatMap((block) => (block.id === undefined ? [] : [block.id]));
  return new Set(ids).size === ids.length;
}
const termName = z.string().trim().min(1).max(80);
export const TermText = z.strictObject({
  term: termName,
  aliases: z.array(termName).max(8).optional(),
  definition: z.string().trim().min(1).max(400),
});
export const LessonTerm = TermText.extend({ id });
export type LessonTerm = z.infer<typeof LessonTerm>;
export function normalizedTerm(name: string) {
  return name.normalize("NFC").toLowerCase();
}
function uniqueTermNames(terms: { term: string }[]) {
  return new Set(terms.map(({ term }) => normalizedTerm(term))).size === terms.length;
}
export const LessonTermInputs = z
  .array(LessonTerm.partial({ id: true }))
  .max(20)
  .refine(uniqueIds, "Term ids must be unique within a Lesson")
  .refine(uniqueTermNames, "Term names must be unique within a Lesson");
export type LessonTermInputs = z.infer<typeof LessonTermInputs>;
export const LessonTerms = z
  .array(LessonTerm)
  .max(20)
  .refine(uniqueIds, "Term ids must be unique within a Lesson")
  .refine(uniqueTermNames, "Term names must be unique within a Lesson");
export type LessonTerms = z.infer<typeof LessonTerms>;

export function prepareLessonTerms(input: unknown, previous: LessonTerms = []): LessonTerms {
  const byName = new Map(previous.map((term) => [normalizedTerm(term.term), term.id]));
  const terms = LessonTermInputs.parse(input).map((term) => {
    const existing = byName.get(normalizedTerm(term.term));
    if (existing && term.id && existing !== term.id)
      throw new RangeError(`Term ${term.term} already has immutable id "${existing}"`);
    return { ...term, id: term.id ?? existing };
  });
  return LessonTerms.parse(assignContentIds(terms));
}
export const LessonBlockPayloads = z.array(BlockPayload).max(200).refine(uniqueIds, uniqueBlockIds);
export const LessonBlockUpdates = z
  .array(BlockUpdatePayload)
  .max(200)
  .refine(uniqueIds, uniqueBlockIds);
export const LessonBlockInputs = z.array(BlockInput).max(200).refine(uniqueIds, uniqueBlockIds);
export const LessonBlocks = z.array(Block).max(200).refine(uniqueIds, uniqueBlockIds);
export type LessonBlocks = z.infer<typeof LessonBlocks>;

export function parseLessonWrite<T extends z.ZodType>(
  schema: T,
  input: unknown,
  lessonId = "(new)",
  blockId?: string,
): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  for (const issue of result.error.issues) {
    if (issue.code === "custom" && issue.params?.patchPath) {
      const fallback =
        typeof issue.path[0] === "number" ? `blocks[${issue.path[0]}] (new)` : "(new)";
      throw quizWriteError(
        lessonId,
        blockId ?? issue.params.blockId ?? fallback,
        issue.params.patchPath,
        issue.message,
        issue.params.questionIndex,
        issue.params.optionIndex,
      );
    }
    // Source can be omitted at the transport boundary. Only the write knows
    // whether this is an original and can explain why it needs complete source.
    if (issue.path.at(-1) === "code") {
      const [index] = issue.path;
      const block: unknown =
        Array.isArray(input) && typeof index === "number" ? input[index] : input;
      if (block && typeof block === "object" && "type" in block && block.type === "code") {
        const path = (typeof index === "number" ? "blocks." : "") + issue.path.join(".");
        throw new RangeError(`Original Code Block at ${path}: ${issue.message}`);
      }
    }
  }
  throw result.error;
}

function assignContentIds<T extends { id?: string }>(
  entries: readonly T[],
): (T & { id: string })[] {
  const used = new Set(entries.map((entry) => entry.id));
  return entries.map((entry) => {
    if (entry.id !== undefined) return { ...entry, id: entry.id };
    let next = globalThis.crypto.randomUUID();
    while (used.has(next)) next = globalThis.crypto.randomUUID();
    used.add(next);
    return { ...entry, id: next };
  });
}

export { assignContentIds as assignBlockIds };

export function prepareLessonBlocks(blocks: unknown, lessonId?: string): LessonBlocks {
  return LessonBlocks.parse(
    assignContentIds(parseLessonWrite(LessonBlockInputs, blocks, lessonId)),
  );
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export const TrackSlug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

function lookup(slug: z.ZodString) {
  return z
    .strictObject({ id: z.guid().optional(), slug: slug.optional() })
    .refine(
      (ref) => (ref.id !== undefined) !== (ref.slug !== undefined),
      "Supply exactly one id or slug",
    );
}
export const TrackLookup = lookup(TrackSlug);
export const TopicLookup = lookup(TopicSlug);
