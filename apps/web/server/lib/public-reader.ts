import { defineHandler, getRouterParam } from "nuxt/server";
import { found, rowId } from "../utils/input";
import { publicUrlLocale } from "../utils/public-locale";
import { publicReader } from "@startodel/db";
import { database } from "./pool";
export const publicData = () => publicReader(database());

export const publicTrackHandler = defineHandler(async (event) =>
  found(
    await publicData().track(
      getRouterParam(event, "login"),
      getRouterParam(event, "slug")!,
      publicUrlLocale(event),
    ),
  ),
);

export const publicLessonHandler = defineHandler(async (event) =>
  found(
    await publicData().lesson(
      getRouterParam(event, "login"),
      getRouterParam(event, "slug")!,
      rowId(event),
      publicUrlLocale(event),
    ),
  ),
);
