import { createError, defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../lib/database";
import { resetRequest } from "../../lib/track-reset";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const { trackId, snapshot, expiresAt, proof } = resetRequest(
    getRouterParam(event, "ticket") ?? "",
    (await getUserSession(event)).id,
  );
  const plan = await data.previewTrackReset(trackId);
  if (plan?.impact.status !== "ready" || plan.snapshot !== snapshot)
    throw createError({ status: 404, message: "Not found" });
  return { ...plan.impact, expiresAt, proof };
});
