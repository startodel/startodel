import { isUuid, TrackSlug } from "@startodel/core";
import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../lib/database";
import { publicLink } from "../../../lib/public-link";
import { requestTrackRef, requestUiLocale } from "../../../lib/reading";

export default defineHandler(async (event) => {
  const ref = getRouterParam(event, "ref")!;
  const kind = getRouterParam(event, "kind");
  const valid =
    kind === "lessons"
      ? isUuid(ref)
      : kind === "tracks" && (isUuid(ref) || TrackSlug.safeParse(ref).success);
  if (!valid) return { owned: false, publicPath: null } as const;

  if ((await getUserSession(event)).user?.id) {
    const own = await userData(event);
    if (kind === "lessons") {
      if (await own.canReadLesson(ref)) return { owned: true } as const;
    } else {
      const byId = isUuid(ref) && (await own.getTrack(ref));
      if (byId) return { owned: true, slug: byId.slug } as const;
      if (await own.getTrackBySlug(ref)) return { owned: true } as const;
    }
  }
  const link = await publicLink(
    kind === "lessons" ? { lessonId: ref, preferredTrack: requestTrackRef(event) } : { slug: ref },
    requestUiLocale(event),
  );
  return { owned: false, publicPath: link?.to ?? null } as const;
});
