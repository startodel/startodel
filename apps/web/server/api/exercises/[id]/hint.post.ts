import { requestUiLocale } from "../../../lib/reading";
import { BlockId, ExerciseHintTier } from "@startodel/core";
import { defineHandler } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../lib/database";
import { found, readTrackInput, rowId } from "../../../utils/input";

const hint = z.strictObject({ stepId: BlockId.optional(), tier: ExerciseHintTier });

export default defineHandler(async (event) => {
  const data = await userData(event);
  const { stepId, tier } = await readTrackInput(event, hint);
  return found(await data.trackExerciseHint(rowId(event), stepId, tier, requestUiLocale(event)));
});
