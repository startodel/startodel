import { StaleLessonQuiz } from "@startodel/core";
import { quizCheckInput } from "../../../../../utils/quiz-check";
import { defineHandler, readBody, getRouterParam, createError } from "nuxt/server";
import { userData } from "../../../../../lib/database";
import { requestTrackRef, requestUiLocale } from "../../../../../lib/reading";
import { found, rowId } from "../../../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = quizCheckInput.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid Lesson Quiz answer" });
  const { lessonId, blockId, revision, questionIndex, response } = input.data;
  if (lessonId !== rowId(event) || blockId !== getRouterParam(event, "blockId"))
    throw createError({ status: 404, message: "Not found" });
  try {
    return found(
      await data.checkLessonQuizAnswer(lessonId, blockId, questionIndex, response, {
        revision,
        uiLocale: requestUiLocale(event),
        trackRef: requestTrackRef(event),
      }),
    );
  } catch (error) {
    if (error instanceof StaleLessonQuiz)
      throw createError({ status: 409, message: error.message });
    if (error instanceof RangeError) throw createError({ status: 400, message: error.message });
    throw error;
  }
});
