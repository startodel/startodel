import { publicBlock, type Block } from "@startodel/core";
import { defineHandler } from "nuxt/server";
import { userData } from "../../lib/database";
import { presentLessonPage, requestTrackRef, requestUiLocale } from "../../lib/reading";
import { found, rowId } from "../../utils/input";

type Quiz = Extract<Block, { type: "quiz" }>;

function reviewForAttempt(quiz: Quiz, answers: (number | null)[]) {
  if (answers.length !== quiz.questions.length) return {};
  return {
    perQuestion: answers.map((choice, i) =>
      choice === null ? null : choice === quiz.questions[i]!.correctIndex,
    ),
    feedback: quiz.questions.map(({ correctIndex, explanation }) => ({
      correctIndex,
      explanation,
    })),
  };
}

export default defineHandler(async (event) => {
  const data = await userData(event);
  const page = found(
    await presentLessonPage(data, rowId(event), requestTrackRef(event), requestUiLocale(event)),
  );
  const [exerciseAttempts, quizAttempts] = await Promise.all([
    data.latestExerciseAttempts(page.lesson.id),
    data.latestQuizAttempts(page.lesson.id),
  ]);
  const quizzes = new Map(
    page.lesson.blocks.flatMap((block) => (block.type === "quiz" ? [[block.id, block]] : [])),
  );
  return {
    ...page,
    exerciseAttempts,
    quizAttempts: quizAttempts
      .filter((attempt) => quizzes.has(attempt.blockId))
      .map((attempt) => {
        const quiz = quizzes.get(attempt.blockId);
        return quiz ? { ...attempt, ...reviewForAttempt(quiz, attempt.answers) } : attempt;
      }),
    solutionBlockIds: page.lesson.blocks.flatMap((block) =>
      block.type === "exercise" && block.solution ? [block.id] : [],
    ),
    lesson: { ...page.lesson, blocks: page.lesson.blocks.map(publicBlock) },
  };
});
