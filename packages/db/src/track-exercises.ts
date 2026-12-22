import {
  completeKeys,
  exerciseTranslations,
  exerciseVersionData,
  localizedExercise,
  ownerBody,
  visibleVersion,
} from "./exercise-translation.ts";
import {
  blockHash,
  TrackExerciseInput,
  TrackExerciseTranslation,
  assertTranslationLanguage,
} from "@startodel/core";
import {
  and,
  between,
  count,
  countDistinct,
  eq,
  getTableColumns,
  gt,
  inArray,
  ne,
  sql,
} from "drizzle-orm";
import {
  latestExerciseAudits,
  exerciseVerdict,
  type ExerciseAuditHash,
} from "./track-exercise-audits.ts";
import { isDeepStrictEqual } from "node:util";
import { checkRevision } from "./content-write.ts";
import type { Connection } from "./index.ts";
import { ownedId, type Transaction } from "./owned.ts";
import {
  exerciseAttempts,
  lessons,
  trackExerciseLessons as links,
  trackExerciseOutcomes,
  trackExercises,
  trackExerciseTranslations,
  tracks,
  trackTopics,
} from "./schema.ts";

const { translationEdits: _translationEdits, ...exerciseColumns } = getTableColumns(trackExercises);

function read(connection: Connection, userId: string) {
  const ids = (kind: typeof links.$inferSelect.kind) =>
    sql<string[]>`coalesce(array_agg(${links.lessonId} order by ${links.position})
      filter (where ${links.kind} = ${kind}), '{}')`;
  return connection
    .select({
      ...exerciseColumns,
      localized: exerciseTranslations,
      unlockedBy: ids("unlockedBy"),
      relatedLessons: ids("relatedLessons"),
    })
    .from(trackExercises)
    .leftJoin(links, and(eq(links.userId, userId), eq(links.exerciseId, trackExercises.id)))
    .groupBy(trackExercises.id)
    .orderBy(trackExercises.position);
}

function withHash(row: Awaited<ReturnType<typeof read>>[number]) {
  return { ...row, ...exerciseVersionData(row.body, row.localized) };
}

function forAuthor({ localized, ...row }: ReturnType<typeof withHash>) {
  const current = new Set(row.translations.map(({ language }) => language));
  return {
    ...row,
    hash: visibleVersion(row),
    body: ownerBody(row.body),
    translations: localized.map(({ language, exercise }) => ({
      language,
      status: current.has(language) ? ("current" as const) : ("stale" as const),
      exercise: ownerBody(exercise),
    })),
  };
}

// Track validation only needs the authoring projection, not audit metadata.
export async function trackExercisesForCheck(db: Connection, userId: string, trackId: string) {
  const rows = await read(db, userId).where(
    and(eq(trackExercises.userId, userId), eq(trackExercises.trackId, trackId)),
  );
  return rows.map((row) => forAuthor(withHash(row)));
}

export function trackExercisesForOwner(
  db: Connection,
  userId: string,
  exerciseAuditHash: ExerciseAuditHash,
) {
  const inTrack = (trackId: string) =>
    and(eq(trackExercises.userId, userId), eq(trackExercises.trackId, trackId));

  async function getTrackExercise(id: string, connection: Connection) {
    const [row] = await read(connection, userId).where(ownedId(trackExercises, userId, id));
    return row && withHash(row);
  }

  // Writers and deletions serialize on the same Track before touching an Exercise.
  async function lockTrack(tx: Transaction, target: { trackId: string } | { exerciseId: string }) {
    const parent =
      "trackId" in target
        ? eq(tracks.id, target.trackId)
        : inArray(
            tracks.id,
            tx
              .select({ id: trackExercises.trackId })
              .from(trackExercises)
              .where(ownedId(trackExercises, userId, target.exerciseId)),
          );
    const [track] = await tx
      .select({
        id: tracks.id,
        language: tracks.language,
      })
      .from(tracks)
      .where(and(eq(tracks.userId, userId), parent))
      .for("update");
    return track;
  }

  function deleteTrackExercise(
    exerciseId: string,
    {
      expectedRevision,
      confirmDeleteAttempts = false,
    }: {
      expectedRevision?: number;
      confirmDeleteAttempts?: boolean;
    } = {},
  ) {
    return db.transaction(async (tx) => {
      // Learner submissions take a shared Track lock. Count only after they commit.
      const track = await lockTrack(tx, { exerciseId });
      if (!track) return;
      const trackId = track.id;
      const target = and(inTrack(trackId), eq(trackExercises.id, exerciseId));
      const [exercise] = await tx
        .select({
          id: trackExercises.id,
          position: trackExercises.position,
          revision: trackExercises.revision,
          title: sql<string>`coalesce(${trackExercises.body}->>'title', ${trackExercises.body}#>>'{statement,goal}')`,
        })
        .from(trackExercises)
        .where(target)
        .for("update");
      if (!exercise) return;
      checkRevision("Track Exercise", exercise, expectedRevision);

      const [attempts] = await tx
        .select({ rows: count(), started: countDistinct(exerciseAttempts.userId) })
        .from(exerciseAttempts)
        .where(
          and(
            eq(exerciseAttempts.trackOwnerId, userId),
            eq(exerciseAttempts.exerciseId, exerciseId),
          ),
        );
      // A reveal can create a solved-with-help outcome even without an Attempt.
      const [outcomes] = await tx
        .select({ rows: count(), solved: countDistinct(trackExerciseOutcomes.userId) })
        .from(trackExerciseOutcomes)
        .where(
          and(
            eq(trackExerciseOutcomes.exerciseOwnerId, userId),
            eq(trackExerciseOutcomes.exerciseId, exerciseId),
          ),
        );
      if (attempts!.rows && (!confirmDeleteAttempts || expectedRevision === undefined)) {
        throw new RangeError(
          `Track Exercise ${exercise.id} (${exercise.title}): ${attempts!.started} started, ${outcomes!.solved} solved (including with help). ` +
            "To keep learner history, use update_track_exercise. To permanently delete this Exercise and all its learners' Attempts and outcomes, " +
            "call delete_track_exercise again with confirmDeleteAttempts: true and expectedRevision from get_track_exercise.",
        );
      }

      await tx.delete(trackExercises).where(target);
      await tx
        .update(trackExercises)
        .set({
          position: sql`${trackExercises.position} - 1`,
          revision: sql`${trackExercises.revision} + 1`,
          updatedAt: new Date(),
        })
        .where(and(inTrack(trackId), gt(trackExercises.position, exercise.position)));
      return {
        exerciseId: exercise.id,
        trackId,
        title: exercise.title,
        position: exercise.position,
        deletedAttempts: attempts!.rows,
        deletedOutcomes: outcomes!.rows,
      };
    });
  }

  function write(
    target: { trackId: string } | { exerciseId: string; expectedRevision?: number },
    patch: Partial<TrackExerciseInput>,
  ) {
    return db.transaction(async (tx) => {
      const track = await lockTrack(tx, target);
      if (!track) return;
      const trackId = track.id;
      const current =
        "exerciseId" in target ? await getTrackExercise(target.exerciseId, tx) : undefined;
      if ("exerciseId" in target) {
        if (!current) return;
        checkRevision("Track Exercise", current, target.expectedRevision);
        const hasKey = (body: typeof current.body) =>
          ("steps" in body ? body.steps : [body]).some(
            (step) => step.kind === "answer" || step.kind === "order",
          );
        if (
          target.expectedRevision === undefined &&
          (patch.translation || (patch.body && (hasKey(current.body) || hasKey(patch.body))))
        ) {
          throw new RangeError(
            "Pass expectedRevision when editing an answer, order or Translation.",
          );
        }
      }
      // Validate placement independently. Never feed an operator body back
      // through the author schema for an edit that does not replace it.
      const placement = TrackExerciseInput.omit({ body: true, translation: true }).parse({
        unlockedBy: patch.unlockedBy ?? current?.unlockedBy,
        relatedLessons: patch.relatedLessons ?? current?.relatedLessons,
        position: patch.position ?? current?.position,
      });
      const { unlockedBy, relatedLessons = unlockedBy } = placement;
      const edited = patch.body && current ? completeKeys(patch.body, current.body) : patch.body;
      const body =
        current?.migration === "legacy" && patch.body === undefined
          ? current.body
          : TrackExerciseInput.shape.body.parse(edited ?? current?.body);
      const ids = new Set([...unlockedBy, ...relatedLessons]);
      const members = await tx
        .select({ id: lessons.id, topicId: lessons.topicId })
        .from(lessons)
        .innerJoin(
          trackTopics,
          and(
            eq(trackTopics.userId, userId),
            eq(trackTopics.trackId, trackId),
            eq(trackTopics.topicId, lessons.topicId),
          ),
        )
        .where(and(eq(lessons.userId, userId), inArray(lessons.id, [...ids])))
        .for("share");
      if (members.length !== ids.size)
        throw new RangeError("Link only distinct Lessons from this Track");
      const topicOf = new Map(members.map(({ id, topicId }) => [id, topicId]));
      const [size] = await tx
        .select({ total: count() })
        .from(trackExercises)
        .where(inTrack(trackId));
      const from = current?.position ?? size!.total;
      const position = placement.position ?? from;
      if (position >= size!.total + (current ? 0 : 1))
        throw new RangeError("Position outside the Track");
      const changes = { updatedAt: new Date(), revision: sql`${trackExercises.revision} + 1` };
      // Migration 0046 defers the unique position check until the move is complete.
      if (from !== position) {
        await tx
          .update(trackExercises)
          .set({
            ...changes,
            position: sql`${trackExercises.position} + ${from < position ? -1 : 1}`,
          })
          .where(
            and(
              inTrack(trackId),
              between(trackExercises.position, Math.min(from, position), Math.max(from, position)),
              current && ne(trackExercises.id, current.id),
            ),
          );
      }
      // Every write advances the public revision. Discount only a Translation
      // that leaves the original body, order and both ordered Lesson lists intact.
      const translationOnly =
        patch.translation &&
        current &&
        !current.migration &&
        from === position &&
        isDeepStrictEqual(unlockedBy, current.unlockedBy) &&
        isDeepStrictEqual(relatedLessons, current.relatedLessons) &&
        (!patch.body || isDeepStrictEqual(body, current.body));
      const [row] = current
        ? await tx
            .update(trackExercises)
            .set({
              ...changes,
              ...(translationOnly && {
                translationEdits: sql`${trackExercises.translationEdits} + 1`,
              }),
              position,
              ...(patch.body !== undefined && { body, migration: null }),
            })
            .where(ownedId(trackExercises, userId, current.id))
            .returning()
        : await tx.insert(trackExercises).values({ userId, trackId, position, body }).returning();
      const exerciseId = row!.id;
      if (patch.translation) {
        if (row!.migration === "legacy")
          throw new RangeError("Replace the legacy body before translating.");
        const { language, exercise } = TrackExerciseTranslation.parse(patch.translation);
        assertTranslationLanguage(track.language, language);
        const previous = current?.translations.find((t) => t.language === language);
        // current.translations only contains rows current for the pre-edit source.
        localizedExercise(
          TrackExerciseInput.shape.body.parse(body),
          exercise,
          current && previous ? { body: current.body, exercise: previous.exercise } : undefined,
        );
        const values = { exercise, sourceHash: blockHash(body), updatedAt: new Date() };
        await tx
          .insert(trackExerciseTranslations)
          .values({ userId, exerciseId, language, ...values })
          .onConflictDoUpdate({
            target: [trackExerciseTranslations.exerciseId, trackExerciseTranslations.language],
            set: values,
            setWhere: eq(trackExerciseTranslations.userId, userId),
          });
      }
      if (current)
        await tx
          .delete(links)
          .where(and(eq(links.userId, userId), eq(links.exerciseId, exerciseId)));
      await tx.insert(links).values(
        (["unlockedBy", "relatedLessons"] as const).flatMap((kind) =>
          (kind === "unlockedBy" ? unlockedBy : relatedLessons).map((lessonId, position) => ({
            userId,
            trackId,
            exerciseId,
            topicId: topicOf.get(lessonId)!,
            lessonId,
            kind,
            position,
          })),
        ),
      );
      return forAuthor((await getTrackExercise(exerciseId, tx))!);
    });
  }

  return {
    deleteTrackExercise,
    async getTrackExercise(id: string) {
      const row = await getTrackExercise(id, db);
      if (!row) return;
      const { hash: auditHash, level: audit } = exerciseVerdict(
        row,
        await latestExerciseAudits(db, userId, row.trackId, [id]),
        exerciseAuditHash,
      );
      return { ...forAuthor(row), auditHash, audit };
    },
    async listTrackExercises(trackId: string) {
      const [track] = await db
        .select({ id: tracks.id })
        .from(tracks)
        .where(ownedId(tracks, userId, trackId));
      if (!track) return;
      const [rows, latest] = await Promise.all([
        read(db, userId).where(inTrack(trackId)),
        latestExerciseAudits(db, userId, trackId),
      ]);
      return rows.map((row) => {
        const { hash: auditHash, level: audit } = exerciseVerdict(row, latest, exerciseAuditHash);
        return { ...forAuthor(withHash(row)), auditHash, audit };
      });
    },
    createTrackExercise(trackId: string, input: TrackExerciseInput) {
      return write({ trackId }, input);
    },
    updateTrackExercise(
      exerciseId: string,
      patch: Partial<TrackExerciseInput>,
      expectedRevision?: number,
    ) {
      return write({ exerciseId, expectedRevision }, patch);
    },
  };
}
