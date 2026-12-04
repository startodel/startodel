import { hasOAuthConnection } from "./oauth.ts";
import {
  catalogForUser,
  nextStudyTopic,
  nextUnwrittenTopic,
  topicCompletedSql,
} from "./catalog.ts";
import { enrollLevelOneReviews } from "./mastery.ts";
import { reviewsThrough } from "./practice.ts";
import { topicActivity } from "./activity.ts";
import { and, count, desc, eq, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { endOfCalendarDay, type MasteryLevel } from "@startodel/core";
import type { Transaction } from "./owned.ts";
import type { Connection } from "./index.ts";
import {
  exerciseAttempts,
  lessons,
  lessonProgress,
  profiles,
  mcpTokens,
  tracks,
  trackTopics,
  topicEdges,
  topicMastery,
  topics,
  quizAttempts,
  grillSessions,
  grillQuestions,
  reviewItems,
} from "./schema.ts";

async function progressMetrics(tx: Transaction, userId: string) {
  const since = sql`now() - interval '30 days'`;
  const {
    rows: [grill],
  } = await tx.execute<{
    answers: number;
    strong: number;
    partial: number;
    weak: number;
  }>(sql`select count(answered_at)::int as answers,
    count(*) filter (where verdict='strong')::int as strong,
    count(*) filter (where verdict='partial')::int as partial,
    count(*) filter (where verdict='weak')::int as weak
    from grill_questions where user_id=${userId}`);
  const {
    rows: [recentVerdicts],
  } = await tx.execute<{
    strong: number;
    partial: number;
    weak: number;
  }>(sql`select count(*) filter (where verdict='strong')::int as strong,
    count(*) filter (where verdict='partial')::int as partial,
    count(*) filter (where verdict='weak')::int as weak from (
      select verdict from grill_questions where user_id=${userId} and judged_at >= ${since}
      union all select verdict from review_results where user_id=${userId} and created_at >= ${since}
    ) judgments`);
  const {
    rows: [reviews],
  } = await tx.execute<{ scheduled: number; onTime: number }>(
    sql`select count(*)::int as scheduled,
      count(*) filter (where (created_at at time zone 'UTC')::date <=
        (scheduled_for at time zone 'UTC')::date)::int as "onTime"
      from review_results where user_id=${userId} and created_at >= ${since} and scheduled_for is not null`,
  );
  return { grill: grill!, recentVerdicts: recentVerdicts!, reviews: reviews! };
}

export function progressForUser(db: Connection, userId: string, timeZone = "UTC") {
  const dueBy = (now: Date) => endOfCalendarDay(now, timeZone);
  function openGrillCounts(tx: Transaction, trackId?: string) {
    return tx
      .select({
        id: grillSessions.id,
        title: grillSessions.title,
        questionCount: count(grillQuestions.id),
        answered: count(grillQuestions.answeredAt),
        judged: count(grillQuestions.judgedAt),
      })
      .from(grillSessions)
      .leftJoin(
        grillQuestions,
        and(eq(grillQuestions.userId, userId), eq(grillQuestions.sessionId, grillSessions.id)),
      )
      .where(
        and(
          eq(grillSessions.userId, userId),
          eq(grillSessions.status, "open"),
          trackId ? eq(grillSessions.trackId, trackId) : undefined,
        ),
      )
      .groupBy(grillSessions.id)
      .orderBy(desc(grillSessions.createdAt), grillSessions.id);
  }
  async function dashboardNextStep(
    tx: Transaction,
    trackCount: number,
    dueCount: number,
    now: Date,
  ) {
    const [profile] = await tx
      .select({ onboardedAt: profiles.onboardedAt })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    if (!profile?.onboardedAt) return { kind: "onboarding" } as const;
    if (!trackCount) return { kind: "first-track" } as const;
    const grill = (await openGrillCounts(tx)).find(
      (g) => !g.questionCount || g.judged < g.questionCount,
    );
    if (grill)
      return {
        kind: "grill",
        id: grill.id,
        title: grill.title,
        unanswered: grill.questionCount - grill.answered,
        waiting: grill.answered - grill.judged,
      } as const;
    const topic = await nextStudyTopic(tx, userId, dueCount ? dueBy(now) : undefined);
    if (topic) return { kind: "study", topic } as const;
    if (dueCount) {
      const [review] = await reviewsThrough(tx, userId, dueBy(now)).limit(1);
      if (review)
        return {
          kind: "review",
          topicId: review.topicId,
          title: review.title,
          href: review.hasQuiz ? "/reviews/" + review.topicId + "/practice" : "/reviews",
        } as const;
    }
    const unwritten = await nextUnwrittenTopic(tx, userId);
    if (unwritten) return { kind: "awaiting_author", topic: unwritten } as const;
    return { kind: "plan" } as const;
  }
  async function continueTrack(tx: Transaction) {
    // The attribution survives deletion of the source Track. Shared Lessons can
    // give two Forks the same activity time, so prefer the newer Fork on a tie.
    const [fork] = await tx
      .select({ id: tracks.id })
      .from(tracks)
      .leftJoin(
        trackTopics,
        and(eq(trackTopics.userId, userId), eq(trackTopics.trackId, tracks.id)),
      )
      .leftJoin(lessons, and(eq(lessons.userId, userId), eq(lessons.topicId, trackTopics.topicId)))
      .leftJoin(
        lessonProgress,
        and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
      )
      .where(and(eq(tracks.userId, userId), isNotNull(tracks.forkedFromSlug)))
      .groupBy(tracks.id)
      .orderBy(
        sql`max(${lessonProgress.readAt}) desc nulls last`,
        desc(tracks.createdAt),
        desc(tracks.id),
      )
      .limit(1);
    if (!fork) return null;
    const graph = await catalogForUser(tx, userId).getTrackGraph(fork.id);
    if (!graph) return null;
    return {
      title: graph.track.title,
      slug: graph.track.slug,
      done: graph.topics.reduce((n, topic) => n + topic.readCount, 0),
      total: graph.topics.reduce((n, topic) => n + topic.lessonCount, 0),
      nextAction: graph.nextAction,
      lessonId: graph.nextAction.kind === "lesson" ? graph.nextAction.lessonId : null,
    };
  }
  async function dashboard(tx: Transaction, now = new Date()) {
    const completed = topicCompletedSql(tx, userId, trackTopics.topicId);
    const perTrack = await tx
      .select({
        trackId: tracks.id,
        trackSlug: tracks.slug,
        language: tracks.language,
        title: tracks.title,
        updatedAt: tracks.updatedAt,
        total: count(trackTopics.topicId),
        completed: sql<number>`count(*) filter (where ${completed})`.mapWith(Number),
      })
      .from(tracks)
      .leftJoin(
        trackTopics,
        and(eq(trackTopics.userId, userId), eq(trackTopics.trackId, tracks.id)),
      )
      .where(eq(tracks.userId, userId))
      .groupBy(tracks.id)
      .orderBy(tracks.createdAt, tracks.id);
    const dueReviewsCount = await tx.$count(
      reviewItems,
      and(eq(reviewItems.userId, userId), lte(reviewItems.dueAt, dueBy(now))),
    );
    return { perTrack, dueReviewsCount };
  }
  return {
    async getNextStepState(trackId?: string) {
      await enrollLevelOneReviews(db, userId, new Date());
      return db.transaction(
        async (tx) => {
          const membership = and(
            eq(trackTopics.userId, userId),
            trackId ? eq(trackTopics.trackId, trackId) : undefined,
          );
          const trackCount = await tx.$count(
            tracks,
            and(eq(tracks.userId, userId), trackId ? eq(tracks.id, trackId) : undefined),
          );
          const topicCount = trackId
            ? await tx.$count(trackTopics, membership)
            : await tx.$count(topics, eq(topics.userId, userId));
          const [due] = await tx
            .select({
              topicId: reviewItems.topicId,
              total: sql<number>`count(*) over ()`.mapWith(Number),
            })
            .from(reviewItems)
            .where(
              and(
                eq(reviewItems.userId, userId),
                lte(reviewItems.dueAt, dueBy(new Date())),
                trackId
                  ? inArray(
                      reviewItems.topicId,
                      tx.select({ id: trackTopics.topicId }).from(trackTopics).where(membership),
                    )
                  : undefined,
              ),
            )
            .orderBy(reviewItems.dueAt, reviewItems.topicId)
            .limit(1);
          return { trackCount, topicCount, due, openGrills: await openGrillCounts(tx, trackId) };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    async getDashboard() {
      await enrollLevelOneReviews(db, userId, new Date());
      return db.transaction(
        async (tx) => {
          const now = new Date();
          const { perTrack, dueReviewsCount } = await dashboard(tx, now);
          const usedTokens = await tx
            .select({ id: mcpTokens.id })
            .from(mcpTokens)
            .where(
              and(
                eq(mcpTokens.userId, userId),
                isNull(mcpTokens.revokedAt),
                isNotNull(mcpTokens.lastUsedAt),
              ),
            )
            .limit(1);
          return {
            continueTrack: await continueTrack(tx),
            nextStep: await dashboardNextStep(tx, perTrack.length, dueReviewsCount, now),
            hasConnectedAgent: usedTokens.length > 0 || (await hasOAuthConnection(tx, userId)),
            dueReviewsCount,
            tracks: perTrack.map((track) => ({
              ...track,
              percent: track.total ? Math.floor((100 * track.completed) / track.total) : 0,
            })),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    getProgressOverview() {
      return db.transaction(
        async (tx) => {
          const { perTrack } = await dashboard(tx);
          const { perTopic, activity } = await topicActivity(tx, userId);
          const masteryDistribution = [0, 0, 0, 0, 0];
          for (const topic of perTopic)
            masteryDistribution[topic.level] = masteryDistribution[topic.level]! + 1;
          const edges = await tx
            .select({ from: topicEdges.fromTopicId, to: topicEdges.toTopicId })
            .from(topicEdges)
            .where(eq(topicEdges.userId, userId));
          return {
            perTrack,
            perTopic,
            edges,
            masteryDistribution,
            activity,
            ...(await progressMetrics(tx, userId)),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    async getProgress() {
      await enrollLevelOneReviews(db, userId, new Date());
      return db.transaction(
        async (tx) => {
          const level = sql<MasteryLevel>`coalesce(${topicMastery.level},0)`;
          const distribution = await tx
            .select({ level, total: count() })
            .from(topics)
            .leftJoin(
              topicMastery,
              and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topics.id)),
            )
            .where(eq(topics.userId, userId))
            .groupBy(level);
          const masteryDistribution = [0, 0, 0, 0, 0];
          for (const row of distribution) masteryDistribution[row.level] = row.total;
          const { perTrack, dueReviewsCount } = await dashboard(tx);
          const recentQuizAttempts = await tx
            .select()
            .from(quizAttempts)
            .where(eq(quizAttempts.userId, userId))
            .orderBy(desc(quizAttempts.createdAt), quizAttempts.id)
            .limit(10);
          const recentExerciseAttempts = await tx
            .select()
            .from(exerciseAttempts)
            .where(eq(exerciseAttempts.userId, userId))
            .orderBy(desc(exerciseAttempts.createdAt), desc(exerciseAttempts.id))
            .limit(5);
          const openGrills = await openGrillCounts(tx);
          return {
            masteryDistribution,
            perTrack,
            dueReviewsCount,
            recentQuizAttempts,
            recentExerciseAttempts,
            openGrills,
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
