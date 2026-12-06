import { createHash, randomInt } from "node:crypto";
import { env } from "node:process";
import {
  endOfCalendarDay,
  publicQuizQuestion,
  practiceVerdict,
  type MasteryLevel,
  type QuizAnswers,
  type QuizReasks,
} from "@startodel/core";
import { and, desc, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId, type Transaction } from "./owned.ts";
import { raiseMastery, recordQuizAttempt } from "./lessons.ts";
import { enrollLevelOneReviews, recordReview } from "./mastery.ts";
import { lessons, reviewItems, topicMastery, topics, trackTopics } from "./schema.ts";

type Submission = { lessonId: string; blockId: string; answers: QuizAnswers; reasks?: QuizReasks };

async function practiceContent(tx: Transaction, userId: string, topicId: string, lock: boolean) {
  if (lock) {
    const [topic] = await tx
      .select({ id: topics.id })
      .from(topics)
      .where(ownedId(topics, userId, topicId))
      .for("update");
    if (!topic) return;
  }
  const [item] = await tx
    .select({ title: topics.title, version: sql<string>`${reviewItems}.xmin::text` })
    .from(topics)
    .innerJoin(reviewItems, and(eq(reviewItems.userId, userId), eq(reviewItems.topicId, topics.id)))
    .where(ownedId(topics, userId, topicId));
  if (!item) return;
  const lessonQuery = tx
    .select({ id: lessons.id, blocks: lessons.blocks, version: sql<string>`${lessons}.xmin::text` })
    .from(lessons)
    .where(and(eq(lessons.userId, userId), eq(lessons.topicId, topicId)))
    .orderBy(lessons.id);
  const rows = await (lock ? lessonQuery.for("share") : lessonQuery);
  const quizzes = rows.flatMap((lesson) =>
    lesson.blocks.flatMap((block) =>
      block.type === "quiz" ? [{ lessonId: lesson.id, quiz: block }] : [],
    ),
  );
  if (!quizzes.length) return;
  const revision = createHash("sha256")
    .update(JSON.stringify([item.version, rows.map((row) => [row.id, row.version])]))
    .digest("hex");
  return { title: item.title, revision, quizzes };
}

const topicHasQuiz = (userId: string) =>
  sql<boolean>`exists(select 1 from ${lessons} where ${lessons.userId}=${userId} and ${lessons.topicId}=${topics.id} and ${lessons.blocks} @> '[{"type":"quiz"}]'::jsonb)`;

export async function nextDueReview(
  db: Connection,
  userId: string,
  until: Date,
  activeTrackId?: string,
  scope?: string,
) {
  const trackId = scope ?? activeTrackId;
  const inTrack = isNotNull(trackTopics.topicId);
  const [review] = await db
    .select({
      topicId: topics.id,
      title: topics.title,
      hasQuiz: topicHasQuiz(userId),
      inTrack: sql<boolean>`${inTrack}`,
      total: sql<number>`count(*) over ()`.mapWith(Number),
      outsideTrack:
        sql<number>`count(*) filter (where ${trackTopics.topicId} is null) over ()`.mapWith(Number),
    })
    .from(reviewItems)
    .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, reviewItems.topicId)))
    .leftJoin(
      trackTopics,
      and(
        eq(trackTopics.userId, userId),
        eq(trackTopics.topicId, topics.id),
        trackId ? eq(trackTopics.trackId, trackId) : sql`false`,
      ),
    )
    .where(
      and(
        eq(reviewItems.userId, userId),
        lte(reviewItems.dueAt, until),
        scope ? inTrack : undefined,
      ),
    )
    .orderBy(desc(inTrack), reviewItems.dueAt, topics.id)
    .limit(1);
  return review;
}

export function reviewsThrough(db: Connection, userId: string, until: Date) {
  return db
    .select({
      topicId: topics.id,
      title: topics.title,
      level: sql<MasteryLevel>`coalesce(${topicMastery.level},0)`,
      box: reviewItems.box,
      dueAt: reviewItems.dueAt,
      lastResult: reviewItems.lastResult,
      reason: reviewItems.reason,
      practiceCorrect: reviewItems.practiceCorrect,
      practiceTotal: reviewItems.practiceTotal,
      hasQuiz: topicHasQuiz(userId),
    })
    .from(reviewItems)
    .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, reviewItems.topicId)))
    .leftJoin(
      topicMastery,
      and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topics.id)),
    )
    .where(and(eq(reviewItems.userId, userId), lte(reviewItems.dueAt, until)))
    .orderBy(reviewItems.dueAt, topics.id);
}

function practiceIndex(limit: number) {
  const seed = env.SCREENSHOT_SEED;
  if (seed === undefined || (env.NODE_ENV !== "test" && env.NODE_ENV !== "development"))
    return randomInt(limit);
  const digest = createHash("sha256")
    .update(seed + ":" + limit)
    .digest();
  return digest.readUInt32BE() % limit;
}

function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = practiceIndex(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

export function practiceForUser(db: Connection, userId: string, timeZone = "UTC") {
  return {
    async listReviews(now = new Date()) {
      await enrollLevelOneReviews(db, userId, now);
      const dueBy = endOfCalendarDay(now, timeZone);
      const rows = await reviewsThrough(db, userId, endOfCalendarDay(now, timeZone, 6));
      return {
        due: rows.filter((r) => r.dueAt <= dueBy),
        upcoming: rows.filter((r) => r.dueAt > dueBy),
      };
    },
    getPractice(topicId: string) {
      return db.transaction(
        async (tx) => {
          const content = await practiceContent(tx, userId, topicId, false);
          if (!content) return;
          const questions = content.quizzes.flatMap(({ lessonId, quiz }) =>
            quiz.questions.map((question, index) => ({
              lessonId,
              blockId: quiz.id,
              index,
              ...publicQuizQuestion(question),
              optionOrder: shuffle(question.options.map((_, i) => i)),
            })),
          );
          return {
            title: content.title,
            revision: content.revision,
            questions: shuffle(questions),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    submitPractice(topicId: string, revision: string, answers: Submission[]) {
      return db.transaction(async (tx) => {
        const content = await practiceContent(tx, userId, topicId, true);
        if (!content) return;
        if (content.revision !== revision) return "stale" as const;
        const submitted = new Map(answers.map((a) => [a.lessonId + "/" + a.blockId, a]));
        const expected = new Set(
          content.quizzes.map(({ lessonId, quiz }) => lessonId + "/" + quiz.id),
        );
        if ([...submitted.keys()].some((key) => !expected.has(key))) return undefined;
        if (answers.length !== content.quizzes.length || submitted.size !== answers.length)
          throw new RangeError("Expected one submission per Quiz");
        const results = [];
        let correct = 0,
          total = 0,
          unknown = 0;
        for (const { lessonId, quiz } of content.quizzes) {
          const submission = submitted.get(lessonId + "/" + quiz.id)!;
          const attempt = await recordQuizAttempt(
            tx,
            userId,
            lessonId,
            quiz,
            submission.answers,
            "ui",
            "practice",
            submission.reasks,
          );
          correct += attempt.correct;
          total += attempt.total;
          unknown += attempt.answers.filter((choice) => choice === null).length;
          results.push({
            lessonId,
            blockId: quiz.id,
            reasks: attempt.reasks,
            perQuestion: attempt.perQuestion,
            feedback: attempt.feedback,
            questionResults: attempt.questionResults,
          });
        }
        const mastery = await raiseMastery(tx, userId, topicId);
        const verdict = practiceVerdict(correct, total, unknown);
        const review = await recordReview(tx, userId, topicId, verdict, {
          correct,
          total,
          mastery,
        });
        return {
          results,
          correct,
          total,
          verdict,
          box: review!.box,
          dueAt: review!.dueAt,
          mastery,
        };
      });
    },
  };
}
