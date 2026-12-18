import { exerciseAttempts, quizAttempts, tracks } from "./schema.ts";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Database } from "./index.ts";

// Legal evidence is internal. The Owner's id and pin order stay with the Owner: an enrolled
// learner reads the Track without them.
const {
  publishedTermsVersion: _publishedTermsVersion,
  userId: _userId,
  pinOrder: _pinOrder,
  ...trackColumns
} = getTableColumns(tracks);
// The author's choice is private. Read only the active learner's preference
// and ignore it as soon as the Track stops offering that language.
export function workspaceReadingLanguage(userId: string) {
  return sql<string | null>`case when ${tracks.userId} = ${userId} then ${tracks.readingLanguage}
    else (select e.reading_language from enrollments e
      where e.user_id = ${userId} and e.track_id = tracks.id and e.left_at is null
        and e.reading_language = any(tracks.available_languages)) end`;
}

export function workspaceTrackColumns(userId: string) {
  return {
    ...trackColumns,
    readingLanguage: workspaceReadingLanguage(userId),
    userId: sql<string | null>`case when ${tracks.userId} = ${userId} then ${tracks.userId} end`,
    pinOrder: sql<
      number | null
    >`case when ${tracks.userId} = ${userId} then ${tracks.pinOrder} end`,
    enrolled: sql<boolean>`${tracks.userId} <> ${userId}`,
    author: sql<
      string | null
    >`case when ${tracks.userId} <> ${userId} then (select handle from users where id = ${tracks.userId}) end`,
  };
}

/** A row an Owner shares with an enrolled learner never carries the Owner's internal id. */
export function visibleTo<T extends { userId: string }>(viewer: string, row: T) {
  if (row.userId === viewer) return row;
  const { userId: _userId, ...shared } = row;
  return shared;
}

// Keep solution views and delivery metadata out of every projection.
// Only Check and attempt history opt into the learner-facing report.
const {
  submissionId: _exerciseSubmissionId,
  solutionViewed: _private,
  report: _report,
  reviewNote: _reviewNote,
  ...exerciseAttemptColumns
} = getTableColumns(exerciseAttempts);
const {
  submissionId: _submissionId,
  submissionResult: _submissionResult,
  ...quizAttemptColumns
} = getTableColumns(quizAttempts);
export { exerciseAttemptColumns, quizAttemptColumns };

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export function submissionKey(userId: string, submissionId: string) {
  return (userId + "/" + submissionId).toLowerCase();
}

// Serialize this Owner's deliveries before consulting the current Lesson revision.
export async function lockSubmission(tx: Transaction, userId: string, submissionId: string) {
  const key = submissionKey(userId, submissionId);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

export const ownedId = (
  table: { userId: AnyPgColumn; id: AnyPgColumn },
  userId: string,
  id: string,
) => and(eq(table.userId, userId), eq(table.id, id));

export type CatalogKey = string | { slug: string };
export function ownedCatalogRow(
  table: { userId: AnyPgColumn; id: AnyPgColumn; slug: AnyPgColumn },
  userId: string,
  key: CatalogKey,
) {
  return typeof key === "string"
    ? ownedId(table, userId, key)
    : and(eq(table.userId, userId), eq(table.slug, key.slug));
}

// A composite FK treats missing and foreign parents identically, including concurrent deletes.
export async function referencedRows<T>(write: PromiseLike<T[]>): Promise<T[] | undefined> {
  try {
    return await write;
  } catch (error) {
    if (
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause &&
      error.cause.code === "23503"
    )
      return undefined;
    throw error;
  }
}

export async function referencedRow<T>(write: PromiseLike<T[]>): Promise<T | undefined> {
  return (await referencedRows(write))?.[0];
}
