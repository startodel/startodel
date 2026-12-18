import { blockHash } from "@startodel/core";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  trackExerciseAudits as audits,
  trackExerciseLessons as links,
  trackExercises as exercises,
} from "./schema.ts";

export function exerciseRows(db: Connection, ownerId: string, trackId: string, ids?: string[]) {
  return db
    .select({ id: exercises.id, position: exercises.position, body: exercises.body })
    .from(exercises)
    .where(
      and(
        eq(exercises.userId, ownerId),
        eq(exercises.trackId, trackId),
        ids && inArray(exercises.id, ids),
      ),
    )
    .orderBy(exercises.position);
}

export async function latestExerciseAudits(
  db: Connection,
  ownerId: string,
  trackId: string,
  ids?: string[],
) {
  const rows = await db
    .selectDistinctOn([audits.exerciseId], {
      id: audits.exerciseId,
      hash: audits.blockHash,
      level: audits.level,
      category: audits.category,
      comment: audits.comment,
    })
    .from(audits)
    .where(
      and(
        eq(audits.ownerId, ownerId),
        eq(audits.trackId, trackId),
        ids && inArray(audits.exerciseId, ids),
      ),
    )
    .orderBy(audits.exerciseId, desc(audits.createdAt), desc(audits.id));
  return new Map(rows.map((row) => [row.id, row]));
}

export function exerciseVerdict(
  row: Pick<typeof exercises.$inferSelect, "id" | "body">,
  latest: Awaited<ReturnType<typeof latestExerciseAudits>>,
) {
  const hash = blockHash(row.body);
  const previous = latest.get(row.id);
  return {
    hash,
    level: previous?.hash === hash ? previous.level : ("unchecked" as const),
    category: previous?.category ?? null,
    comment: previous?.comment ?? null,
  };
}

export async function exerciseFindings(db: Connection, ownerId: string, trackId: string) {
  const [rows, latest] = await Promise.all([
    exerciseRows(db, ownerId, trackId),
    latestExerciseAudits(db, ownerId, trackId),
  ]);
  return rows.map((row) => ({
    exerciseId: row.id,
    position: row.position,
    title: row.body.title ?? row.body.statement.goal,
    ...exerciseVerdict(row, latest),
  }));
}

export async function exerciseSequence(
  db: Connection,
  ownerId: string,
  trackId: string,
  lock = false,
) {
  const ids = (kind: typeof links.$inferSelect.kind) => sql<string[]>`array(
    select ${links.lessonId} from ${links}
    where ${links.userId} = ${ownerId} and ${links.exerciseId} = ${exercises.id} and ${links.kind} = ${kind}
    order by ${links.position})`;
  const query = db
    .select({
      body: exercises.body,
      unlockedBy: ids("unlockedBy"),
      relatedLessons: ids("relatedLessons"),
    })
    .from(exercises)
    .where(and(eq(exercises.userId, ownerId), eq(exercises.trackId, trackId)))
    .orderBy(exercises.position);
  const rows = await (lock ? query.for("share") : query);
  return rows.map(({ body, ...links }) => ({ hash: blockHash(body), ...links }));
}
