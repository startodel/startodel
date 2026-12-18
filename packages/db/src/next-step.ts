import { readableTrack } from "./enrollment.ts";
import { classifyReading, isTopicComplete, trackNextActionWithTopic } from "@startodel/core";
import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import { nextStudyTopic, nextUnwrittenTopic, trackStudyTopics } from "./catalog.ts";
import { nextDueReview } from "./practice.ts";
import type { Transaction } from "./owned.ts";
import {
  grillQuestions,
  grillSessions,
  lessons,
  lessonProgress,
  profiles,
  tracks,
  trackExercises,
  trackExerciseOutcomes,
  trackTopics,
} from "./schema.ts";

export function openGrillCounts(tx: Transaction, userId: string, trackId?: string) {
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

async function activeTrack(tx: Transaction, userId: string, trackId?: string) {
  const studied = await tx
    .select({ id: tracks.id, slug: tracks.slug, title: tracks.title })
    .from(tracks)
    .innerJoin(
      trackTopics,
      and(eq(trackTopics.userId, tracks.userId), eq(trackTopics.trackId, tracks.id)),
    )
    .innerJoin(
      lessons,
      and(eq(lessons.userId, tracks.userId), eq(lessons.topicId, trackTopics.topicId)),
    )
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
    )
    .where(
      and(
        readableTrack(userId),
        isNotNull(lessonProgress.readAt),
        trackId ? eq(tracks.id, trackId) : undefined,
      ),
    )
    .groupBy(tracks.id)
    .orderBy(sql`max(${lessonProgress.readAt}) desc`, desc(tracks.createdAt), desc(tracks.id));
  if (!studied.length) return null;
  // Load graph rows in one batch, then visit studied Tracks most recent first.
  const members = await trackStudyTopics(
    tx,
    userId,
    studied.map((t) => t.id),
  );
  const byTrack = Map.groupBy(members, (m) => m.trackId);
  for (const track of studied) {
    const rows = byTrack.get(track.id);
    if (!rows?.length) continue;
    const { action: nextAction, topic: member } = trackNextActionWithTopic(rows);
    if (nextAction.kind === "finished") continue;
    const topic = member && {
      id: member.topic.id,
      slug: member.topic.slug,
      title: member.topic.title,
      trackId: track.id,
      trackSlug: track.slug,
    };
    if (nextAction.kind === "awaiting_author") {
      const target = topic ? { topic } : { topic: null, track };
      return {
        trackId: track.id,
        nextStep: { kind: "awaiting_author", ...target } as const,
        card: null,
      };
    }
    if (!topic || member.firstUnreadId !== nextAction.lessonId) continue;
    return {
      trackId: track.id,
      nextStep: { kind: "study", topic: { ...topic, firstLessonId: nextAction.lessonId } } as const,
      card: {
        title: track.title,
        slug: track.slug,
        completed: rows.filter(isTopicComplete).length,
        total: rows.length,
        lessonId: nextAction.lessonId,
      },
    };
  }
  return null;
}

async function readingClass(tx: Transaction, userId: string, trackId?: string) {
  const available = await tx
    .select({ id: tracks.id })
    .from(tracks)
    .where(and(readableTrack(userId), trackId ? eq(tracks.id, trackId) : undefined));
  if (!available.length) return "empty" as const;
  const members = await trackStudyTopics(
    tx,
    userId,
    available.map((track) => track.id),
  );
  return classifyReading(members);
}

/** A readable Track that still has an open optional Exercise. Prefer the one read most recently. */
async function openPractice(tx: Transaction, userId: string, trackId?: string) {
  const unsolved =
    sql<number>`count(distinct ${trackExercises.id}) filter (where ${trackExerciseOutcomes.outcome} is null)`.mapWith(
      Number,
    );
  const [row] = await tx
    .select({ slug: tracks.slug, title: tracks.title, unsolved })
    .from(tracks)
    .innerJoin(
      trackExercises,
      and(eq(trackExercises.userId, tracks.userId), eq(trackExercises.trackId, tracks.id)),
    )
    .leftJoin(
      trackExerciseOutcomes,
      and(
        eq(trackExerciseOutcomes.userId, userId),
        eq(trackExerciseOutcomes.exerciseId, trackExercises.id),
      ),
    )
    .leftJoin(
      trackTopics,
      and(eq(trackTopics.userId, tracks.userId), eq(trackTopics.trackId, tracks.id)),
    )
    .leftJoin(
      lessons,
      and(eq(lessons.userId, tracks.userId), eq(lessons.topicId, trackTopics.topicId)),
    )
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
    )
    .where(and(readableTrack(userId), trackId ? eq(tracks.id, trackId) : undefined))
    .groupBy(tracks.id, tracks.slug, tracks.title, tracks.createdAt)
    .having(
      sql`count(distinct ${trackExercises.id}) filter (where ${trackExerciseOutcomes.outcome} is null) > 0`,
    )
    .orderBy(
      sql`max(${lessonProgress.readAt}) desc nulls last`,
      desc(tracks.createdAt),
      desc(tracks.id),
    )
    .limit(1);
  return row ?? null;
}

export async function learningNextStep(
  tx: Transaction,
  userId: string,
  trackCount: number,
  dueBefore: Date,
  trackId?: string,
) {
  const [profile] = await tx
    .select({
      onboardedAt: profiles.onboardedAt,
      experience: profiles.experience,
      yearsOfExperience: profiles.yearsOfExperience,
      stack: profiles.stack,
      goals: profiles.goals,
      notes: profiles.notes,
      preferredLanguage: profiles.preferredLanguage,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId));
  const grills = await openGrillCounts(tx, userId, trackId);
  const active = await activeTrack(tx, userId, trackId);
  const review = await nextDueReview(tx, userId, dueBefore, {
    activeTrackId: active?.trackId,
    trackId,
  });

  async function primary() {
    if (!trackCount) return { kind: "first-track" } as const;
    const grill = grills.find((g) => !g.questionCount || g.judged < g.questionCount);
    if (grill)
      return {
        kind: "grill",
        id: grill.id,
        title: grill.title,
        unanswered: grill.questionCount - grill.answered,
        waiting: grill.answered - grill.judged,
      } as const;
    if (review?.href && (!active || review.inTrack)) {
      return {
        kind: "review",
        topicId: review.topicId,
        title: review.title,
        href: review.href,
      } as const;
    }
    if (active) return active.nextStep;
    const topic = await nextStudyTopic(tx, userId, trackId);
    if (topic) return { kind: "study", topic } as const;
    const unwritten = await nextUnwrittenTopic(tx, userId, trackId);
    if (unwritten) return { kind: "awaiting_author", topic: unwritten } as const;
    if ((await readingClass(tx, userId, trackId)) === "complete")
      return { kind: "complete" as const, practice: await openPractice(tx, userId, trackId) };
    return { kind: "plan" } as const;
  }
  const nextStep = await primary();
  const secondaryReview =
    active &&
    review?.outsideTrack &&
    (nextStep.kind === "study" || nextStep.kind === "awaiting_author" || nextStep.kind === "review")
      ? { count: review.outsideTrack, href: "/reviews" }
      : null;
  return {
    nextStep,
    secondaryReview,
    // An active Track waiting for its author has no Lesson to resume.
    activeTrackId: active?.trackId ?? null,
    continueTrack: active?.card ?? null,
    profile,
    openGrills: grills.length,
    dueReviewsCount: review?.total ?? 0,
  };
}
