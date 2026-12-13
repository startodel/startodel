import { publicTrackPath } from "../../shared/public-language";

export interface FeaturedTrack {
  to: string;
  firstLesson?: string;
}

export function useFeaturedTrack() {
  const { slug, handle } = useAppConfig().featuredTrack;
  return useFetch(`/api/public/catalog/tracks/${slug}`, {
    transform(track): FeaturedTrack | null {
      // Another Owner can claim the slug after the featured Track is unpublished.
      if (!("topics" in track) || track.visibility !== "public" || track.author.login !== handle)
        return null;
      const lesson = track.topics[0]?.lessons[0];
      const to = publicTrackPath(track.slug);
      return { to, firstLesson: lesson && to + "/lessons/" + lesson.id };
    },
  });
}
