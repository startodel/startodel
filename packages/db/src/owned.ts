import { quizAttempts, tracks } from "./schema.ts";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Database } from "./index.ts";

// Legal evidence is internal, including in Owner-facing Track responses.
const { publishedTermsVersion: _publishedTermsVersion, ...ownerTrackColumns } =
  getTableColumns(tracks);
export function workspaceTrackColumns(userId: string) {
  return { ...ownerTrackColumns, enrolled: sql<boolean>`${tracks.userId} <> ${userId}` };
}

// Keep delivery metadata out of the Quiz Attempt returned to callers.
const {
  submissionId: _submissionId,
  submissionResult: _submissionResult,
  ...quizAttemptColumns
} = getTableColumns(quizAttempts);
export { quizAttemptColumns };

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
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
