import { QuizResponse } from "@startodel/core";
import { defineHandler, readBody, createError } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../lib/database";
import { practiceReading, requestTrackRef, requestUiLocale } from "../../../../lib/reading";
import { found, rowId } from "../../../../utils/input";

const answer = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  lessonId: z.guid(),
  blockId: z.string().min(1).max(64),
  questionIndex: z.int().nonnegative(),
  response: QuizResponse,
});
export default defineHandler(async (event) => {
  const data = await userData(event);
  const topicId = rowId(event, "topicId");
  const input = answer.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid Practice answer" });
  const { readingLanguage } = found(
    await practiceReading(data, topicId, requestTrackRef(event), requestUiLocale(event)),
  );
  try {
    const result = found(await data.checkPracticeAnswer(topicId, input.data, readingLanguage));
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
