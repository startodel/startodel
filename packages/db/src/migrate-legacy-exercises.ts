import { blockHash, mapLegacyExercise, type MigratedExercise } from "@startodel/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId, type Transaction } from "./owned.ts";
import {
  lessons,
  lessonTranslations,
  topics,
  trackExercises,
  trackExerciseLessons,
  trackExerciseSources as sources,
  trackExerciseTranslations,
  tracks,
  trackTopics,
} from "./schema.ts";
import { recordSolves, sourceAttempts } from "./track-exercise-practice.ts";
import { saveLessonTranslation } from "./translations.ts";

type Lesson = Pick<
  typeof lessons.$inferSelect,
  "id" | "userId" | "topicId" | "revision" | "blocks"
>;
type Destination = { trackId: string; trackTitle: string; position: number };
type Conversion = { blockId: string; destinations: Destination[]; body: MigratedExercise };

// Lock the whole source set before taking any destination lock. Topic row locks
// block new memberships via the FK; lock existing memberships against removals.
// The Lesson rows returned by FOR UPDATE already include any edits we waited for.
async function readSources(tx: Transaction, dryRun: boolean) {
  const query = tx
    .select({
      id: lessons.id,
      userId: lessons.userId,
      topicId: lessons.topicId,
      revision: lessons.revision,
      blocks: lessons.blocks,
    })
    .from(lessons)
    .where(sql`exists (select 1 from jsonb_array_elements(${lessons.blocks}) b
      where b->>'type' = 'exercise' and (b ? 'prompt' or (${dryRun} and b ? 'statement')))`)
    .orderBy(lessons.userId, lessons.id);
  if (dryRun) return query;
  const rows = await query.for("update");
  const topicIds = [...new Set(rows.map(({ topicId }) => topicId))];
  if (topicIds.length) {
    await tx
      .select({ id: topics.id })
      .from(topics)
      .where(inArray(topics.id, topicIds))
      .orderBy(topics.userId, topics.id)
      .for("update");
    await tx
      .select({ id: tracks.id })
      .from(tracks)
      .innerJoin(
        trackTopics,
        and(eq(trackTopics.userId, tracks.userId), eq(trackTopics.trackId, tracks.id)),
      )
      .where(inArray(trackTopics.topicId, topicIds))
      .orderBy(tracks.userId, tracks.id, trackTopics.topicId)
      .for("update");
  }
  return rows;
}

// Recount after acquiring all locks, not in the snapshot of the locking query.
// Shared Topics can append to several Tracks; each has its own running position.
async function plan(tx: Transaction, dryRun: boolean) {
  const rows = await readSources(tx, dryRun);
  const position = new Map<string, number>();
  const counts = { write: 0, predict: 0, explain: 0 };
  const remainingV2 = [];
  const blocks = [];
  const writes = [];
  for (const lesson of rows) {
    const { userId, id: lessonId, topicId } = lesson;
    const parents = await tx
      .select({
        trackId: tracks.id,
        trackTitle: tracks.title,
        size: sql<number>`(select count(*)::int from track_exercises e
        where e.user_id=${tracks.userId} and e.track_id=${tracks.id})`,
      })
      .from(tracks)
      .innerJoin(
        trackTopics,
        and(eq(trackTopics.userId, tracks.userId), eq(trackTopics.trackId, tracks.id)),
      )
      .where(and(eq(tracks.userId, userId), eq(trackTopics.topicId, topicId)))
      .orderBy(tracks.id);
    const previous = await tx
      .select({ blockId: sources.blockId })
      .from(sources)
      .where(and(eq(sources.userId, userId), eq(sources.lessonId, lessonId)));
    const conversions: Conversion[] = [];
    for (const block of lesson.blocks) {
      if (block.type !== "exercise") continue;
      const blockId = block.id;
      const source = { userId, lessonId, blockId };
      if (!("prompt" in block)) {
        if ("statement" in block) remainingV2.push(source);
        continue;
      }
      const kind = block.kind ?? "write";
      if (kind === "write" || kind === "predict" || kind === "explain") counts[kind]++;
      const { body, notes } = mapLegacyExercise(block);
      const destinations = parents.map(({ trackId, trackTitle, size }) => ({
        trackId,
        trackTitle,
        position: position.get(trackId) ?? size,
      }));
      if (!parents.length) notes.push("noDestinationTrack");
      const duplicate =
        previous.some((row) => row.blockId === blockId) ||
        lesson.blocks.filter((other) => other.id === blockId).length !== 1;
      if (duplicate) notes.push("duplicateSource");
      const blocked = !body || !parents.length || duplicate;
      blocks.push({ ...source, kind, destinations, body, notes, blocked });
      if (blocked || !body) continue;
      for (const target of destinations) position.set(target.trackId, target.position + 1);
      conversions.push({ blockId, destinations, body });
    }
    if (conversions.length) writes.push({ lesson, conversions });
  }
  return { counts, blocks, remainingV2, writes };
}

async function applyLesson(tx: Transaction, lesson: Lesson, conversions: Conversion[]) {
  const { userId, id: lessonId, topicId } = lesson;
  const translations = await tx
    .select()
    .from(lessonTranslations)
    .where(and(eq(lessonTranslations.userId, userId), eq(lessonTranslations.lessonId, lessonId)))
    .for("update");
  for (const { blockId, body, destinations } of conversions) {
    for (const { trackId, position } of destinations) {
      const [exercise] = await tx
        .insert(trackExercises)
        .values({ userId, trackId, position, body, migration: "legacy" })
        .returning();
      const exerciseId = exercise!.id;
      const link = { userId, trackId, exerciseId, lessonId, topicId, position: 0 };
      await tx.insert(trackExerciseLessons).values([
        { ...link, kind: "unlockedBy" },
        { ...link, kind: "relatedLessons" },
      ]);
      await tx.insert(sources).values({ userId, trackId, exerciseId, lessonId, blockId });
      await recordSolves(
        tx,
        { ...exercise!, owner: userId, hash: blockHash(body) },
        sourceAttempts(userId, lessonId, blockId),
      );
      for (const translation of translations) {
        const text = translation.blocks[blockId];
        if (text?.exercise && text.sourceHash)
          await tx.insert(trackExerciseTranslations).values({
            userId,
            exerciseId,
            language: translation.language,
            exercise: text.exercise,
            sourceHash: text.sourceHash,
          });
      }
    }
  }
  const moved = conversions.map(({ blockId }) => blockId);
  // Remove only the converted ids in SQL, preserving unrelated JSON verbatim.
  const blocks = sql`(select coalesce(jsonb_agg(b order by i), '[]'::jsonb)
    from jsonb_array_elements(${lessons.blocks}) with ordinality as original(b,i)
    where (b->>'id' = any(${sql.param(moved)}::text[])) is not true)`;
  const revision = lesson.revision + 1;
  await tx
    .update(lessons)
    .set({
      blocks,
      revision,
      updatedAt: new Date(),
    })
    .where(ownedId(lessons, userId, lessonId));
  for (const { blocks, language, sourceRevision } of translations) {
    for (const id of moved) delete blocks[id];
    await saveLessonTranslation(
      tx,
      userId,
      lessonId,
      language,
      sourceRevision === lesson.revision ? revision : sourceRevision,
      { blocks },
    );
  }
}

// Not exported by the package or registered on the authenticated Tool surface.
export async function migrateLegacyExercises(db: Connection, mode: "dry-run" | "apply") {
  if (mode !== "dry-run" && mode !== "apply") throw new RangeError("Choose dry-run or apply.");
  return db.transaction(
    async (tx) => {
      const { counts, blocks, remainingV2, writes } = await plan(tx, mode === "dry-run");
      if (mode === "dry-run") return { mode, counts, blocks, remainingV2 };
      const blockers = blocks.filter((block) => block.blocked);
      if (blockers.length) {
        const reasons = [...new Set(blockers.flatMap((block) => block.notes))];
        throw new MigrationBlocked(
          "Migration blocked: " + reasons.join(", ") + ". Review a fresh dry-run.",
        );
      }
      for (const { lesson, conversions } of writes) await applyLesson(tx, lesson, conversions);
      return { mode, counts, lessons: writes.length };
    },
    mode === "dry-run" ? { isolationLevel: "repeatable read", accessMode: "read only" } : undefined,
  );
}

export class MigrationBlocked extends Error {}
