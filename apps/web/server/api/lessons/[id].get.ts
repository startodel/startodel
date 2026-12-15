import { runnerConfigured } from "../../lib/runner";
import {
  publicLessonBlock,
  quizAnswerFeedback,
  quizQuestionHash,
  type Block,
} from "@startodel/core";
import { defineHandler } from "nuxt/server";
import { userData } from "../../lib/database";
import {
  learnerExerciseAttempt,
  presentLessonPage,
  requestTrackRef,
  requestUiLocale,
  type UserData,
} from "../../lib/reading";
import { found, rowId } from "../../utils/input";

type Quiz = Extract<Block, { type: "quiz" }>;

type SavedAttempt = Awaited<ReturnType<UserData["latestQuizAttempts"]>>[number];

function quizzesById(blocks: Block[]) {
  return new Map(blocks.filter((block) => block.type === "quiz").map((quiz) => [quiz.id, quiz]));
}

function reviewForAttempt(
  original: Quiz,
  presented: Quiz,
  { answers, questionResults, ...score }: SavedAttempt,
) {
  const matches =
    answers.length === original.questions.length &&
    questionResults.length === original.questions.length &&
    original.questions.every((q, i) => quizQuestionHash(q) === questionResults[i]?.hash);
  return {
    ...score,
    ...(matches && {
      answers,
      questionResults,
      perQuestion: questionResults.map((q) => q.correct),
      feedback: presented.questions.map((q, i) => quizAnswerFeedback(q, answers[i]!)),
    }),
  };
}

export default defineHandler(async (event) => {
  const data = await userData(event);
  const details = found(await data.getLessonDetails(rowId(event)));
  const [page, exerciseAttempts, quizAttempts] = await Promise.all([
    presentLessonPage(data, details, requestTrackRef(event), requestUiLocale(event)),
    data.latestExerciseAttempts(details.lesson.id),
    data.latestQuizAttempts(details.lesson.id),
  ]);
  const originals = quizzesById(details.lesson.blocks);
  const presented = quizzesById(page.lesson.blocks);
  return {
    ...page,
    runnerAvailable: runnerConfigured(useRuntimeConfig()),
    exerciseAttempts: exerciseAttempts.map(learnerExerciseAttempt),
    quizAttempts: quizAttempts.flatMap((attempt) => {
      const original = originals.get(attempt.blockId);
      const quiz = presented.get(attempt.blockId);
      return original && quiz ? [reviewForAttempt(original, quiz, attempt)] : [];
    }),
    solutionBlockIds: page.lesson.blocks.flatMap((block) =>
      block.type === "exercise" && ("statement" in block || block.solution) ? [block.id] : [],
    ),
    lesson: { ...page.lesson, blocks: page.lesson.blocks.map(publicLessonBlock) },
  };
});
