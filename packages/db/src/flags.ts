import { FlagInput, FlagAlreadyOpen, FlagRateLimit, type FlagStatus } from "@startodel/core";
import { and, count, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  forkLessonSources,
  lessonFlags as flags,
  lessons,
  topics,
  tracks,
  trackTopics,
  users,
} from "./schema.ts";
import { lockIdentity } from "./sign-in.ts";
import { ownedId } from "./owned.ts";
import { takeRateSlot } from "./rate-limit.ts";

interface FlagTarget {
  scope: "public" | "fork";
  track: string;
  lessonId: string;
}

const personal = { id: flags.id, blockId: flags.blockId, kind: flags.kind, comment: flags.comment };
const containsBlock = (id: string) => sql`${lessons.blocks} @> ${JSON.stringify([{ id }])}::jsonb`;

function flagTarget(db: Connection, userId: string, target: FlagTarget, blockId?: string) {
  return db
    .select({
      owner: tracks.userId,
      trackId: tracks.id,
      source: tracks.forkedFromTrackId,
      fromFork: isNotNull(tracks.forkedFromLogin).mapWith(Boolean),
    })
    .from(tracks)
    .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
    .innerJoin(lessons, eq(lessons.topicId, trackTopics.topicId))
    .where(
      and(
        eq(lessons.id, target.lessonId),
        blockId ? containsBlock(blockId) : undefined,
        target.scope === "public"
          ? and(eq(tracks.slug, target.track), eq(tracks.public, true))
          : and(ownedId(tracks, userId, target.track), isNotNull(tracks.forkedFromLogin)),
      ),
    );
}

// Project the recipient's own Lesson and Block, including for feedback from a private Fork.
function inboxRoutes(db: Connection, userId: string) {
  const direct = eq(tracks.id, flags.trackId);
  return db
    .select({
      id: flags.id,
      reporter: flags.userId,
      resolvedAt: flags.resolvedAt,
      trackId: sql<string>`${tracks.id}`.as("inbox_track_id"),
      lessonId: sql<string>`${lessons.id}`.as("inbox_lesson_id"),
    })
    .from(flags)
    .innerJoin(
      tracks,
      and(
        eq(tracks.userId, userId),
        or(direct, and(eq(tracks.id, flags.sourceTrackId), eq(tracks.public, true))),
      ),
    )
    .innerJoin(
      lessons,
      and(
        eq(lessons.userId, userId),
        eq(
          lessons.id,
          sql`case when ${direct} then ${flags.lessonId} else ${flags.sourceLessonId} end`,
        ),
        or(
          direct,
          and(
            sql`exists (select 1 from ${trackTopics} where ${trackTopics.trackId} = ${tracks.id} and ${trackTopics.topicId} = ${lessons.topicId})`,
            or(
              isNull(flags.blockId),
              sql`${lessons.blocks} @> jsonb_build_array(jsonb_build_object('id', ${flags.blockId}))`,
            ),
          ),
        ),
      ),
    )
    .as("inbox_routes");
}

export function flagsForUser(db: Connection, userId: string) {
  const ownOpen = and(eq(flags.userId, userId), isNull(flags.resolvedAt));
  return {
    recordForkLesson(
      trackId: string,
      lessonId: string,
      sourceLessonId: string,
      blockIds: string[],
    ) {
      return db
        .insert(forkLessonSources)
        .values({ userId, trackId, lessonId, sourceLessonId, blockIds });
    },
    async ownLessonFlags(target: FlagTarget) {
      const [place] = await flagTarget(db, userId, target);
      if (!place) return;
      return db
        .select(personal)
        .from(flags)
        .where(and(ownOpen, eq(flags.trackId, place.trackId), eq(flags.lessonId, target.lessonId)));
    },
    async submitFlag(target: FlagTarget, input: FlagInput) {
      const { kind, blockId, comment = "" } = FlagInput.parse(input);
      return db.transaction(async (tx) => {
        const [place] = await flagTarget(tx, userId, target, blockId).for("share");
        if (!place) return;
        if (!(await takeRateSlot(tx, "lesson-flag:" + userId, 20, 60))) throw new FlagRateLimit();
        const match = and(
          ownOpen,
          eq(flags.trackId, place.trackId),
          eq(flags.lessonId, target.lessonId),
          eq(flags.kind, kind),
          blockId ? eq(flags.blockId, blockId) : isNull(flags.blockId),
        );
        const [existing] = await tx
          .update(flags)
          .set({ comment, updatedAt: new Date() })
          .where(match)
          .returning(personal);
        if (existing) return existing;
        const [source] = place.source
          ? await tx
              .select({ lessonId: lessons.id })
              .from(forkLessonSources)
              .innerJoin(lessons, eq(lessons.id, forkLessonSources.sourceLessonId))
              .innerJoin(trackTopics, eq(trackTopics.topicId, lessons.topicId))
              .innerJoin(tracks, eq(tracks.id, trackTopics.trackId))
              .where(
                and(
                  eq(forkLessonSources.trackId, place.trackId),
                  eq(forkLessonSources.userId, place.owner),
                  eq(forkLessonSources.lessonId, target.lessonId),
                  eq(tracks.id, place.source),
                  eq(tracks.public, true),
                  blockId
                    ? and(
                        sql`${blockId} = any(${forkLessonSources.blockIds})`,
                        containsBlock(blockId),
                      )
                    : undefined,
                ),
              )
              .for("share")
          : [];
        const [flag] = await tx
          .insert(flags)
          .values({
            userId,
            trackOwnerId: place.owner,
            trackId: place.trackId,
            lessonId: target.lessonId,
            fromFork: place.fromFork,
            blockId,
            kind,
            comment,
            sourceTrackId: source && place.source,
            sourceLessonId: source?.lessonId,
          })
          .returning(personal);
        return flag;
      });
    },
    listFlags(status: FlagStatus | "all" = "open", trackId?: string) {
      const routes = inboxRoutes(db, userId);
      return db
        .select({
          ...personal,
          trackId: tracks.id,
          trackTitle: tracks.title,
          trackSlug: tracks.slug,
          topicId: topics.id,
          topicTitle: topics.title,
          lessonId: lessons.id,
          lessonTitle: lessons.title,
          excerpt: sql<string | null>`(
            select case when length(body) > 120 then rtrim(left(body, 119)) || '…' else body end
            from (select coalesce(b->>'markdown', b->>'prompt', b->'questions'->0->>'prompt',
                b->>'code', b->>'caption', b->>'before', b->>'note', b->>'title') as body
              from jsonb_array_elements(${lessons.blocks}) b where b->>'id' = ${flags.blockId}) target
          )`,
          fromFork: flags.fromFork,
          login: users.handle,
          createdAt: flags.createdAt,
          status: sql<FlagStatus>`case when ${flags.resolvedAt} is null then 'open' else 'resolved' end`,
          resolvedAt: flags.resolvedAt,
          resolvedBy: flags.resolvedBy,
        })
        .from(routes)
        .innerJoin(flags, eq(flags.id, routes.id))
        .innerJoin(tracks, eq(tracks.id, routes.trackId))
        .innerJoin(lessons, eq(lessons.id, routes.lessonId))
        .innerJoin(topics, eq(topics.id, lessons.topicId))
        .innerJoin(users, eq(users.id, flags.userId))
        .where(
          and(
            trackId ? eq(tracks.id, trackId) : undefined,
            status === "all"
              ? undefined
              : status === "open"
                ? isNull(flags.resolvedAt)
                : isNotNull(flags.resolvedAt),
          ),
        )
        .orderBy(
          tracks.title,
          tracks.id,
          topics.title,
          topics.id,
          lessons.position,
          lessons.id,
          flags.blockId,
          desc(flags.createdAt),
          flags.id,
        );
    },
    async openFlagCount() {
      const routes = inboxRoutes(db, userId);
      const [row] = await db
        .select({ count: count() })
        .from(routes)
        .where(isNull(routes.resolvedAt));
      return row!.count;
    },
    async setFlagStatus(id: string, status: FlagStatus) {
      return db.transaction(async (tx) => {
        const routes = inboxRoutes(tx, userId);
        const [recipient] = await tx
          .select({ flagger: routes.reporter })
          .from(routes)
          .where(eq(routes.id, id));
        if (!recipient) return;
        // A reopen competes with a fresh submission on the same target.
        await lockIdentity(tx, "lesson-flag:" + recipient.flagger);
        const permitted = tx.select({ id: routes.id }).from(routes).where(eq(routes.id, id));
        const [row] = await tx
          .select()
          .from(flags)
          .where(inArray(flags.id, permitted))
          .for("update");
        if (!row) return;
        if ((status === "resolved") === !!row.resolvedAt) return { id, status };
        if (
          status === "open" &&
          (await tx.$count(
            flags,
            and(
              eq(flags.userId, row.userId),
              eq(flags.trackId, row.trackId),
              eq(flags.lessonId, row.lessonId),
              row.blockId ? eq(flags.blockId, row.blockId) : isNull(flags.blockId),
              eq(flags.kind, row.kind),
              isNull(flags.resolvedAt),
            ),
          ))
        )
          throw new FlagAlreadyOpen();
        const [changed] = await tx
          .update(flags)
          .set({
            updatedAt: new Date(),
            resolvedAt: status === "resolved" ? new Date() : null,
            resolvedBy: status === "resolved" ? userId : null,
          })
          .where(inArray(flags.id, permitted))
          .returning({ id: flags.id });
        if (changed) return { ...changed, status };
      });
    },
    async withdrawFlag(id: string) {
      const [removed] = await db
        .delete(flags)
        .where(and(ownOpen, eq(flags.id, id)))
        .returning({ id: flags.id });
      return removed;
    },
  };
}
