import { quizTextIssues, quizWriteError } from "./quiz-text.ts";
import { z } from "zod";

function newBlockId() {
  return globalThis.crypto.randomUUID();
}

export const NonemptyText = z.string().regex(/\S/, "Expected nonempty text");

export const TopicSlug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/);
export type TopicSlug = z.infer<typeof TopicSlug>;

const httpUrl = z.url({ protocol: /^https?$/ }).max(4096);
const repo = httpUrl
  .pipe(z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/?$/))
  .refine((value) => new URL(value).pathname.split("/").filter(Boolean).length === 2);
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
export const QuizAnswers = z.array(z.int().nonnegative()).min(1).max(maxQuizQuestions);

const codeLanguage = z.string().min(1).max(100);
export const QuizCode = z.strictObject({ language: codeLanguage, source: markdown });

const quizInlineDescription =
  "Single-line inline text: `code`, **bold**, *italic* or _italic_; put code snippets in `code`.";
const question = z
  .strictObject({
    prompt: z.string().min(1).max(50_000).describe(quizInlineDescription),
    code: QuizCode.optional().describe(
      'Snippet shown between prompt and options, for example {"language":"js","source":"console.log(42)"} for "What will this print?".',
    ),
    options: z.array(z.string().min(1).max(5000)).min(2).max(6).describe(quizInlineDescription),
    correctIndex: z.int().nonnegative(),
    explanation: markdown.optional(),
  })
  .refine((q) => q.correctIndex < q.options.length, {
    path: ["correctIndex"],
    message: "Expected an option index",
  });

function lessonBlock<T extends z.ZodType>(idSchema: T) {
  return z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("theory"), id: idSchema, title: shortTitle, markdown }),
    z.strictObject({
      type: z.literal("code"),
      id: idSchema,
      title: shortTitle,
      language: codeLanguage,
      code: markdown,
      explanation: markdown.optional(),
    }),
    z.strictObject({
      type: z
        .literal("comparison")
        .describe("Compare two versions of one snippet or passage. Use code for a single example."),
      id: idSchema,
      title: shortTitle,
      before: comparisonText,
      after: comparisonText,
      language: NonemptyText.max(100).describe(
        "Use text for prose or a code language for snippets.",
      ),
      labels: z.enum(["before-after", "bad-good"]),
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
    z.strictObject({
      type: z.literal("exercise"),
      kind: z.enum(["write", "predict", "explain"]).optional().meta({
        default: "write",
        description:
          "Use write to implement code, predict to predict output, or explain to reason about behavior. Defaults to write.",
      }),
      id: idSchema,
      title: shortTitle,
      prompt: markdown,
      solution: markdown,
      starterCode: z.string().max(50_000).optional(),
      language: z.string().min(1).max(100).optional(),
      hints: z.array(markdown).max(20).optional(),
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
export const BlockPayload = lessonBlock(id.optional());
export const BlockInput = BlockPayload.superRefine(validateQuiz);
export type BlockInput = z.infer<typeof BlockInput>;
// An existing Translation must stay readable and patchable while its author repairs legacy text.
export const ReadableBlock = lessonBlock(id);
export const Block = ReadableBlock.superRefine(validateQuiz);
export type Block = z.infer<typeof Block>;

const uniqueBlockIds = "Block ids must be unique within a Lesson";
function uniqueIds(blocks: { id?: string }[]) {
  const ids = blocks.flatMap((block) => (block.id === undefined ? [] : [block.id]));
  return new Set(ids).size === ids.length;
}
export const LessonBlockPayloads = z.array(BlockPayload).max(200).refine(uniqueIds, uniqueBlockIds);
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
  }
  throw result.error;
}

export function assignBlockIds<T extends { id?: string }>(
  blocks: readonly T[],
): (T & { id: string })[] {
  const used = new Set<string>();
  return blocks.map((block) => {
    if (block.id !== undefined) {
      used.add(block.id);
      return { ...block, id: block.id };
    }
    let next = newBlockId();
    while (used.has(next)) next = newBlockId();
    used.add(next);
    return { ...block, id: next };
  });
}

export function prepareLessonBlocks(blocks: unknown, lessonId?: string): LessonBlocks {
  return LessonBlocks.parse(assignBlockIds(parseLessonWrite(LessonBlockInputs, blocks, lessonId)));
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
