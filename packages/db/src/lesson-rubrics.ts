import {
  canonicalHash,
  LessonRubricBatch,
  lessonRubricContext,
  rubricAxes,
  type ExternalPrerequisites,
  type LessonRubricEntry,
  type LessonRubricResult,
} from "@startodel/core";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { originalExerciseRevision } from "./exercise-translation.ts";
import { externalPrerequisites } from "./external-prerequisites.ts";
import { edgesFor } from "./catalog.ts";
import { lessons, lessonRubrics, topics, trackExercises, trackTopics } from "./schema.ts";
import { auditTopics, auditTrackText, lockAuditContext, memberLessons } from "./subject-audits.ts";
import { trackTopicOrder } from "./track-order.ts";

// Deduct edits confined to a Translation. The zero default keeps pre-migration
// snapshots valid. Body, link and position changes (including shifted siblings)
// advance the original revision even if later undone.
export async function auditSnapshot(
  db: Connection,
  ownerId: string,
  trackId: string,
  context: string,
  hashes: string[],
) {
  const exercises = await db
    .select({
      id: trackExercises.id,
      position: trackExercises.position,
      revision: originalExerciseRevision,
    })
    .from(trackExercises)
    .where(and(eq(trackExercises.userId, ownerId), eq(trackExercises.trackId, trackId)))
    .orderBy(trackExercises.position);
  return canonicalHash({ context, lessons: hashes, exercises });
}

// A paged inspection needs the sequence without loading other pages' Blocks.
export function rubricVersions(db: Connection, ownerId: string, trackId: string) {
  return db
    .select({
      id: lessons.id,
      revision: lessons.revision,
      topicId: lessons.topicId,
      position: lessons.position,
    })
    .from(trackTopics)
    .innerJoin(lessons, and(eq(lessons.userId, ownerId), eq(lessons.topicId, trackTopics.topicId)))
    .where(and(eq(trackTopics.userId, ownerId), eq(trackTopics.trackId, trackId)))
    .orderBy(lessons.id);
}

export async function loadRubricContent(
  db: Connection,
  ownerId: string,
  trackId: string,
  external?: ExternalPrerequisites,
) {
  const [track] = await auditTrackText(db, ownerId, trackId);
  if (!track) return;
  const topicRows = await auditTopics(db, ownerId, track.id).orderBy(trackTopicOrder);
  const edges = await edgesFor(
    db,
    ownerId,
    topicRows.map((t) => t.id),
  );
  const rows = await memberLessons(db, ownerId, track.id).orderBy(
    trackTopics.position,
    lessons.position,
    lessons.id,
  );
  const route = external ?? (await externalPrerequisites(db, ownerId, track.id));
  const versions = lessonRubricContext(track, topicRows, edges, rows, route);
  const hashes = rows.map((row) => versions.hash(row));
  return { track, topicRows, edges, rows, hashes, context: versions.context, external: route };
}

export async function readLessonRubrics(
  db: Connection,
  ownerId: string,
  trackId: string,
  rows: { id: string; revision: number }[],
  hashes: string[],
): Promise<LessonRubricResult[]> {
  const a = lessonRubrics;
  const latest = await db
    .selectDistinctOn([a.lessonId])
    .from(a)
    .where(
      and(
        eq(a.ownerId, ownerId),
        eq(a.trackId, trackId),
        inArray(
          a.lessonId,
          rows.map((row) => row.id),
        ),
      ),
    )
    .orderBy(a.lessonId, desc(a.createdAt), desc(a.id));
  const byLesson = new Map(latest.map((row) => [row.lessonId, row]));
  return rows.map(({ id, revision }, index) => {
    const currentHash = hashes[index]!;
    const last = byLesson.get(id);
    if (!last) return { status: "missing", currentHash };
    const inspected = {
      currentHash,
      runId: last.runId,
      recordedAt: last.createdAt.toISOString(),
      revision: last.revision,
      hash: last.contentHash,
    };
    return last.revision === revision && last.contentHash === currentHash
      ? {
          ...last.rubric,
          ...inspected,
          status: "current",
          weakAxes: rubricAxes.filter((axis) => last.rubric[axis] < 4),
        }
      : { ...inspected, status: "stale" };
  });
}

export function recordLessonRubrics(
  db: Connection,
  ownerId: string,
  runId: string,
  input: LessonRubricEntry[],
) {
  return db.transaction(async (tx) => {
    const context = await lockAuditContext(tx, ownerId, runId, "update");
    if (!context) return;
    const { track } = context;
    const trackId = track.id;
    const entries = LessonRubricBatch.parse(input);
    const external = await externalPrerequisites(tx, ownerId, trackId, true);
    const locked = auditTopics(tx, ownerId, trackId)
      .orderBy(topics.id)
      .for("update")
      .as("locked_topics");
    const topicRows = await tx.select().from(locked).orderBy(locked.position, locked.slug);
    const edges = await edgesFor(
      tx,
      ownerId,
      topicRows.map((t) => t.id),
    ).for("share");
    const sequence = await rubricVersions(tx, ownerId, trackId).for("share", { of: lessons });
    const versions = lessonRubricContext(track, topicRows, edges, sequence, external);
    const rows = await memberLessons(
      tx,
      ownerId,
      trackId,
      entries.map((e) => e.lessonId),
    );
    const byLesson = new Map(rows.map((row) => [row.id, row]));
    for (const [index, entry] of entries.entries()) {
      const lesson = byLesson.get(entry.lessonId);
      const target = `rubrics[${index}] lessonId ${entry.lessonId}`;
      if (!lesson) throw new RangeError(`${target} was not found on this Track.`);
      if (!lesson.blocks.length) throw new RangeError(`${target} has no Blocks to inspect.`);
      if (lesson.revision !== entry.revision || versions.hash(lesson) !== entry.hash)
        throw new RangeError(
          `${target} revision or rubric hash changed. Read the original Lesson and inspect it again.`,
        );
      for (const [axis, finding] of Object.entries({
        evidence: entry.rubric.evidence,
        ...entry.rubric.findings,
      })) {
        const pos = lesson.blocks.findIndex((b) => b.id === finding.blockId);
        if (pos < 0 || (finding.nextBlockId && lesson.blocks[pos + 1]?.id !== finding.nextBlockId))
          throw new RangeError(
            `${target} needs an existing Block or adjacent Block pair for ${axis}.`,
          );
      }
    }
    const saved = await tx
      .insert(lessonRubrics)
      .values(
        entries.map(({ hash, ...entry }) => ({
          ...entry,
          contentHash: hash,
          ownerId,
          trackId,
          runId,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: lessonRubrics.id });
    if (saved.length !== entries.length)
      throw new RangeError("A Lesson can be graded only once per Audit Run");
    return { recorded: saved.length };
  });
}
