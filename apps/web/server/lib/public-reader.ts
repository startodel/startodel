import { lessonPeek } from "../../shared/lesson-peek";
import { runnerConfigured } from "./runner";
import { defineHandler, getRouterParam, type RequestEvent } from "nuxt/server";
import { found, rowId } from "../utils/input";
import { hasSessionCookie } from "../utils/require-user";
import { publicUrlLocale } from "../utils/public-locale";
import { createOverlayReader } from "./overlay";
import { forUser, publicOverlayActivity, publicReader } from "@startodel/db";
import { database } from "./pool";
export const publicData = () => publicReader(database());

export const readPublicOverlay = createOverlayReader(() => publicOverlayActivity(database()));
export const publicProfileHandler = defineHandler(async (event) =>
  found(await publicData().profile(getRouterParam(event, "login")!, publicUrlLocale(event))),
);

async function trackReader(event: RequestEvent) {
  if (!hasSessionCookie(event)) return publicData();
  const { user } = await getUserSession(event);
  return user
    ? forUser(database(), user.id, undefined, undefined, useRuntimeConfig().appSecret).sharedTracks
    : publicData();
}

export const publicTrackHandler = defineHandler(async (event) => {
  const data = await trackReader(event);
  const login = getRouterParam(event, "login");
  const slug = getRouterParam(event, "slug")!;
  return found(
    (await data.track(login, slug, publicUrlLocale(event))) ??
      (await data.inviteStory(login, slug)),
  );
});

export const publicLessonHandler = defineHandler(async (event) => {
  const data = await trackReader(event);
  const lesson = found(
    await data.lesson(
      getRouterParam(event, "login"),
      getRouterParam(event, "slug")!,
      rowId(event),
      publicUrlLocale(event),
    ),
  );
  return { ...lesson, runnerAvailable: runnerConfigured(useRuntimeConfig()) };
});

export const publicLessonPeekHandler = defineHandler(async (event) => {
  const data = await trackReader(event);
  const preview = found(
    await data.lessonPreview(getRouterParam(event, "slug")!, rowId(event), publicUrlLocale(event)),
  );
  return { ...preview, blocks: lessonPeek(preview.blocks) };
});
