import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../lib/database";
import { found } from "../../../utils/input";

export default defineHandler(async (event) => {
  const own = await userData(event);
  const viewer = found(await own.publicTrackViewer(getRouterParam(event, "id")!));
  return { ...viewer, onboarded: Boolean((await own.getProfile())?.onboardedAt) };
});
