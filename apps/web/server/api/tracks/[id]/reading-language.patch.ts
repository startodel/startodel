import { createError, defineHandler, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../lib/database";
import { found, readTrackRef } from "../../../utils/input";

const body = z.strictObject({ language: z.string() });

export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = body.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid Reading Language" });
  try {
    return found(
      await readTrackRef(
        event,
        (id) => data.setReadingLanguage(id, input.data.language),
        (slug) => data.setReadingLanguage({ slug }, input.data.language),
      ),
    );
  } catch (error) {
    if (error instanceof RangeError) throw createError({ status: 400, message: error.message });
    throw error;
  }
});
