import { QuizAnswers, QuizReasks, quizAnswersMessage } from "@startodel/core";
import { defineHandler, readBody, createError } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../lib/database";
import { requestTrackRef, requestUiLocale, practiceReading } from "../../../lib/reading";
import { found, rowId } from "../../../utils/input";
const submission = z.strictObject({
  submissionId: z.uuid().optional(),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  answers: z
    .array(
      z.strictObject({
        lessonId: z.guid(),
        blockId: z.string().min(1).max(64),
        answers: QuizAnswers,
        reasks: QuizReasks.optional(),
      }),
    )
    .min(1),
});
export default defineHandler(async (event) => {
  const data = await userData(event);
  const topicId = rowId(event, "topicId");
  const input = submission.safeParse(await readBody(event));
  if (!input.success)
    throw createError({
      status: 400,
      message:
        "Expected a Practice Quiz revision and a submission for every Quiz. " + quizAnswersMessage,
    });
  try {
    const trackRef = requestTrackRef(event);
    const locale = requestUiLocale(event);
    const { readingLanguage, track } = found(
      await practiceReading(data, topicId, trackRef, locale),
    );
    const result = found(
      await data.submitPractice(
        topicId,
        input.data.revision,
        input.data.answers,
        readingLanguage,
        track?.id,
        input.data.submissionId ? { id: input.data.submissionId, locale, trackRef } : undefined,
      ),
    );
    if (result === "stale")
      throw createError({
        status: 409,
        message: "The review has changed. Start a fresh Practice Quiz.",
      });
    return result;
  } catch (error) {
    if (error instanceof RangeError) throw createError({ status: 400, message: error.message });
    throw error;
  }
});
