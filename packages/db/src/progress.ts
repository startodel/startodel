import { readableTrack, enrolledTrack, readableTopic, anchorIdForSlug } from "./enrollment.ts";
import { hasOAuthConnection } from "./oauth.ts";
import { catalogForUser, topicCompletedSql, trackStudyTopics } from "./catalog.ts";
import { learningNextStep, openGrillCounts } from "./next-step.ts";
import { enrollLevelOneReviews } from "./mastery.ts";
import { topicActivity } from "./activity.ts";
import { and, count, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { startOfNextLocalDay, trackNextActionWithTopic, type MasteryLevel } from "@startodel/core";
import { nextDueReview } from "./practice.ts";
import { programmeProgress, trackProgressSummary } from "./track-progress.ts";
import { quizAttemptColumns, type CatalogKey, type Transaction } from "./owned.ts";
import { recentExerciseAttempts } from "./exercises.ts";
import type { Connection } from "./index.ts";
import {
  enrollments,
  mcpTokens,
  tracks,
  trackTopics,
  topicEdges,
  topicMastery,
  topics,
  quizAttempts,
  quizReasks,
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
  const connectedAgent = (capability: "author" | "learner") => sql`exists(select 1 from ${mcpTokens}
    where ${mcpTokens.userId}=${userId} and ${mcpTokens.revokedAt} is null
      and ${mcpTokens.lastUsedAt} is not null) or ${hasOAuthConnection(userId, capability)}`;
  const dueBefore = (now: Date) => startOfNextLocalDay(now, timeZone);
  async function readTrackProgress<T>(
    ref: CatalogKey,
    read: (tx: Transaction, userId: string, ref: CatalogKey, before: Date) => Promise<T>,
  ) {
    const now = new Date();
    await enrollLevelOneReviews(db, userId, now);
    return db.transaction((tx) => read(tx, userId, ref, dueBefore(now)), {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  }
  async function trackProgress(tx: Transaction) {
    const completed = topicCompletedSql(tx, userId, trackTopics.topicId);
    return tx
      .select({
        trackId: tracks.id,
        trackSlug: tracks.slug,
        enrolled: sql<boolean>`${tracks.userId}<>${userId}`,
        language: tracks.language,
        title: tracks.title,
        updatedAt: tracks.updatedAt,
        total: count(trackTopics.topicId),
        completed: sql<number>`count(*) filter (where ${completed})`.mapWith(Number),
      })
      .from(tracks)
      .leftJoin(
        trackTopics,
        and(eq(trackTopics.userId, tracks.userId), eq(trackTopics.trackId, tracks.id)),
      )
      .where(readableTrack(userId))
      .groupBy(tracks.id)
      .orderBy(tracks.createdAt, tracks.id);
  }
  const countTracks = (tx: Transaction, trackId?: string) =>
    tx.$count(tracks, and(readableTrack(userId), trackId ? eq(tracks.id, trackId) : undefined));
  return {
    async getLessonNextStep(
      {
        lesson,
        readAt,
        next,
      }: {
        lesson: { id: string; topicId: string };
        readAt: Date | null;
        next?: { id: string };
      },
      trackId?: string,
    ) {
      const now = new Date();
      const readingLessonId = readAt ? undefined : lesson.id;
      if (readAt) await enrollLevelOneReviews(db, userId, now);
      return db.transaction(
        async (tx) => {
          const review = await nextDueReview(tx, userId, dueBefore(now), {
            trackId,
            topicId: trackId ? undefined : lesson.topicId,
            readingLessonId,
          });
          const secondaryReview = review && {
            topicId: review.memberTopicId ?? review.topicId,
            title: review.title,
            href: review.href,
          };
          async function primary() {
            if (next) return { kind: "study", lessonId: next.id, topicId: lesson.topicId } as const;
            if (trackId) {
              const rows = await trackStudyTopics(tx, userId, [trackId], readingLessonId);
              const { action, topic } = trackNextActionWithTopic(rows);
              if (action.kind === "lesson" && topic)
                return {
                  kind: "study",
                  lessonId: action.lessonId,
                  topicId: topic.topic.id,
                } as const;
              if (action.kind === "awaiting_author")
                return { kind: "awaiting_author", topicId: topic?.topic.id } as const;
            }
            return { kind: "plan" } as const;
          }
          return { nextStep: await primary(), secondaryReview: secondaryReview ?? null };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    async getNextStepState(trackId?: string) {
      const now = new Date();
      await enrollLevelOneReviews(db, userId, now);
      return db.transaction(
        async (tx) => {
          const trackCount = await countTracks(tx, trackId);
          const topicCount = trackId
            ? await tx.$count(
                trackTopics,
                and(
                  sql`(${trackTopics.userId}=${userId} or ${enrolledTrack(userId, trackTopics.trackId)})`,
                  eq(trackTopics.trackId, trackId),
                ),
              )
            : await tx.$count(topics, eq(topics.userId, userId));
          const { nextStep, secondaryReview, continueTrack, profile, openGrills, dueReviewsCount } =
            await learningNextStep(tx, userId, trackCount, dueBefore(now), trackId);
          const state = {
            onboarded: !!profile?.onboardedAt,
            tracks: trackCount,
            topics: topicCount,
            openGrills,
            dueReviews: dueReviewsCount,
          };
          const suggestions =
            nextStep.kind === "study"
              ? await catalogForUser(tx, userId).suggestedTopics(
                  15,
                  continueTrack ? nextStep.topic.trackId : trackId,
                )
              : [];
          return { nextStep, secondaryReview, state, suggestions, profile, trackId };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    async getDashboardOnboarding() {
      const { rows } = await db.execute<{ hasTrack: boolean; hasConnectedAgent: boolean }>(
        sql`select (exists(select 1 from ${tracks} where ${tracks.userId}=${userId})
          or exists(select 1 from ${enrollments} where ${enrollments.userId}=${userId}
            and ${enrollments.leftAt} is null)) as "hasTrack",
          (${connectedAgent("author")}) as "hasConnectedAgent"`,
      );
      return rows[0]!;
    },
    async getDashboard() {
      const now = new Date();
      await enrollLevelOneReviews(db, userId, now);
      return db.transaction(
        async (tx) => {
          const perTrack = await trackProgress(tx);
          const before = dueBefore(now);
          const { activeTrackId, continueTrack, nextStep, secondaryReview, dueReviewsCount } =
            await learningNextStep(tx, userId, perTrack.length, before);
          const {
            rows: [connection],
          } = await tx.execute<{ connected: boolean; learner: boolean }>(
            sql`select (${connectedAgent("author")}) as connected, (${connectedAgent("learner")}) as learner`,
          );
          return {
            activeTrackId,
            continueTrack,
            nextStep,
            secondaryReview,
            hasConnectedAgent: connection!.connected,
            hasLearnerAgent: connection!.learner,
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
          const perTrack = await trackProgress(tx);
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
    getTrackProgress: (ref: CatalogKey) => readTrackProgress(ref, trackProgressSummary),
    getProgrammeProgress: (ref: CatalogKey) => readTrackProgress(ref, programmeProgress),
    async getProgress() {
      await enrollLevelOneReviews(db, userId, new Date());
      return db.transaction(
        async (tx) => {
          const level = sql<MasteryLevel>`coalesce(${topicMastery.level},0)`;
          const readable = await tx
            .select({
              topicId: topics.id,
              slug: topics.slug,
              owned: eq(topics.userId, userId),
              level,
            })
            .from(topics)
            .leftJoin(
              topicMastery,
              and(
                eq(topicMastery.userId, userId),
                eq(topicMastery.topicId, anchorIdForSlug(userId, topics.slug)),
              ),
            )
            .where(readableTopic(userId, topics.userId, topics.id))
            .orderBy(topics.slug, topics.id);
          const masteryDistribution = [0, 0, 0, 0, 0];
          const perTrack = await trackProgress(tx);
          const perTopic = readable.map(({ owned, ...row }) => {
            if (owned) masteryDistribution[row.level] = masteryDistribution[row.level]! + 1;
            return row;
          });
          const dueReviewsCount = await tx.$count(
            reviewItems,
            and(eq(reviewItems.userId, userId), lt(reviewItems.dueAt, dueBefore(new Date()))),
          );
          const recentQuizAttempts = await tx
            .select(quizAttemptColumns)
            .from(quizAttempts)
            .where(eq(quizAttempts.userId, userId))
            .orderBy(desc(quizAttempts.createdAt), quizAttempts.id)
            .limit(10);
          const reasks = recentQuizAttempts.length
            ? await tx
                .select()
                .from(quizReasks)
                .where(
                  and(
                    eq(quizReasks.userId, userId),
                    inArray(
                      quizReasks.attemptId,
                      recentQuizAttempts.map((a) => a.id),
                    ),
                  ),
                )
                .orderBy(quizReasks.position)
            : [];
          const byAttempt = Map.groupBy(reasks, (r) => r.attemptId);
          const openGrills = await openGrillCounts(tx, userId);
          return {
            masteryDistribution,
            perTrack,
            perTopic,
            dueReviewsCount,
            recentQuizAttempts: recentQuizAttempts.map((a) => ({
              ...a,
              reasks: (byAttempt.get(a.id) ?? []).map((r) => ({
                questionIndex: r.questionIndex,
                variant: r.variant,
                correct: r.correct,
                response:
                  r.choice === null
                    ? { unknown: true }
                    : { choice: r.choice, ...(r.confidence && { confidence: r.confidence }) },
              })),
            })),
            recentExerciseAttempts: await recentExerciseAttempts(tx, userId),
            openGrills,
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
