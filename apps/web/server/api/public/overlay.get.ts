import { defineHandler } from "nuxt/server";
import { readPublicOverlay } from "../../lib/public-reader";

export default defineHandler(async (event) => {
  const snapshot = await readPublicOverlay();
  event.res.headers.set("cache-control", "public, max-age=5");
  return snapshot;
});
