import { trackExerciseList } from "./track-exercise-practice.ts";
import { isTopicComplete, matchesQuiz, type Block } from "@startodel/core";
import { and, inArray, sql } from "drizzle-orm";
import { trackStudyTopics } from "./catalog.ts";
import { readableTopic, workspaceTrack } from "./enrollment.ts";
import { latestQuizAttempts } from "./lessons.ts";
import { learningNextStep } from "./next-step.ts";
import type { CatalogKey, Transaction } from "./owned.ts";
import { reviewsBefore } from "./practice.ts";
import { exerciseStepStates, exerciseTitle, practiceLevels } from "./practice-queue.ts";
import { lessons } from "./schema.ts";

type ExerciseRef = { topicId: string; lessonId: string; blockId: string; title: string };
type Material = { id: string; topicId: string; blocks: Block[] };

async function exerciseProgress(
  tx: Transaction,
  userId: string,
  material: Material[],
  before: Date,
) {
  const tasks = material.flatMap(({ id: lessonId, topicId, blocks }) =>
    blocks.flatMap((block) => (block.type === "exercise" ? [{ lessonId, topicId, block }] : [])),
  );
  const states = await exerciseStepStates(tx, userId, tasks);
  const exercises: Record<"solved" | "deferred" | "attempted" | "notStarted", ExerciseRef[]> = {
    solved: [],
    deferred: [],
    attempted: [],
    notStarted: [],
  };
  const queued = [];
  for (const [index, steps] of states) {
    const { lessonId, topicId, block } = tasks[index]!;
    const exercise = { lessonId, topicId, blockId: block.id, title: exerciseTitle(block) };
    // A queued Step without an assessment takes precedence over partial progress elsewhere.
    if (steps.every((step) => step.assessment === "got-it")) exercises.solved.push(exercise);
    else if (
      steps.some(
        (step) => step.box !== null && (step.assessment === null || step.assessment === "pending"),
      )
    )
      exercises.deferred.push(exercise);
    else if (steps.some((step) => step.assessment !== null)) exercises.attempted.push(exercise);
    else exercises.notStarted.push(exercise);

    for (const { stepId, box, dueAt, assessment } of steps) {
      if (box !== null && dueAt)
        queued.push({
          ...exercise,
          stepId,
          box,
          dueAt: new Date(dueAt),
          solved: assessment === "got-it",
        });
    }
  }
  return {
    exercises,
    practice: practiceLevels(queued),
    dueExerciseSteps: queued
      .filter((step) => step.dueAt < before)
      .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime()),
  };
}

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
      blocks: sql<
        Block[]
      >`jsonb_path_query_array(${lessons.blocks}, '$[*] ? (@.type == "quiz" || @.type == "exercise")')`,
    })
    .from(lessons)
    .where(
      and(inArray(lessons.topicId, ids), readableTopic(userId, lessons.userId, lessons.topicId)),
    )
    .orderBy(lessons.position, lessons.id);
  const byTopic = Map.groupBy(material, (lesson) => lesson.topicId);
  const ordered = ids.flatMap((id) => byTopic.get(id) ?? []);
  const { exercises, practice, dueExerciseSteps } = await exerciseProgress(
    tx,
    userId,
    ordered,
    before,
  );
  const perTopic = members.map(({ topic, level, readCount, lessonCount }) => ({
    topicId: topic.id,
    slug: topic.slug,
    title: topic.title,
    level,
    readCount,
    lessonCount,
    ...practice(topic.id),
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
    exercises,
    dueReviews: reviews.map(({ topicId, title, box, dueAt, hasQuiz }) => ({
      topicId,
      title,
      box,
      dueAt,
      hasQuiz,
    })),
    nextStep,
    dueExerciseSteps,
  };
}
