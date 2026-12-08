import { TrackSlug } from "@startodel/core";
import { createError, getRouterParam, type RequestEvent } from "nuxt/server";
import { parseRowId, rowId } from "./input";

export function readFlagTarget(event: RequestEvent) {
  const scope = getRouterParam(event, "scope");
  const track = getRouterParam(event, "track");
  const lessonId = rowId(event);
  if (scope === "workspace") return { scope, track: parseRowId(track), lessonId } as const;
  if (scope === "public" && track && TrackSlug.safeParse(track).success)
    return { scope, track, lessonId } as const;
  throw createError({ status: 404, message: "Not found" });
}
