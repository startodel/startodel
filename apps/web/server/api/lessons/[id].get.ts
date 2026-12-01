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
  return {
    ...page,
    exerciseAttempts: await data.latestExerciseAttempts(page.lesson.id),
    solutionBlockIds: page.lesson.blocks.flatMap((block) =>
      block.type === "exercise" && block.solution ? [block.id] : [],
    ),
    lesson: { ...page.lesson, blocks: page.lesson.blocks.map(publicBlock) },
  };
});
