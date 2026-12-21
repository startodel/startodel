import { defineHandler } from "nuxt/server";
import { publicTrackPath } from "../../../../../shared/public-language";
import { publicData } from "../../../../lib/public-reader";

export default defineHandler(async () => {
  const { handle, slug } = useAppConfig().featuredTrack;
  const entry = await publicData().featuredTrack(handle, slug);
  if (!entry) return { track: null };
  const to = publicTrackPath(entry.slug);
  return {
    track: {
      to,
      firstLesson: entry.firstLessonId ? to + "/lessons/" + entry.firstLessonId : undefined,
    },
  };
});
