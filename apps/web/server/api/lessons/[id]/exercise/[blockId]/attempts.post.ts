import { ExerciseAnswer } from "@startodel/core";
import { defineHandler, getRouterParam, createError, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../../lib/database";
import { learnerExerciseAttempt, requestTrackRef } from "../../../../../lib/reading";
import { found, rowId } from "../../../../../utils/input";

const submission = z.strictObject({ answer: ExerciseAnswer });
export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = submission.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid Exercise answer" });
  const attempt = found(
    await data.saveExerciseAttempt(
      rowId(event),
      getRouterParam(event, "blockId")!,
      input.data.answer,
      requestTrackRef(event),
    ),
  );
  return learnerExerciseAttempt(attempt);
});
