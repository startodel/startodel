import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { z } from "zod";
import { studyOrder } from "./study-order.ts";
import type { Lesson, Topic, TopicEdge, Track } from "./index.ts";
import {
  BlockId,
  LessonTerm,
  type Block,
  type ExerciseV2Input,
  type MigratedExercise,
} from "./content.ts";

export function canonicalHash(content: object) {
  const json = JSON.stringify(content, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, (value as Record<string, unknown>)[key]]),
        )
      : value,
  );
  return bytesToHex(sha256(utf8ToBytes(json)));
}

export function blockHash({ id: _id, ...content }: Block | ExerciseV2Input | MigratedExercise) {
  if (content.type === "quiz") {
    // A storage migration alone must preserve an existing Block Audit.
    return canonicalHash({
      ...content,
      questions: content.questions?.map((q) => ({
        ...q,
        options: q.options?.map((option) => (option.feedback === undefined ? option.text : option)),
      })),
    });
  }
  return canonicalHash(content);
}

// Key only what the Runner executes or compares, not the surrounding walkthrough.
export function codeOutputVerificationHash({
  language,
  runtime,
  entry,
  code,
  files,
  expectedOutput,
}: Extract<Block, { type: "code" }>) {
  return canonicalHash({
    language,
    runtime,
    entry,
    code,
    files: files?.map(({ path, code }) => ({ path, code })),
    expectedOutput,
  });
}

export const EXERCISE_VALIDATOR_VERSION = 3;

export function exerciseVerificationHash(body: ExerciseV2Input | MigratedExercise) {
  const { id: _id, ...content } = body;
  return canonicalHash({ validatorVersion: EXERCISE_VALIDATOR_VERSION, body: content });
}

/** Owner-only inputs in ID order. Keep these out of the member Track Graph. */
export interface ExternalPrerequisites {
  topics: Pick<Topic, "id" | "slug" | "revision">[];
  edges: Pick<TopicEdge, "fromTopicId" | "toTopicId">[];
  versions: (Pick<Lesson, "id" | "topicId" | "position" | "revision"> & { hasBlocks: boolean })[];
}

export const subjectHash = {
  track: ({ title, description, audience }: Pick<Track, "title" | "description" | "audience">) => {
    if (audience?.trim()) return canonicalHash({ title, description, audience });
    return title.trim() || description?.trim() ? canonicalHash({ title, description }) : null;
  },
  trackFlow: (
    track: Pick<Track, "title" | "description" | "audience">,
    topics: readonly (Pick<Topic, "id" | "slug"> & { flowHash: string })[],
    edges: readonly Pick<TopicEdge, "fromTopicId" | "toTopicId">[],
    exercises: readonly { hash: string; unlockedBy: string[]; relatedLessons: string[] }[] = [],
    external?: ExternalPrerequisites,
  ) => {
    // Keep membership order even when prerequisites force a different study order.
    const slugs = new Map(topics.map((topic) => [topic.id, topic.slug]));
    const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    return canonicalHash({
      textHash: subjectHash.track(track),
      ...(exercises.length && { exercises }),
      ...(external?.topics.length && { external }),
      topics: topics.map(({ slug, flowHash }) => ({ slug, flowHash })),
      edges: edges
        .map(
          ({ fromTopicId, toTopicId }) => [slugs.get(fromTopicId)!, slugs.get(toTopicId)!] as const,
        )
        .sort(([a, b], [c, d]) => compare(a, c) || compare(b, d)),
    });
  },
  topic: ({ title, summary, objectives }: Pick<Topic, "title" | "summary" | "objectives">) => {
    if (objectives.length) return canonicalHash({ title, summary, objectives });
    return summary?.trim() ? canonicalHash({ title, summary }) : null;
  },
  topicFlow: (
    { title, summary, objectives }: Pick<Topic, "title" | "summary" | "objectives">,
    lessons: readonly Pick<Lesson, "title" | "summary" | "blocks">[],
  ) =>
    canonicalHash({
      title,
      summary,
      objectives,
      lessons: lessons.map((lesson) => ({
        // A draft without Blocks still has a title and a place in the sequence.
        title: lesson.title,
        summaryHash: subjectHash.lesson(lesson),
        flowHash: subjectHash.flow(lesson),
      })),
    }),
  lesson: ({ summary }: { summary: string | null }) =>
    summary?.trim() ? canonicalHash({ summary }) : null,
  flow: ({ title, blocks }: { title: string; blocks: Block[] }) =>
    blocks.length ? canonicalHash({ title, blocks: blocks.map(blockHash) }) : null,
  term: ({ term, aliases, definition }: Omit<LessonTerm, "id">) =>
    canonicalHash({ term, aliases: aliases?.toSorted(), definition }),
};

/** All Topics and edges are in membership / endpoint order, including for a paged read. */
export function lessonRubricContext(
  track: Pick<
    Track,
    "id" | "revision" | "language" | "title" | "description" | "audience" | "sources"
  >,
  topics: readonly (Pick<
    Topic,
    "id" | "slug" | "title" | "revision" | "language" | "summary" | "objectives"
  > & { position: number })[],
  edges: readonly Pick<TopicEdge, "fromTopicId" | "toTopicId">[],
  versions: readonly Pick<Lesson, "id" | "topicId" | "position" | "revision">[],
  external?: ExternalPrerequisites,
) {
  // Each prefix covers the original revisions taught before this Lesson, even
  // when its prerequisites are on other pages. Independent branches stay separate.
  const ancestors = new Map(external?.topics.map((topic) => [topic.id, topic]));
  const route = [...edges, ...(external?.edges ?? [])];
  const byTopic = Map.groupBy([...versions, ...(external?.versions ?? [])], (row) => row.topicId);
  const incoming = Map.groupBy(route, (edge) => edge.toTopicId);
  const taught = new Map<string, string>();
  const before = new Map<string, string>();
  const order = studyOrder(
    [...topics, ...ancestors.values()],
    route.map((edge) => ({ from: edge.fromTopicId, to: edge.toTopicId })),
  );
  for (const topic of order) {
    const parents = incoming.get(topic.id) ?? [];
    let prefix = canonicalHash(parents.map((edge) => taught.get(edge.fromTopicId)));
    // Distinguish even two empty external Topics. Only descendants inherit
    // this dependency, including routes that leave and re-enter the Track.
    const ancestor = ancestors.get(topic.id);
    if (ancestor) prefix = canonicalHash({ ancestor, parents, prefix });
    const members = byTopic.get(topic.id) ?? [];
    members.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    for (const { id, position, revision } of members) {
      before.set(id, prefix);
      prefix = canonicalHash({ prefix, id, position, revision });
    }
    taught.set(topic.id, prefix);
  }
  const context = canonicalHash({
    trackId: track.id,
    revision: track.revision,
    language: track.language,
    text: subjectHash.track(track),
    sources: track.sources,
    topics: topics.map(
      ({ id, slug, position, revision, language, title, summary, objectives }) => ({
        id,
        slug,
        position,
        revision,
        language,
        title,
        summary,
        objectives,
      }),
    ),
    edges: edges.map(({ fromTopicId, toTopicId }) => [fromTopicId, toTopicId]),
  });
  return {
    // The whole-Track snapshot also covers routes into Topics without Lessons.
    context: ancestors.size ? canonicalHash({ context, external }) : context,
    // Flow omits IDs and Terms. Include both and the revision so an edit followed
    // by a revert cannot silently attach a grade to a different inspection.
    hash(lesson: Omit<Lesson, "userId">) {
      return canonicalHash({
        context,
        lessonId: lesson.id,
        prerequisites: before.get(lesson.id),
        revision: lesson.revision,
        topicId: lesson.topicId,
        position: lesson.position,
        language: lesson.language,
        title: lesson.title,
        summary: lesson.summary,
        terms: lesson.terms,
        flow: subjectHash.flow(lesson),
        blockIds: lesson.blocks.map((block) => block.id),
      });
    },
  };
}

const rubricScore = z.int().min(1).max(5);
const rubricScores = z.strictObject({
  accuracy: rubricScore,
  clarity: rubricScore,
  practice: rubricScore,
  pacing: rubricScore,
  style: rubricScore,
});
export const AuditRubric = rubricScores.extend({
  comment: z.string().max(2000).optional(),
});
export type AuditRubric = z.infer<typeof AuditRubric>;

export const rubricAxes = rubricScores.keyof().options;
export type RubricAxis = (typeof rubricAxes)[number];
const evidenceText = z.string().trim().min(1).max(500);
const citation = z.strictObject({
  blockId: BlockId,
  nextBlockId: BlockId.optional(),
});
const finding = citation.extend({
  comment: z
    .string()
    .trim()
    .min(1)
    .max(240)
    .describe("One observation at this Block or transition that justifies this axis score."),
  correction: evidenceText
    .optional()
    .describe("Required below 4. The concrete edit needed to close the gap."),
});
export const LessonRubric = rubricScores
  .extend({
    evidence: citation.extend({
      distinction: evidenceText.describe(
        "The distinction the learner should be able to apply, or the missing bridge.",
      ),
      changedCase: evidenceText.describe(
        "A changed case and the reasoning or result the learner should reach.",
      ),
    }),
    findings: z.strictObject({
      accuracy: finding,
      clarity: finding,
      practice: finding,
      pacing: finding,
      style: finding,
    }),
  })
  .superRefine((rubric, ctx) => {
    const reasons = new Set<string>();
    for (const axis of rubricAxes) {
      const { comment, correction } = rubric.findings[axis];
      const reason = comment.toLowerCase().replace(/\s+/g, " ");
      if (reasons.has(reason))
        ctx.addIssue({
          code: "custom",
          path: ["findings", axis, "comment"],
          message: "Give a distinct justification for this axis.",
        });
      reasons.add(reason);
      if (rubric[axis] < 4 && !correction)
        ctx.addIssue({
          code: "custom",
          path: ["findings", axis, "correction"],
          message: "Scores below 4 require a concrete correction.",
        });
    }
  });
export type LessonRubric = z.infer<typeof LessonRubric>;
const rubricHash = z.string().regex(/^[0-9a-f]{64}$/);
export const LessonRubricEntry = z.strictObject({
  lessonId: z.guid().toLowerCase(),
  revision: z.int().positive(),
  hash: rubricHash,
  rubric: LessonRubric,
});
export type LessonRubricEntry = z.infer<typeof LessonRubricEntry>;
export const LessonRubricBatch = z.array(LessonRubricEntry).min(1).max(25);

const inspected = z.strictObject({
  runId: z.guid(),
  recordedAt: z.string(),
  revision: z.int().positive(),
  hash: rubricHash,
});
// Only a current inspection carries scores. A stale inspection is provenance, never a fallback.
export const LessonRubricResult = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("missing"), currentHash: rubricHash }),
  inspected.extend({ status: z.literal("stale"), currentHash: rubricHash }),
  LessonRubric.safeExtend({
    ...inspected.shape,
    status: z.literal("current"),
    currentHash: rubricHash,
    weakAxes: z.array(rubricScores.keyof()),
  }),
]);
export type LessonRubricResult = z.infer<typeof LessonRubricResult>;

const count = z.int().nonnegative();
export const LessonRubricSummary = z.strictObject({
  counts: z.strictObject({ current: count, missing: count, stale: count }),
  axes: z.array(
    z.strictObject({
      axis: rubricScores.keyof(),
      minimum: rubricScore.nullable(),
      mean: z.number().nullable(),
      belowFour: count,
    }),
  ),
  weakest: z
    .array(
      z.strictObject({
        lessonId: z.guid(),
        minimum: rubricScore,
        axes: z.array(rubricScores.keyof()),
      }),
    )
    .max(5),
});
export type LessonRubricSummary = z.infer<typeof LessonRubricSummary>;

export function summarizeLessonRubrics(
  lessons: { id: string; rubric: LessonRubricResult }[],
): LessonRubricSummary {
  const counts = { current: 0, missing: 0, stale: 0 };
  const current = lessons.flatMap(({ id, rubric }) => {
    counts[rubric.status]++;
    if (rubric.status !== "current") return [];
    const scores = rubricAxes.map((axis) => rubric[axis]);
    const minimum = Math.min(...scores);
    return [{ lessonId: id, minimum, scores: rubric, total: scores.reduce((a, b) => a + b, 0) }];
  });
  const axes = rubricAxes.map((axis) => {
    const scores = current.map((row) => row.scores[axis]);
    return {
      axis,
      minimum: scores.length ? Math.min(...scores) : null,
      mean: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
      belowFour: scores.filter((score) => score < 4).length,
    };
  });
  const weakest = current
    .filter((row) => row.minimum < 4)
    .sort((a, b) => a.minimum - b.minimum || a.total - b.total)
    .slice(0, 5)
    .map(({ lessonId, minimum, scores }) => ({
      lessonId,
      minimum,
      axes: rubricAxes.filter((axis) => scores[axis] === minimum),
    }));
  return { counts, axes, weakest };
}

const category = z.enum(["facts", "code", "fluff", "gaps", "clarity"]);
const comment = z.string().trim().min(1);
function auditEntry<const T extends z.ZodRawShape>(target: T) {
  const entry = z.strictObject({ ...target, hash: z.string().regex(/^[0-9a-f]{64}$/) });
  return z.discriminatedUnion("level", [
    entry.extend({
      level: z.literal("green"),
      category: category.optional(),
      comment: comment.optional(),
    }),
    entry.extend({ level: z.enum(["yellow", "red"]), category, comment }),
  ]);
}
export const BlockAudit = z.union([
  auditEntry({ lessonId: z.guid(), blockId: z.string().min(1) }),
  auditEntry({ exerciseId: z.guid().toLowerCase() }),
]);
export type BlockAudit = z.infer<typeof BlockAudit>;

const targetId = z.guid().toLowerCase();
export const SubjectAudit = z.discriminatedUnion("kind", [
  auditEntry({ kind: z.literal("track_text"), trackId: targetId }),
  auditEntry({ kind: z.literal("track_flow"), trackId: targetId }),
  auditEntry({ kind: z.literal("topic_summary"), topicId: targetId }),
  auditEntry({ kind: z.literal("topic_flow"), topicId: targetId }),
  auditEntry({ kind: z.literal("lesson_summary"), lessonId: targetId }),
  auditEntry({ kind: z.literal("lesson_flow"), lessonId: targetId }),
  auditEntry({ kind: z.literal("lesson_term"), lessonId: targetId, termId: LessonTerm.shape.id }),
]);
export type SubjectAudit = z.infer<typeof SubjectAudit>;

type BlockStatus = { blockId: string; level: BlockAudit["level"] | "unchecked" };
type ExerciseStatus = { exerciseId: string; level: BlockStatus["level"] };
export function inviteAuditIssues(
  lessons: { id: string; blocks: BlockStatus[] }[],
  exercises: ExerciseStatus[] = [],
) {
  return [
    ...lessons.flatMap((lesson) =>
      lesson.blocks
        .filter((block) => block.level !== "green")
        .map(({ blockId, level }) => ({ lessonId: lesson.id, blockId, level })),
    ),
    ...exercises
      .filter((e) => e.level !== "green")
      .map(({ exerciseId, level }) => ({ exerciseId, level })),
  ];
}

export class InviteAuditError extends RangeError {
  readonly blocks: ReturnType<typeof inviteAuditIssues>;

  constructor(blocks: ReturnType<typeof inviteAuditIssues>) {
    super(
      blocks.length
        ? blocks
            .map((b) =>
              "exerciseId" in b
                ? `Exercise ${b.exerciseId}: ${b.level}`
                : `Lesson ${b.lessonId}, Block ${b.blockId}: ${b.level}`,
            )
            .join("\n")
        : "An Invite Track needs at least one Lesson.",
    );
    this.blocks = blocks;
  }
}
