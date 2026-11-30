import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { presentPractice, requestTrackRef, requestUiLocale } from "../../../lib/reading";
import { found, rowId } from "../../../utils/input";

export default defineHandler(async (event) =>
  found(
    await presentPractice(
      await userData(event),
      rowId(event, "topicId"),
      requestTrackRef(event),
      requestUiLocale(event),
    ),
  ),
);
