import type { ExternalPrerequisites } from "@startodel/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { lessons } from "./schema.ts";

// Only the Owner's Catalog can supply prerequisites outside the Track Graph.
// UNION visits a shared ancestor once, even in a legacy cycle.
export async function externalPrerequisites(
  db: Connection,
  ownerId: string,
  trackId: string,
  lock = false,
): Promise<ExternalPrerequisites> {
  const route = sql`with recursive members(id) as (
      select topic_id from track_topics where user_id=${ownerId} and track_id=${trackId}
    ), needed(id) as (
      select id from members
      union
      select e.from_topic_id from topic_edges e join needed n on n.id=e.to_topic_id
      where e.user_id=${ownerId}
    )`;

  // The writer holds the Track lock. Lock members and ancestors together in
  // ID order across Tracks before locking children. FKs exclude new incoming
  // edges and Lessons. Recheck the route after any wait for a concurrent edit.
  let locked: Set<string> | undefined;
  if (lock) {
    const { rows } = await db.execute<{ id: string }>(sql`${route}
      select t.id from topics t join needed n on n.id=t.id
      where t.user_id=${ownerId} order by t.id for update of t`);
    locked = new Set(rows.map((t) => t.id));
  }
  const { rows } = await db.execute<{
    fromTopicId: string;
    toTopicId: string;
    external: boolean;
    slug: string;
    revision: number;
  }>(sql`${route}
    select e.from_topic_id "fromTopicId", e.to_topic_id "toTopicId",
           m.id is null as external, t.slug, t.revision
    from topic_edges e join needed n on n.id=e.to_topic_id
    join topics t on t.user_id=e.user_id and t.id=e.from_topic_id
    left join members m on m.id=e.from_topic_id
    where e.user_id=${ownerId} and (m.id is null or e.to_topic_id not in (select id from members))
    order by e.from_topic_id, e.to_topic_id ${lock ? sql`for share of e` : sql``}`);
  const topics = new Map<string, ExternalPrerequisites["topics"][number]>();
  const edges = rows.map(({ fromTopicId, toTopicId, external, slug, revision }) => {
    if (locked && (!locked.has(fromTopicId) || !locked.has(toTopicId)))
      throw new RangeError("Prerequisites changed. Read the Track and audit it again.");
    if (external) topics.set(fromTopicId, { id: fromTopicId, slug, revision });
    return { fromTopicId, toTopicId };
  });
  const query = db
    .select({
      id: lessons.id,
      topicId: lessons.topicId,
      position: lessons.position,
      revision: lessons.revision,
      hasBlocks: sql<boolean>`jsonb_array_length(${lessons.blocks}) > 0`,
    })
    .from(lessons)
    .where(and(eq(lessons.userId, ownerId), inArray(lessons.topicId, [...topics.keys()])))
    .orderBy(lessons.id);
  const versions = topics.size ? await (lock ? query.for("share") : query) : [];
  return { topics: [...topics.values()], edges, versions };
}
