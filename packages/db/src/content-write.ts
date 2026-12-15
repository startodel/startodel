import type { Connection } from "./index.ts";
import type { Transaction } from "./owned.ts";

export type ContentWriteOptions = { dryRun?: boolean; expectedRevision?: number };

export function checkRevision(
  entity: "Track" | "Topic" | "Lesson" | "Track Exercise",
  row: { id: string; revision: number },
  expected?: number,
) {
  if (expected !== undefined && expected !== row.revision)
    throw new RangeError(
      `${entity} ${row.id} is at revision ${row.revision}, expected ${expected}`,
    );
}

export function previewVersion(original: { revision: number; updatedAt: Date }, dryRun?: boolean) {
  return dryRun ? { revision: original.revision, updatedAt: original.updatedAt } : {};
}

// The result, including reads of the proposed state, is ready before the rollback.
export function contentWrite<T>(
  db: Connection,
  dryRun: boolean | undefined,
  write: (tx: Transaction) => Promise<T>,
): Promise<T> {
  if (!dryRun) return db.transaction(write);
  const rollback = new Error("Content preview");
  let preview: T;
  return db
    .transaction(async (tx) => {
      preview = await write(tx);
      throw rollback;
    })
    .catch((error: unknown) => {
      if (error === rollback) return preview;
      throw error;
    });
}
