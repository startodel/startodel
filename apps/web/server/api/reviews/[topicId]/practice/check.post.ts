import { quizCheckInput } from "../../../../utils/quiz-check";
import { defineHandler, readBody, createError } from "nuxt/server";
import { userData } from "../../../../lib/database";
import { practiceReading, requestTrackRef, requestUiLocale } from "../../../../lib/reading";
import { found, rowId } from "../../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const topicId = rowId(event, "topicId");
  const input = quizCheckInput.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid Practice answer" });
  const { readingLanguage, track } = found(
    await practiceReading(data, topicId, requestTrackRef(event), requestUiLocale(event)),
  );
  try {
    const result = found(
      await data.checkPracticeAnswer(topicId, input.data, readingLanguage, track?.id),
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
