import {
  lockStudyTopics,
  studyTopicsForAnchor,
  readableTrack,
  readableLesson,
  anchorIdForSlug,
} from "./enrollment.ts";
import { createHash, randomInt } from "node:crypto";
import { env } from "node:process";
import {
  applyLessonTranslation,
  quizAnswerFeedback,
  calendarDay,
  checkQuizResponse,
  translationStatus,
  type QuizResponse,
  startOfNextLocalDay,
  learnerQuizQuestion,
  practiceVerdict,
  shufflePractice,
  type LessonBlocks,
  type LessonTranslationBlocks,
  type MasteryLevel,
  type QuizAnswers,
  type QuizReasks,
} from "@startodel/core";
import {
  and,
  desc,
  eq,
  exists,
  inArray,
  notInArray,
  isNotNull,
  lt,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId, type Transaction } from "./owned.ts";
import { quizTranslationVersion, readableTopicTranslation } from "./translations.ts";
import { earnedLessonMastery, raiseMastery, recordQuizAttempt } from "./lessons.ts";
import { enrollLevelOneReviews, levelOneReviewTopics, recordReview } from "./mastery.ts";
import {
  lessonTranslations,
  lessons,
  quizAttempts,
  reviewResults,
  reviewItems,
  topicMastery,
  topics,
  tracks,
  trackTopics,
  type PracticeReceipt,
} from "./schema.ts";

type Submission = { lessonId: string; blockId: string; answers: QuizAnswers; reasks?: QuizReasks };

async function lockPracticeTopic(tx: Transaction, userId: string, topicId: string) {
  await lockStudyTopics(
    tx,
    userId,
    sql`${trackTopics.topicId} in (${studyTopicsForAnchor(userId, topicId)})`,
  );
  const [topic] = await tx
    .select({ id: topics.id })
    .from(topics)
    .where(ownedId(topics, userId, topicId))
    .for("update");
  return topic;
}

async function practiceContent(
  tx: Transaction,
  userId: string,
  topicId: string,
  lock: boolean,
  language?: string,
  trackId?: string,
  target?: Pick<Submission, "lessonId" | "blockId">,
) {
  const [item] = await tx
    .select({ title: topics.title, version: sql<string>`${reviewItems}.xmin::text` })
    .from(topics)
    .innerJoin(reviewItems, and(eq(reviewItems.userId, userId), eq(reviewItems.topicId, topics.id)))
    .where(ownedId(topics, userId, topicId));
  if (!item) return;
  // Even a single-answer check needs every visible row version, but only the
  // selected Quiz and its overlay need to cross the database boundary.
  const scope = sql`${lessons.topicId} in (${studyTopicsForAnchor(userId, topicId)})`;
  const lessonQuery = tx
    .select({
      id: lessons.id,
      topicId: lessons.topicId,
      blocks: target
        ? sql<LessonBlocks>`case when ${lessons.id} = ${target.lessonId} then
            jsonb_path_query_array(${lessons.blocks}, '$[*] ? (@.type == "quiz" && @.id == $id)',
              jsonb_build_object('id', ${target.blockId}::text))
            else '[]'::jsonb end`
        : lessons.blocks,
      language: lessons.language,
      revision: lessons.revision,
      overlay: target
        ? sql<LessonTranslationBlocks | null>`case when ${lessons.id} = ${target.lessonId} then
            (select jsonb_build_object(${target.blockId}::text, b)
               from (select ${lessonTranslations.blocks} -> ${target.blockId}::text as b) overlay
               where b->>'type' = 'quiz')
            end`
        : lessonTranslations.blocks,
      sourceRevision: lessonTranslations.sourceRevision,
      overlayVersion: sql<string | null>`${lessonTranslations}.xmin::text`,
      version: sql<string>`${lessons}.xmin::text`,
    })
    .from(lessons)
    .leftJoin(
      lessonTranslations,
      and(
        eq(lessonTranslations.userId, lessons.userId),
        eq(lessonTranslations.lessonId, lessons.id),
        readableTopicTranslation(
          userId,
          lessons.userId,
          lessons.topicId,
          lessonTranslations.language,
          trackId,
        ),
        sql`${lessonTranslations.language} = ${language ?? ""} and ${lessonTranslations.language} <> ${lessons.language}`,
      ),
    )
    .where(scope)
    .orderBy(lessons.id);
  const rows = await (lock ? lessonQuery.for("share", { of: lessons }) : lessonQuery);
  const quizzes = rows.flatMap((lesson) => {
    const presented = applyLessonTranslation(
      lesson.blocks,
      lesson.overlay,
      lesson.sourceRevision === lesson.revision,
      undefined,
      { original: lesson.language, reading: language ?? lesson.language },
    );
    return lesson.blocks.flatMap((quiz, i) => {
      const shown = presented[i];
      return quiz.type === "quiz" && shown?.type === "quiz"
        ? [
            {
              lessonId: lesson.id,
              sourceTopicId: lesson.topicId,
              quiz,
              shown,
              translated: lesson.overlay?.[quiz.id]?.type === "quiz",
              translation: translationStatus(
                lesson.language,
                language,
                lesson.sourceRevision,
                lesson.revision,
              ),
            },
          ]
        : [];
    });
  });
  if (!quizzes.length) {
    if (!target) return;
    // A missing target in a changed Quiz group is stale; an empty group is not found.
    const [anyQuiz] = await tx
      .select({ id: lessons.id })
      .from(lessons)
      .where(and(scope, sql`${lessons.blocks} @> '[{"type":"quiz"}]'::jsonb`))
      .limit(1);
    if (!anyQuiz) return;
  }
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        item.version,
        rows.map((row) => [
          row.id,
          row.version,
          ...(row.overlayVersion ? [language, quizTranslationVersion(row.overlayVersion)] : []),
        ]),
      ]),
    )
    .digest("hex");
  return { title: item.title, revision, quizzes };
}

const topicHasQuiz = (userId: string) =>
  sql<boolean>`exists(select 1 from ${lessons} where ${lessons.topicId} in (${studyTopicsForAnchor(userId, topics.id)}) and ${lessons.blocks} @> '[{"type":"quiz"}]'::jsonb)`;

export async function nextDueReview(
  db: Transaction,
  userId: string,
  before: Date,
  {
    activeTrackId,
    trackId: scope,
    topicId,
    readingLessonId,
  }: {
    activeTrackId?: string;
    trackId?: string;
    topicId?: string;
    readingLessonId?: string;
  },
) {
  const trackId = scope ?? activeTrackId;
  const inTrack = isNotNull(trackTopics.topicId);
  const dueItems = db
    .select({ topicId: reviewItems.topicId, dueAt: reviewItems.dueAt })
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), lt(reviewItems.dueAt, before)));
  let unanchoredTopicId: string | undefined;
  if (readingLessonId) {
    const [lesson] = await db
      .select({
        topicId: lessons.topicId,
        anchorId: sql<string | null>`${anchorIdForSlug(userId, topics.slug)}`,
      })
      .from(lessons)
      .innerJoin(topics, eq(lessons.topicId, topics.id))
      .where(readableLesson(userId, readingLessonId));
    const earned =
      lesson && (await earnedLessonMastery(db, userId, lesson.topicId, readingLessonId));
    // The first enrolled read creates the learner's same-slug Topic. Until then the
    // author's Topic identifies the preview, and the Practice URL waits for the read.
    if (lesson && !lesson.anchorId && earned?.level === 1 && earned.hasQuiz) {
      unanchoredTopicId = lesson.topicId;
      dueItems.unionAll(
        db
          .select({ topicId: lessons.topicId, dueAt: sql<Date>`now()` })
          .from(lessons)
          .where(readableLesson(userId, readingLessonId)),
      );
    }
    const pending =
      lesson?.anchorId && earned
        ? { lessonId: readingLessonId, topicId: lesson.anchorId, earnedLevel: earned.level }
        : undefined;
    const eligible = levelOneReviewTopics(db, userId, undefined, pending).as("eligible");
    dueItems.unionAll(
      db.select({ topicId: eligible.topicId, dueAt: sql<Date>`now()` }).from(eligible),
    );
  }
  const due = dueItems.as("due");
  const [review] = await db
    .select({
      topicId: topics.id,
      title: topics.title,
      hasQuiz: topicHasQuiz(userId),
      memberTopicId: trackTopics.topicId,
      inTrack: sql<boolean>`${inTrack}`,
      trackSlug: tracks.slug,
      total: sql<number>`count(*) over ()`.mapWith(Number),
      outsideTrack:
        sql<number>`count(*) filter (where ${trackTopics.topicId} is null) over ()`.mapWith(Number),
    })
    .from(due)
    .innerJoin(
      topics,
      and(
        eq(topics.id, due.topicId),
        or(
          eq(topics.userId, userId),
          unanchoredTopicId ? eq(topics.id, unanchoredTopicId) : undefined,
        ),
      ),
    )
    .leftJoin(
      trackTopics,
      and(
        or(
          unanchoredTopicId ? eq(trackTopics.topicId, topics.id) : undefined,
          sql`${trackTopics.topicId} in (${studyTopicsForAnchor(userId, topics.id)})`,
        ),
        trackId ? eq(trackTopics.trackId, trackId) : sql`false`,
      ),
    )
    .leftJoin(tracks, and(readableTrack(userId), eq(tracks.id, trackTopics.trackId)))
    .where(and(scope ? inTrack : undefined, topicId ? eq(topics.id, topicId) : undefined))
    .orderBy(desc(inTrack), due.dueAt, topics.id)
    .limit(1);
  if (!review) return;
  const query = review.trackSlug ? "?track=" + encodeURIComponent(review.trackSlug) : "";
  return {
    ...review,
    href:
      review.topicId === unanchoredTopicId
        ? null
        : review.hasQuiz
          ? "/reviews/" + review.topicId + "/practice" + query
          : "/reviews",
  };
}

export function reviewsBefore(
  db: Connection,
  userId: string,
  before: Date,
  slugs?: string[] | SQLWrapper,
) {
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
    .where(
      and(
        eq(reviewItems.userId, userId),
        lt(reviewItems.dueAt, before),
        slugs && inArray(topics.slug, slugs),
      ),
    )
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

export function practiceForUser(db: Connection, userId: string, timeZone = "UTC") {
  return {
    async listReviews(now = new Date()) {
      await enrollLevelOneReviews(db, userId, now);
      const dueBefore = startOfNextLocalDay(now, timeZone);
      const rows = await reviewsBefore(db, userId, startOfNextLocalDay(now, timeZone, 6));
      return {
        today: calendarDay(now, timeZone),
        timeZone,
        due: rows.filter((r) => r.dueAt < dueBefore),
        upcoming: rows.filter((r) => r.dueAt >= dueBefore),
      };
    },
    getPractice(topicId: string, language?: string, trackId?: string) {
      return db.transaction(
        async (tx) => {
          const content = await practiceContent(tx, userId, topicId, false, language, trackId);
          if (!content) return;
          const questions = content.quizzes.flatMap(({ lessonId, shown: quiz }) =>
            quiz.questions.map((question, index) => ({
              lessonId,
              blockId: quiz.id,
              index,
              ...learnerQuizQuestion(question),
              optionOrder: shufflePractice(
                question.options.map((_, i) => i),
                practiceIndex,
              ),
            })),
          );
          return {
            title: content.title,
            revision: content.revision,
            questions: shufflePractice(questions, practiceIndex),
            translations: content.quizzes.map((q) => q.translation),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    checkPracticeAnswer(
      topicId: string,
      input: {
        revision: string;
        lessonId: string;
        blockId: string;
        questionIndex: number;
        response: QuizResponse;
      },
      language?: string,
      trackId?: string,
    ) {
      return db.transaction(
        async (tx) => {
          const content = await practiceContent(
            tx,
            userId,
            topicId,
            false,
            language,
            trackId,
            input,
          );
          if (!content) return;
          if (input.revision !== content.revision) return "stale" as const;
          const block = content.quizzes.find(
            (b) => b.lessonId === input.lessonId && b.quiz.id === input.blockId,
          );
          if (!block) return;
          const q = block.shown.questions[input.questionIndex];
          const feedback = checkQuizResponse(q, input.response);
          const variants = q?.variants;
          const variant =
            !feedback.correct && variants?.length ? practiceIndex(variants.length) : null;
          return {
            ...feedback,
            variant: variant === null ? null : { index: variant, ...variants![variant] },
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    submitPractice(
      topicId: string,
      revision: string,
      answers: Submission[],
      language?: string,
      trackId?: string,
      delivery?: { id: string; locale?: string; trackRef?: string },
    ) {
      return db.transaction(async (tx) => {
        if (!(await lockPracticeTopic(tx, userId, topicId))) return;
        const signature =
          delivery &&
          createHash("sha256")
            .update(
              JSON.stringify([
                revision,
                language,
                trackId,
                delivery.locale,
                delivery.trackRef,
                answers,
              ]),
            )
            .digest("hex");
        if (delivery) {
          const [saved] = await tx
            .select({
              receipt: reviewResults.receipt,
              correct: reviewResults.practiceCorrect,
              total: reviewResults.practiceTotal,
              verdict: reviewResults.verdict,
            })
            .from(reviewResults)
            .where(
              and(
                eq(reviewResults.userId, userId),
                eq(reviewResults.topicId, topicId),
                eq(reviewResults.submissionId, delivery.id),
              ),
            );
          if (saved?.receipt) {
            if (saved.receipt.signature !== signature) return "stale" as const;
            // Reuse the immutable attempt snapshots instead of retaining a second copy
            // of every question and choice. Withdrawn Lessons/translations are not replayable.
            const { results: parts, box, dueAt, mastery } = saved.receipt;
            const translated = parts.filter((p) => p.translated).map((p) => p.attemptId);
            const rows = await tx
              .select({
                attemptId: quizAttempts.id,
                lessonId: quizAttempts.lessonId,
                blockId: quizAttempts.blockId,
                questionResults: quizAttempts.questionResults,
              })
              .from(quizAttempts)
              .innerJoin(lessons, eq(lessons.id, quizAttempts.lessonId))
              .where(
                and(
                  eq(quizAttempts.userId, userId),
                  eq(quizAttempts.context, "practice"),
                  inArray(
                    quizAttempts.id,
                    parts.map((p) => p.attemptId),
                  ),
                  sql`${lessons.topicId} in (${studyTopicsForAnchor(userId, topicId)})`,
                  translated.length
                    ? or(
                        notInArray(quizAttempts.id, translated),
                        exists(
                          tx
                            .select({ id: lessonTranslations.lessonId })
                            .from(lessonTranslations)
                            .where(
                              and(
                                eq(lessonTranslations.lessonId, lessons.id),
                                sql`${lessonTranslations.language} = ${language ?? ""}::text`,
                                sql`${lessonTranslations.blocks} ? ${quizAttempts.blockId}`,
                                readableTopicTranslation(
                                  userId,
                                  lessons.userId,
                                  lessons.topicId,
                                  lessonTranslations.language,
                                  trackId,
                                ),
                              ),
                            ),
                        ),
                      )
                    : undefined,
                ),
              );
            if (rows.length !== parts.length) return;
            const attempts = new Map(rows.map((r) => [r.attemptId, r]));
            const results = parts.map(({ attemptId, feedback, perQuestion, reasks }) => {
              const { lessonId, blockId, questionResults } = attempts.get(attemptId)!;
              return { lessonId, blockId, questionResults, feedback, perQuestion, reasks };
            });
            return {
              results,
              box,
              dueAt: new Date(dueAt),
              mastery,
              correct: saved.correct!,
              total: saved.total!,
              verdict: saved.verdict,
            };
          }
        }
        const content = await practiceContent(tx, userId, topicId, true, language, trackId);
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
        const receiptResults: PracticeReceipt["results"] = [];
        let correct = 0,
          total = 0,
          unknown = 0;
        for (const { lessonId, quiz, shown, translated } of content.quizzes) {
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
          const detail = {
            reasks: attempt.reasks,
            perQuestion: attempt.perQuestion,
            feedback: shown.questions.map((q, i) => quizAnswerFeedback(q, attempt.answers[i]!)),
          };
          results.push({
            lessonId,
            blockId: quiz.id,
            ...detail,
            questionResults: attempt.questionResults,
          });
          if (delivery)
            receiptResults.push({
              attemptId: attempt.id,
              ...(translated && { translated: true }),
              ...detail,
            });
        }
        let mastery: MasteryLevel = 0;
        for (const sourceTopicId of new Set(content.quizzes.map((q) => q.sourceTopicId))) {
          mastery = await raiseMastery(tx, userId, topicId, sourceTopicId);
        }
        const verdict = practiceVerdict(correct, total, unknown);
        const review = await recordReview(tx, userId, topicId, verdict, {
          correct,
          total,
          mastery,
          delivery: delivery && {
            id: delivery.id,
            signature: signature!,
            results: receiptResults,
          },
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
