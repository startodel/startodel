import { BlockId, blockHash, TrackExerciseInput } from "@startodel/core";
import { and, count, eq, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId, type Transaction } from "./owned.ts";
import {
  lessons,
  lessonTranslations,
  topics,
  trackExercises,
  trackExerciseSources as sources,
  trackExerciseTranslations,
  tracks,
  trackTopics,
} from "./schema.ts";
import { recordSolves, sourceAttempts } from "./track-exercise-practice.ts";
import { trackExercisesForOwner } from "./track-exercises.ts";
import { saveLessonTranslation } from "./translations.ts";

type Destination = { trackId: string; trackTitle: string; position: number; exerciseId?: string };

async function destinationTracks(
  tx: Transaction,
  userId: string,
  topicId: string,
  dryRun: boolean,
) {
  // Lock in stable order, then count in a fresh snapshot after any concurrent append.
  const membership = and(
    eq(tracks.userId, userId),
    eq(trackTopics.userId, userId),
    eq(trackTopics.topicId, topicId),
  );
  if (!dryRun)
    await tx
      .select({ id: tracks.id })
      .from(tracks)
      .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
      .where(membership)
      .orderBy(tracks.id)
      .for("update");
  return tx
    .select({
      trackId: tracks.id,
      trackTitle: tracks.title,
      position: count(trackExercises.id),
    })
    .from(tracks)
    .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
    .leftJoin(
      trackExercises,
      and(eq(trackExercises.userId, userId), eq(trackExercises.trackId, tracks.id)),
    )
    .where(membership)
    .groupBy(tracks.id)
    .orderBy(tracks.id);
}

export function migrateLessonExercises(
  db: Connection,
  userId: string,
  lessonId: string,
  dryRun: boolean,
) {
  return db.transaction(
    async (tx) => {
      // A Lesson lock excludes edits and submissions. Its Topic lock prevents new memberships.
      const source = tx
        .select({ lesson: lessons })
        .from(lessons)
        .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, lessons.topicId)))
        .where(ownedId(lessons, userId, lessonId));
      const [row] = await (dryRun ? source : source.for("update"));
      if (!row) return;
      const { lesson } = row;
      const parents = await destinationTracks(tx, userId, lesson.topicId, dryRun);
      const migrated = await tx
        .select({ blockId: sources.blockId })
        .from(sources)
        .where(and(eq(sources.userId, userId), eq(sources.lessonId, lesson.id)));
      const translations = dryRun
        ? []
        : await tx
            .select()
            .from(lessonTranslations)
            .where(
              and(
                eq(lessonTranslations.userId, userId),
                eq(lessonTranslations.lessonId, lesson.id),
              ),
            );
      const author = trackExercisesForOwner(tx, userId);
      const conversions: { blockId: string; title: string; destinations: Destination[] }[] = [];
      const skipped: { blockId: string; reason: string; nextTool?: string; message?: string }[] =
        [];
      for (const block of lesson.blocks) {
        if (block.type !== "exercise") continue;
        const { id: blockId, ...body } = block;
        if ("prompt" in block) {
          skipped.push({ blockId, reason: "legacy", nextTool: "draft_exercise_migration" });
          continue;
        }
        const parsed = TrackExerciseInput.shape.body.safeParse(body);
        if (
          !parsed.success ||
          !BlockId.safeParse(blockId).success ||
          blockHash(parsed.data) !== blockHash(block)
        ) {
          skipped.push({
            blockId,
            reason: "validation_failed",
            message: parsed.error?.issues[0]?.message ?? "Invalid Block id or changed Block Hash.",
          });
          continue;
        }
        if (!parents.length) {
          skipped.push({ blockId, reason: "no_destination_track" });
          continue;
        }
        if (migrated.some((source) => source.blockId === blockId)) {
          skipped.push({ blockId, reason: "already_migrated" });
          continue;
        }
        const destinations: Destination[] = parents.map((parent) => ({
          ...parent,
          position: parent.position + conversions.length,
        }));
        conversions.push({
          blockId,
          title: parsed.data.title ?? parsed.data.statement.goal,
          destinations,
        });
        if (dryRun) continue;
        for (const destination of destinations) {
          const { trackId } = destination;
          const exercise = await author.createTrackExercise(trackId, {
            body: parsed.data,
            unlockedBy: [lesson.id],
          });
          if (!exercise)
            throw new RangeError("The destination Track changed. Preview the migration again.");
          const exerciseId = exercise.id;
          destination.exerciseId = exerciseId;
          await tx
            .insert(sources)
            .values({ userId, trackId, exerciseId, lessonId: lesson.id, blockId });
          await recordSolves(
            tx,
            { ...exercise, owner: userId },
            sourceAttempts(userId, lesson.id, blockId),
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
      if (!dryRun && conversions.length) {
        const moved = conversions.map((c) => c.blockId);
        const revision = lesson.revision + 1;
        // Delete only validated IDs. Rewriting the other payloads would also parse
        // skipped Blocks that may no longer satisfy the current Lesson schema.
        const blocks = sql`(select coalesce(jsonb_agg(b order by i), '[]'::jsonb)
          from jsonb_array_elements(${lessons.blocks}) with ordinality as original(b,i)
          where (b->>'id' = any(${sql.param(moved)}::text[])) is not true)`;
        await tx
          .update(lessons)
          .set({ blocks, revision, updatedAt: new Date() })
          .where(ownedId(lessons, userId, lesson.id));
        for (const translation of translations) {
          const { language, sourceRevision, blocks } = translation;
          for (const id of moved) delete blocks[id];
          await saveLessonTranslation(
            tx,
            userId,
            lesson.id,
            language,
            sourceRevision === lesson.revision ? revision : sourceRevision,
            { blocks },
          );
        }
      }
      return { dryRun, lessonId: lesson.id, conversions, skipped };
    },
    dryRun ? { isolationLevel: "repeatable read", accessMode: "read only" } : undefined,
  );
}
