import { trackExerciseList } from "./track-exercise-practice.ts";
import { isTopicComplete, matchesQuiz, type Block } from "@startodel/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import { trackStudyTopics } from "./catalog.ts";
import { readableTopic, workspaceTrack } from "./enrollment.ts";
import { latestQuizAttempts } from "./lessons.ts";
import { learningNextStep } from "./next-step.ts";
import type { CatalogKey, Transaction } from "./owned.ts";
import { reviewsBefore } from "./practice.ts";
import { lessons, topics, trackTopics } from "./schema.ts";

type Material = { id: string; topicId: string; blocks: Block[] };

async function quizMistakes(tx: Transaction, userId: string, material: Material[]) {
  const latest = await latestQuizAttempts(
    tx,
    userId,
    material.map((lesson) => lesson.id),
  );
  const attempts = Map.groupBy(latest, (attempt) => attempt.lessonId);
  return material.flatMap(({ id: lessonId, topicId, blocks }) =>
    blocks.flatMap((block) => {
      if (block.type !== "quiz") return [];
      const attempt = attempts.get(lessonId)?.find((row) => row.blockId === block.id);
      if (!attempt || !matchesQuiz(block.questions, attempt)) return [];
      return attempt.questionResults.flatMap(
        ({ correct, chosen, unknown, confidence }, questionIndex) =>
          correct
            ? []
            : [
                {
                  lessonId,
                  topicId,
                  blockId: block.id,
                  questionIndex,
                  prompt: block.questions[questionIndex]!.prompt,
                  chosen,
                  unknown: !!unknown,
                  confidence,
                },
              ],
      );
    }),
  );
}

// The Programme renders navigation, not quiz mistakes, exercise outcomes or mastery totals.
export async function programmeProgress(
  tx: Transaction,
  userId: string,
  ref: CatalogKey,
  before: Date,
) {
  const [track] = await workspaceTrack(tx, userId, ref);
  if (!track) return;
  // Match personal review anchors by slug, including an enrolled author's Topics.
  const slugs = tx
    .select({ slug: topics.slug })
    .from(trackTopics)
    .innerJoin(
      topics,
      and(eq(topics.userId, trackTopics.userId), eq(topics.id, trackTopics.topicId)),
    )
    .where(eq(trackTopics.trackId, track.id));
  const reviews = await reviewsBefore(tx, userId, before, slugs);
  const { nextStep } = await learningNextStep(tx, userId, 1, before, track.id);
  return {
    trackSlug: track.slug,
    nextStep,
    dueReviews: reviews.map(({ topicId, title, hasQuiz }) => ({ topicId, title, hasQuiz })),
  };
}

export async function trackProgressSummary(
  tx: Transaction,
  userId: string,
  ref: CatalogKey,
  before: Date,
) {
  const [track] = await workspaceTrack(tx, userId, ref);
  if (!track) return;
  const members = await trackStudyTopics(tx, userId, [track.id]);
  const ids = members.map(({ topic }) => topic.id);
  const material = await tx
    .select({
      id: lessons.id,
      topicId: lessons.topicId,
      blocks: sql<Block[]>`jsonb_path_query_array(${lessons.blocks}, '$[*] ? (@.type == "quiz")')`,
    })
    .from(lessons)
    .where(
      and(inArray(lessons.topicId, ids), readableTopic(userId, lessons.userId, lessons.topicId)),
    )
    .orderBy(lessons.position, lessons.id);
  const byTopic = Map.groupBy(material, (lesson) => lesson.topicId);
  const ordered = ids.flatMap((id) => byTopic.get(id) ?? []);
  const perTopic = members.map(({ topic, level, readCount, lessonCount }) => ({
    topicId: topic.id,
    slug: topic.slug,
    title: topic.title,
    level,
    readCount,
    lessonCount,
  }));
  const reviews = await reviewsBefore(
    tx,
    userId,
    before,
    perTopic.map((row) => row.slug),
  );
  const { nextStep } = await learningNextStep(tx, userId, 1, before, track.id);
  const practiceTasks = await trackExerciseList(tx, userId, track.id);
  return {
    trackExercises: {
      total: practiceTasks.length,
      solved: practiceTasks.filter((row) => row.outcome === "solved").length,
      solvedWithHelp: practiceTasks.filter((row) => row.outcome === "solved-with-help").length,
    },
    perTrack: [
      {
        trackId: track.id,
        trackSlug: track.slug,
        title: track.title,
        total: members.length,
        completed: members.filter(isTopicComplete).length,
        readCount: members.reduce((total, row) => total + row.readCount, 0),
        lessonCount: members.reduce((total, row) => total + row.lessonCount, 0),
      },
    ],
    perTopic,
    quizMistakes: await quizMistakes(tx, userId, ordered),
    dueReviews: reviews.map(({ topicId, title, box, dueAt, hasQuiz }) => ({
      topicId,
      title,
      box,
      dueAt,
      hasQuiz,
    })),
    nextStep,
  };
}
