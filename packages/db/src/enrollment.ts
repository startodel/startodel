import { and, eq, isNull, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { lockIdentity } from "./sign-in.ts";
import type { Connection } from "./index.ts";
import { workspaceTrackColumns, type CatalogKey, type Transaction } from "./owned.ts";
import { enrollments, lessons, topics, tracks, trackTopics, users } from "./schema.ts";

export function enrolledTrack(userId: string, id: SQLWrapper) {
  return sql`${id} in (select e.track_id from enrollments e where e.user_id=${userId} and e.left_at is null)`;
}

export function readableTrack(userId: string) {
  return or(eq(tracks.userId, userId), enrolledTrack(userId, tracks.id))!;
}

export function readableTopic(userId: string, owner: AnyPgColumn, id: AnyPgColumn) {
  return or(
    eq(owner, userId),
    sql`${id} in (select member.topic_id from track_topics member
    join enrollments e on e.track_id=member.track_id where e.user_id=${userId} and e.left_at is null)`,
  )!;
}

export function readableLesson(userId: string, id: string) {
  return and(eq(lessons.id, id), readableTopic(userId, lessons.userId, lessons.topicId))!;
}

// Resolve learning evidence by Topic Slug. Author catalog rows are never updated.
export function studyTopicsForAnchor(userId: string, anchorId: string | AnyPgColumn) {
  return sql`select source.id from topics anchor join topics source on source.slug=anchor.slug
    where anchor.user_id=${userId} and anchor.id=${anchorId}
    and (source.user_id=${userId} or exists (select 1 from enrollments e
      join track_topics m on m.track_id=e.track_id where m.topic_id=source.id
      and e.user_id=${userId} and e.left_at is null))`;
}

export function anchorIdForSlug(userId: string, slug: AnyPgColumn) {
  return sql`(select anchor.id from topics anchor where anchor.user_id=${userId} and anchor.slug=${slug})`;
}

// Keep membership and the Track's Topic assignment valid until the study write commits.
export function lockStudyTopics(tx: Transaction, userId: string, filter: SQL) {
  return tx
    .select({ id: trackTopics.topicId })
    .from(trackTopics)
    .innerJoin(enrollments, eq(enrollments.trackId, trackTopics.trackId))
    .where(and(eq(enrollments.userId, userId), isNull(enrollments.leftAt), filter))
    .orderBy(enrollments.id, trackTopics.topicId)
    .for("share");
}
export async function learnerTopic(tx: Transaction, userId: string, topicId: string) {
  const [source] = await tx
    .select()
    .from(topics)
    .where(and(eq(topics.id, topicId), readableTopic(userId, topics.userId, topics.id)));
  if (!source) return;
  if (source.userId !== userId) {
    if (!(await lockStudyTopics(tx, userId, eq(trackTopics.topicId, topicId))).length) return;
    await tx
      .insert(topics)
      .values({ userId, slug: source.slug, title: source.title, language: source.language })
      .onConflictDoNothing({ target: [topics.userId, topics.slug] });
  }
  const [anchor] = await tx
    .select({ id: topics.id })
    .from(topics)
    .where(and(eq(topics.userId, userId), eq(topics.slug, source.slug)))
    .for("no key update");
  return anchor?.id;
}

export function workspaceTrack(db: Connection, userId: string, ref: CatalogKey) {
  return db
    .select(workspaceTrackColumns(userId))
    .from(tracks)
    .where(
      and(
        readableTrack(userId),
        typeof ref === "string" ? eq(tracks.id, ref) : eq(tracks.slug, ref.slug),
      ),
    )
    .orderBy(sql`(${tracks.userId} = ${userId}) desc`, tracks.createdAt, tracks.id)
    .limit(1);
}

export function enrollmentForUser(db: Connection, userId: string) {
  return {
    enrollTrack(login: string, slug: string) {
      return db.transaction(async (tx) => {
        await lockIdentity(tx, "workspace-slug:" + userId);
        const [track] = await tx
          .select({ id: tracks.id, userId: tracks.userId, public: tracks.public })
          .from(tracks)
          .innerJoin(users, eq(users.id, tracks.userId))
          .where(
            and(
              or(eq(tracks.public, true), enrolledTrack(userId, tracks.id)),
              eq(tracks.slug, slug),
              eq(users.handle, login),
            ),
          )
          .for("share", { of: tracks });
        if (!track) return;
        if (track.userId === userId) throw new RangeError("You already own this Track.");
        const match = and(eq(enrollments.userId, userId), eq(enrollments.trackId, track.id));
        if (!track.public) {
          const [active] = await tx
            .select()
            .from(enrollments)
            .where(and(match, isNull(enrollments.leftAt)))
            .for("share");
          return active && { ...active, slug, created: false };
        }
        const [created] = await tx
          .insert(enrollments)
          .values({ userId, trackId: track.id })
          .onConflictDoNothing({ target: [enrollments.userId, enrollments.trackId] })
          .returning();
        if (created) return { ...created, slug, created: true };
        const [existing] = await tx.select().from(enrollments).where(match).for("update");
        if (!existing) return;
        if (!existing.leftAt) return { ...existing, slug, created: false };
        const [resumed] = await tx
          .update(enrollments)
          .set({ leftAt: null, updatedAt: new Date() })
          .where(match)
          .returning();
        return { ...resumed!, slug, created: false };
      });
    },
    async leaveTrack(trackId: string) {
      const now = new Date();
      const [row] = await db
        .update(enrollments)
        .set({ leftAt: now, updatedAt: now })
        .where(
          and(
            eq(enrollments.userId, userId),
            eq(enrollments.trackId, trackId),
            isNull(enrollments.leftAt),
          ),
        )
        .returning();
      return row;
    },
  };
}
