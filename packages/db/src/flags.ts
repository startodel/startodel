import { FlagInput, FlagAlreadyOpen, FlagRateLimit, type FlagStatus } from "@startodel/core";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { lessonFlags as flags, lessons, topics, tracks, trackTopics, users } from "./schema.ts";
import { lockIdentity } from "./sign-in.ts";
import { enrolledTrack } from "./enrollment.ts";
import { takeRateSlot } from "./rate-limit.ts";

interface FlagTarget {
  scope: "public" | "workspace";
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
    })
    .from(tracks)
    .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
    .innerJoin(lessons, eq(lessons.topicId, trackTopics.topicId))
    .where(
      and(
        eq(lessons.id, target.lessonId),
        blockId ? containsBlock(blockId) : undefined,
        target.scope === "public"
          ? and(eq(tracks.slug, target.track), eq(tracks.visibility, "public"))
          : and(eq(tracks.id, target.track), enrolledTrack(userId, tracks.id)),
      ),
    );
}

export async function clarityFlagCounts(db: Connection, ownerId: string, trackId: string) {
  const rows = await db
    .select({
      lessonId: flags.lessonId,
      unclear: sql<number>`count(*) filter (where ${flags.kind} = 'unclear')::int`,
      tooHard: sql<number>`count(*) filter (where ${flags.kind} = 'too-hard')::int`,
    })
    .from(flags)
    .where(
      and(eq(flags.trackOwnerId, ownerId), eq(flags.trackId, trackId), isNull(flags.resolvedAt)),
    )
    .groupBy(flags.lessonId);
  return new Map(rows.map(({ lessonId, unclear, tooHard }) => [lessonId, { unclear, tooHard }]));
}

export function flagsForUser(db: Connection, userId: string) {
  const received = eq(flags.trackOwnerId, userId);
  const ownOpen = and(eq(flags.userId, userId), isNull(flags.resolvedAt));
  return {
    async ownLessonFlags(target: FlagTarget) {
      const [place] = await flagTarget(db, userId, target);
      const trackId = place?.trackId ?? (target.scope === "workspace" ? target.track : undefined);
      if (!trackId) return;
      const rows = await db
        .select(personal)
        .from(flags)
        .where(and(ownOpen, eq(flags.trackId, trackId), eq(flags.lessonId, target.lessonId)));
      return place || rows.length ? rows : undefined;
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
        const [flag] = await tx
          .insert(flags)
          .values({
            userId,
            trackOwnerId: place.owner,
            trackId: place.trackId,
            lessonId: target.lessonId,
            blockId,
            kind,
            comment,
          })
          .returning(personal);
        return flag;
      });
    },
    listFlags(status: FlagStatus | "all" = "open", trackId?: string) {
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
          login: users.handle,
          createdAt: flags.createdAt,
          status: sql<FlagStatus>`case when ${flags.resolvedAt} is null then 'open' else 'resolved' end`,
          resolvedAt: flags.resolvedAt,
          resolvedBy: flags.resolvedBy,
        })
        .from(flags)
        .innerJoin(tracks, eq(tracks.id, flags.trackId))
        .innerJoin(lessons, eq(lessons.id, flags.lessonId))
        .innerJoin(topics, eq(topics.id, lessons.topicId))
        .innerJoin(users, eq(users.id, flags.userId))
        .where(
          and(
            received,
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
    openFlagCount() {
      return db.$count(flags, and(received, isNull(flags.resolvedAt)));
    },
    async setFlagStatus(id: string, status: FlagStatus) {
      return db.transaction(async (tx) => {
        const permitted = and(received, eq(flags.id, id));
        const [recipient] = await tx.select({ flagger: flags.userId }).from(flags).where(permitted);
        if (!recipient) return;
        // A reopen competes with a fresh submission on the same target.
        await lockIdentity(tx, "lesson-flag:" + recipient.flagger);
        const [row] = await tx.select().from(flags).where(permitted).for("update");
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
          .where(permitted)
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
