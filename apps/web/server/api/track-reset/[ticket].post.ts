import { isTrackResetBusy } from "@startodel/db";
import { createError, defineHandler, getRouterParam } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../lib/database";
import { publicOrigin } from "../../lib/oauth-http";
import { resetRequest } from "../../lib/track-reset";
import { readTrackInput } from "../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  if (
    event.req.headers.get("origin") !== publicOrigin(event) ||
    event.req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    throw createError({ status: 403, message: "Forbidden" });
  const { approval } = await readTrackInput(
    event,
    z.strictObject({ approval: z.string().length(43) }),
  );
  const { trackId, snapshot, expiresAt } = resetRequest(
    getRouterParam(event, "ticket") ?? "",
    (await getUserSession(event)).id,
    approval,
  );
  const track = await data.resetTrackProgress(trackId, snapshot, expiresAt);
  if (isTrackResetBusy(track)) {
    event.res.headers.set("Retry-After", "2");
    throw createError({ status: 503, message: "Reset is temporarily busy. Try again." });
  }
  if (!track) throw createError({ status: 409, message: "Request no longer current" });
  return { track };
});
