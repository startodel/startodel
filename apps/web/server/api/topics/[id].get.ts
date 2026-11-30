import { defineHandler } from "nuxt/server";
import { userData } from "../../lib/database";
import { presentTopicPage, requestTrackRef, requestUiLocale } from "../../lib/reading";
import { found, rowId } from "../../utils/input";

export default defineHandler(async (event) =>
  found(
    await presentTopicPage(
      await userData(event),
      rowId(event),
      requestTrackRef(event),
      requestUiLocale(event),
    ),
  ),
);
