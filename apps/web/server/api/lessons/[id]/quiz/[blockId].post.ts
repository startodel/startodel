import { QuizAnswers, quizAnswersMessage } from "@startodel/core";
import { defineHandler, readBody, getRouterParam, createError } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../lib/database";
import { requestTrackRef, requestUiLocale, translatedQuizFeedback } from "../../../../lib/reading";
import { found, rowId } from "../../../../utils/input";
const submission = z.strictObject({ answers: QuizAnswers });
export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = submission.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: quizAnswersMessage });
  try {
    const lessonId = rowId(event);
    const blockId = getRouterParam(event, "blockId")!;
    const { correct, total, perQuestion, feedback, questionResults, mastery } = found(
      await data.recordQuizAttempt(lessonId, blockId, input.data.answers, "ui"),
    );
    return {
      correct,
      total,
      perQuestion,
      questionResults,
      feedback: await translatedQuizFeedback(
        data,
        lessonId,
        blockId,
        feedback,
        requestTrackRef(event),
        requestUiLocale(event),
      ),
      mastery,
    };
  } catch (error) {
    if (error instanceof RangeError) throw createError({ status: 400, message: error.message });
    throw error;
  }
});
