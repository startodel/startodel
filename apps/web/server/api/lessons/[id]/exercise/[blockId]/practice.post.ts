import { createError, defineHandler, getRouterParam, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../../lib/database";
import { found, rowId } from "../../../../../utils/input";

const choice = z.strictObject({
  action: z.enum(["later", "done-for-now"]),
  stepId: z.string().min(1).max(64).optional(),
});

export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = choice.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid Exercise choice" });
  found(
    await data.deferExercise(rowId(event), getRouterParam(event, "blockId")!, input.data.stepId),
  );
  return { queued: true };
});
