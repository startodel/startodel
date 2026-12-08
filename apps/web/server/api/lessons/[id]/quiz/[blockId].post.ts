import {
  StaleLessonQuiz,
  QuizAnswers,
  quizAnswersMessage,
  QuizSubmissionId,
} from "@startodel/core";
import { defineHandler, readBody, getRouterParam, createError } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../lib/database";
import { requestTrackRef, requestUiLocale } from "../../../../lib/reading";
import { found, rowId } from "../../../../utils/input";
const submission = z.strictObject({
  answers: QuizAnswers,
  submissionId: QuizSubmissionId.optional(),
  revision: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = submission.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: quizAnswersMessage });
  try {
    const lessonId = rowId(event);
    const blockId = getRouterParam(event, "blockId")!;
    const { correct, total, perQuestion, feedback, questionResults, mastery } = found(
      await data.recordQuizAttempt(lessonId, blockId, input.data.answers, "ui", undefined, {
        submissionId: input.data.submissionId,
        reading: {
          revision: input.data.revision,
          uiLocale: requestUiLocale(event),
          trackRef: requestTrackRef(event),
        },
      }),
    );
    return {
      correct,
      total,
      perQuestion,
      questionResults,
      feedback,
      mastery,
    };
  } catch (error) {
    if (error instanceof StaleLessonQuiz)
      throw createError({ status: 409, message: error.message });
    if (error instanceof RangeError) throw createError({ status: 400, message: error.message });
    throw error;
  }
});
