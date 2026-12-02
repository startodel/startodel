import { publicBlock } from "@startodel/core";
import { defineHandler } from "nuxt/server";
import { userData } from "../../lib/database";
import { presentLessonPage, requestTrackRef, requestUiLocale } from "../../lib/reading";
import { found, rowId } from "../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const page = found(
    await presentLessonPage(data, rowId(event), requestTrackRef(event), requestUiLocale(event)),
  );
  const [exerciseAttempts, quizAttempts] = await Promise.all([
    data.latestExerciseAttempts(page.lesson.id),
    data.latestQuizAttempts(page.lesson.id),
  ]);
  const quizzes = new Set(page.lesson.blocks.filter((b) => b.type === "quiz").map((b) => b.id));
  return {
    ...page,
    exerciseAttempts,
    quizAttempts: quizAttempts.filter((a) => quizzes.has(a.blockId)),
    solutionBlockIds: page.lesson.blocks.flatMap((block) =>
      block.type === "exercise" && block.solution ? [block.id] : [],
    ),
    lesson: { ...page.lesson, blocks: page.lesson.blocks.map(publicBlock) },
  };
});
