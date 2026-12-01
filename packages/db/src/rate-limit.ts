import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Transaction } from "./owned.ts";
import { lockIdentity } from "./sign-in.ts";
import { authRateEvents } from "./schema.ts";

// Call inside the operation's transaction. Serialize requests sharing a bucket.
export async function takeRateSlot(tx: Transaction, key: string, limit: number, minutes: 15 | 60) {
  await lockIdentity(tx, key);
  // Retain every bucket for the longest supported window.
  await tx
    .delete(authRateEvents)
    .where(lt(authRateEvents.createdAt, sql`now() - interval '1 hour'`));
  const recent = gt(authRateEvents.createdAt, sql`now() - ${minutes} * interval '1 minute'`);
  if ((await tx.$count(authRateEvents, and(eq(authRateEvents.key, key), recent))) >= limit)
    return false;
  await tx.insert(authRateEvents).values({ key });
  return true;
}
