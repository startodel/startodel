import { createError, defineHandler, getRequestURL } from "nuxt/server";
import en from "../../../i18n/locales/en.json";
import ru from "../../../i18n/locales/ru.json";
import { splitTrackDescription } from "../../../shared/utils/track-description";
import { ogImage } from "../../lib/og-image";
import { publicData } from "../../lib/public-reader";
import { found, parseRowId } from "../../utils/input";

export default defineHandler(async (event) => {
  if (event.req.method !== "GET" && event.req.method !== "HEAD")
    return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  const { pathname, searchParams } = getRequestURL(event);
  const urlLocale = searchParams.get("lang") === "ru" ? "ru" : "en";
  const copy = urlLocale === "ru" ? ru : en;
  if (pathname === "/og/site.png")
    return ogImage(copy.home.hero.agent + " " + copy.home.hero.learner, copy.brand);
  if (pathname === "/og/story.png")
    return ogImage(copy.story.overview.title, copy.story.overview.kicker);

  const match = /^\/og\/u\/([^/]+?)(?:\/([^/]+?)(?:\/lessons\/([^/]+))?)?\.png$/.exec(pathname);
  const short = /^\/og\/t\/([^/]+?)(?:\/lessons\/([^/]+))?\.png$/.exec(pathname);
  if (!match && !short) throw createError({ status: 404, message: "Not found" });
  const login = match?.[1];
  const slug = short?.[1] ?? match?.[2];
  const id = short?.[2] ?? match?.[3];
  if (!slug) {
    const profile = found(await publicData().profile(login!));
    return ogImage(
      profile.name || "@" + profile.login,
      copy.public.tracks + " · " + profile.tracks.length,
      "@" + profile.login,
    );
  }
  const reading =
    short || urlLocale === "ru" || searchParams.get("translation") === "en" ? urlLocale : undefined;
  if (!id) {
    const data = publicData();
    const track = found(
      (await data.track(login, slug, reading)) ?? (await data.inviteStory(login, slug)),
    );
    return ogImage(
      track.title,
      "topics" in track
        ? copy.track.topics + " · " + track.topics.length
        : splitTrackDescription(track.description).lead,
      "@" + track.author.login,
    );
  }
  const lesson = found(await publicData().lesson(login, slug, parseRowId(id), reading));
  return ogImage(lesson.title, "@" + lesson.login, lesson.trackTitle);
});
