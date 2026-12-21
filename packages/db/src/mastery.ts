import { startOfNextLocalDay, MasteryLevel, scheduleReview, Verdict } from "@startodel/core";
import { and, eq, lt, sql } from "drizzle-orm";
import {
  anchorIdForSlug,
  readableTopic,
  studyTopicsForAnchor,
  learnerTopic,
} from "./enrollment.ts";
import type { Connection } from "./index.ts";
import { ownedId, referencedRow, type Transaction } from "./owned.ts";
import {
  topics,
  topicMastery,
  reviewItems,
  reviewResults,
  type PracticeReceipt,
} from "./schema.ts";

// ReviewItem fields returned by the agent-facing operations.
export const reviewItemFields = {
  id: reviewItems.id,
  userId: reviewItems.userId,
  createdAt: reviewItems.createdAt,
  updatedAt: reviewItems.updatedAt,
  topicId: reviewItems.topicId,
  box: reviewItems.box,
  dueAt: reviewItems.dueAt,
  lastResult: reviewItems.lastResult,
  reason: reviewItems.reason,
  lastReviewedAt: reviewItems.lastReviewedAt,
};

export function levelOneReviewTopics(
  db: Connection,
  userId: string,
  topicId?: string,
  pending?: { lessonId: string; topicId: string; earnedLevel: MasteryLevel },
) {
  const level = pending
    ? sql`case when ${topics.id} = ${pending.topicId}
        then greatest(${topicMastery.level}, ${pending.earnedLevel}::integer)
        else ${topicMastery.level} end`
    : topicMastery.level;
  return db
    .select({ topicId: topics.id })
    .from(topics)
    .leftJoin(
      topicMastery,
      and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topics.id)),
    )
    .where(
      and(
        eq(topics.userId, userId),
        topicId ? eq(topics.id, topicId) : undefined,
        sql`${level} = 1`,
        sql`exists(select 1 from topics source where source.id in (${studyTopicsForAnchor(userId, topics.id)})
          and exists(select 1 from lessons l where l.topic_id=source.id and l.blocks @? '$[*] ? (@.type == "quiz").questions[0]')
          and not exists(select 1 from lessons l where l.topic_id=source.id and l.id is distinct from ${pending?.lessonId ?? null}::uuid
            and not exists(select 1 from lesson_progress p where p.user_id=${userId} and p.lesson_id=l.id and p.read_at is not null)))`,
        sql`not exists (select 1 from review_items r where r.user_id = ${userId} and r.topic_id = ${topics.id})`,
      ),
    );
}

export function enrollLevelOneReviews(db: Connection, userId: string, now: Date, topicId?: string) {
  // Dashboard and queue reads can create Reviews. Take a fresh snapshot after
  // any reset, before deriving work from old Mastery. Single-Topic writes already
  // hold the anchor lock in the caller's transaction.
  if (topicId) return insertLevelOneReviews(db, userId, now, topicId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from users where id=${userId} for key share`);
    return insertLevelOneReviews(tx, userId, now);
  });
}

function insertLevelOneReviews(db: Connection, userId: string, now: Date, topicId?: string) {
  const eligible = levelOneReviewTopics(db, userId, topicId).as("eligible");
  return db.execute(sql`insert into review_items (user_id, topic_id, box, due_at)
    select ${userId}, ${eligible.topicId}, 0, ${now.toISOString()}::timestamptz
    from ${eligible} order by ${eligible.topicId}
    on conflict (user_id, topic_id) do nothing`);
}

export async function recordReview(
  tx: Transaction,
  userId: string,
  topicId: string,
  verdict: Verdict,
  note?:
    | string
    | {
        correct: number;
        total: number;
        mastery: MasteryLevel;
        delivery?: { id: string } & Pick<
          PracticeReceipt,
          "signature" | "results" | "translatedLessons"
        >;
      },
  origin: "review" | "grill" = "review",
  at?: Date,
) {
  // Serialize even the first two reviews, when there is no ReviewItem to lock yet.
  const [topic] = await tx
    .select({ id: topics.id })
    .from(topics)
    .where(ownedId(topics, userId, topicId))
    .for("no key update");
  if (!topic) return undefined;
  const [previous] = await tx
    .select({ box: reviewItems.box, dueAt: reviewItems.dueAt })
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), eq(reviewItems.topicId, topicId)));
  const now = at ?? new Date();
  const result = Verdict.parse(verdict);
  const values = {
    ...scheduleReview(
      previous ?? null,
      result,
      now,
      typeof note === "object" ? note.mastery : undefined,
    ),
    lastResult: result,
    reason:
      typeof note === "object"
        ? `Practice Quiz: ${note.correct} of ${note.total} correct`
        : (note ?? null),
    practiceCorrect: typeof note === "object" ? note.correct : null,
    practiceTotal: typeof note === "object" ? note.total : null,
    lastReviewedAt: now,
  };
  if (origin === "review")
    await tx.insert(reviewResults).values({
      userId,
      topicId,
      createdAt: now,
      scheduledFor: previous?.dueAt,
      verdict: result,
      practiceCorrect: values.practiceCorrect,
      practiceTotal: values.practiceTotal,
      ...(typeof note === "object" &&
        note.delivery && {
          submissionId: note.delivery.id,
          receipt: {
            signature: note.delivery.signature,
            results: note.delivery.results,
            translatedLessons: note.delivery.translatedLessons,
            box: values.box,
            dueAt: values.dueAt.toISOString(),
            mastery: note.mastery,
          },
        }),
    });
  return (
    await tx
      .insert(reviewItems)
      .values({ userId, topicId, ...values })
      .onConflictDoUpdate({
        target: [reviewItems.userId, reviewItems.topicId],
        set: { ...values, updatedAt: now },
      })
      .returning(reviewItemFields)
  )[0];
}

export function masteryForUser(db: Connection, userId: string, timeZone = "UTC") {
  return {
    setMastery(topicId: string, level: MasteryLevel, evidence?: string) {
      const values = { level: MasteryLevel.parse(level), evidence: evidence ?? null };
      return referencedRow(
        db.transaction(async (tx) => {
          const anchor = await learnerTopic(tx, userId, topicId);
          if (!anchor) return [];
          const rows = await tx
            .insert(topicMastery)
            .values({ userId, topicId: anchor, ...values })
            .onConflictDoUpdate({
              target: [topicMastery.userId, topicMastery.topicId],
              set: { ...values, updatedAt: new Date() },
            })
            .returning();
          if (level === 1) await enrollLevelOneReviews(tx, userId, new Date(), anchor);
          return rows;
        }),
      );
    },
    async getMastery(topicId: string) {
      return (
        await db
          .select({ mastery: topicMastery })
          .from(topics)
          .innerJoin(
            topicMastery,
            and(
              eq(topicMastery.userId, userId),
              eq(topicMastery.topicId, anchorIdForSlug(userId, topics.slug)),
            ),
          )
          .where(and(eq(topics.id, topicId), readableTopic(userId, topics.userId, topics.id)))
      )[0]?.mastery;
    },
    recordReviewResult(topicId: string, verdict: Verdict, reason?: string) {
      return db.transaction(async (tx) => {
        const anchor = await learnerTopic(tx, userId, topicId);
        return anchor ? recordReview(tx, userId, anchor, verdict, reason) : undefined;
      });
    },
    async listDueReviews(now: Date, limit: number) {
      await enrollLevelOneReviews(db, userId, now);
      return db
        .select(reviewItemFields)
        .from(reviewItems)
        .where(
          and(
            eq(reviewItems.userId, userId),
            lt(reviewItems.dueAt, startOfNextLocalDay(now, timeZone)),
          ),
        )
        .orderBy(reviewItems.dueAt, reviewItems.topicId)
        .limit(limit);
    },
  };
}
