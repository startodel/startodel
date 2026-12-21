import { isUuid } from "@startodel/core";
import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { requestTrackRef, requestUiLocale } from "../../../lib/reading";
import { found, rowId } from "../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const scope = requestTrackRef(event);
  const { candidate, ...receipt } = found(
    await data.markLessonRead(rowId(event), {
      trackId: scope && isUuid(scope) ? scope : undefined,
    }),
  );
  const exercise = candidate
    ? await data.readCompletionExercise(candidate, requestUiLocale(event)).catch(() => undefined)
    : undefined;
  return { ...receipt, ...(exercise && { exercise }) };
});
