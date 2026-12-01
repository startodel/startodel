import { defineHandler } from "nuxt/server";
import { userData } from "../lib/database";
export default defineHandler(async (event) => {
  const own = await userData(event);
  const [dashboard, openFlagCount] = await Promise.all([own.getDashboard(), own.openFlagCount()]);
  return { ...dashboard, openFlagCount };
});
