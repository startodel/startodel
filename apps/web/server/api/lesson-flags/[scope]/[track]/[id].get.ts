import { defineHandler } from "nuxt/server";
import { userData } from "../../../../lib/database";
import { found } from "../../../../utils/input";
import { readFlagTarget } from "../../../../utils/flag-target";

export default defineHandler(async (event) => {
  const own = await userData(event);
  return found(await own.ownLessonFlags(readFlagTarget(event)));
});
