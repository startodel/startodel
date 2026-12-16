import { requestUiLocale } from "../../../lib/reading";
import { BlockId } from "@startodel/core";
import { defineHandler } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../lib/database";
import { found, readTrackInput, rowId } from "../../../utils/input";

const reveal = z.strictObject({ stepId: BlockId.optional(), confirmed: z.literal(true) });

export default defineHandler(async (event) => {
  const data = await userData(event);
  const { stepId } = await readTrackInput(event, reveal);
  return found(
    await data.revealTrackExerciseSolution(rowId(event), stepId, requestUiLocale(event)),
  );
});
