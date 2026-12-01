import { ExerciseAssessment } from "@startodel/core";
import { defineHandler, getRouterParam, createError, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../../../lib/database";
import { found, rowId } from "../../../../../../utils/input";

const submission = z.strictObject({ assessment: ExerciseAssessment });
export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = submission.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid self-assessment" });
  return found(
    await data.assessExerciseAttempt(
      rowId(event),
      getRouterParam(event, "blockId")!,
      rowId(event, "attemptId"),
      input.data.assessment,
    ),
  );
});
