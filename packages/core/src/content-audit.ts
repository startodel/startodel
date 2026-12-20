import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { z } from "zod";
import type { Lesson, Topic, TopicEdge, Track } from "./index.ts";
import { LessonTerm, type Block, type ExerciseV2Input, type MigratedExercise } from "./content.ts";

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
  ) => {
    // Keep membership order even when prerequisites force a different study order.
    const slugs = new Map(topics.map((topic) => [topic.id, topic.slug]));
    const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    return canonicalHash({
      textHash: subjectHash.track(track),
      ...(exercises.length && { exercises }),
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

const rubricScore = z.int().min(1).max(5);
export const AuditRubric = z.strictObject({
  accuracy: rubricScore,
  clarity: rubricScore,
  practice: rubricScore,
  pacing: rubricScore,
  style: rubricScore,
  comment: z.string().max(2000).optional(),
});
export type AuditRubric = z.infer<typeof AuditRubric>;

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
