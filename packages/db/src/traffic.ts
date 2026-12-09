import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Connection, Database } from "./index.ts";
import { pageVisits } from "./schema.ts";

export type VisitorInput = { ip: string; userAgent: string; host: string };
type Landing = Omit<typeof pageVisits.$inferInsert, "id" | "createdAt" | "visitorHash">;
const utcDay = sql`(now() at time zone 'UTC')::date`;
// A writer can wait across midnight or behind the installation's first visit.
// Stamp it within the active salt day and at or after collection began.
const visitState = sql`select salt, greatest(now(), collected_since, salt_day::timestamp at time zone 'UTC') as stamp
  from traffic_state where salt_day >= ${utcDay}`;
type VisitState = { salt: string; stamp: string };

function visitorHash(salt: string, visitor: VisitorInput) {
  return createHash("sha256")
    .update(JSON.stringify([salt, visitor.ip, visitor.userAgent, visitor.host]))
    .digest("hex");
}

export function recordPageVisit(db: Database, visitor: VisitorInput, landing: Landing) {
  return db.transaction(async (tx) => {
    let {
      rows: [state],
    } = await tx.execute<VisitState>(visitState);
    if (!state) {
      // Only the first writer of the UTC day rotates and cleans up. Concurrent
      // writers read its committed salt. A delayed transaction cannot roll it back.
      const rotated = await tx.execute(sql`
        insert into traffic_state (salt_day, salt) values (${utcDay}, ${randomBytes(32).toString("hex")})
        on conflict (singleton) do update set salt_day = excluded.salt_day, salt = excluded.salt
        where traffic_state.salt_day < excluded.salt_day`);
      if (rotated.rowCount)
        await tx.execute(
          sql`delete from page_visits where created_at < (${utcDay}::timestamp - interval '13 months') at time zone 'UTC'`,
        );
      [state] = (await tx.execute<VisitState>(visitState)).rows;
    }
    await tx.insert(pageVisits).values({
      ...landing,
      createdAt: sql`${state!.stamp}::timestamptz`,
      visitorHash: visitorHash(state!.salt, visitor),
    });
  });
}

export async function attributeSignup(tx: Connection, userId: string, visitor: VisitorInput) {
  const {
    rows: [state],
  } = await tx.execute<{ salt: string }>(
    sql`select salt from traffic_state where salt_day = ${utcDay}`,
  );
  if (!state) return;
  await tx.execute(sql`insert into signup_sources (user_id,path,referrer_host,utm_source,utm_medium,utm_campaign)
    select ${userId},path,referrer_host,utm_source,utm_medium,utm_campaign from page_visits
    where visitor_hash = ${visitorHash(state.salt, visitor)}
      and created_at between (${utcDay}::timestamp at time zone 'UTC') and now()
    order by created_at, id limit 1`);
}
