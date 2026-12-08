import type { PublicLessonSummary, PublicTopic, PublicTrack } from "@startodel/core";
import { publicTrackPath } from "../../shared/public-language";

export interface FeaturedTrack extends Pick<PublicTrack, "title" | "slug" | "language" | "edges"> {
  firstLesson?: Pick<PublicLessonSummary, "title" | "originalLanguage"> & { to: string };
  topics: Pick<PublicTopic, "slug" | "title">[];
  lessonCount: number;
}

export function useFeaturedTrack() {
  const { slug, handle } = useAppConfig().featuredTrack;
  return useFetch(`/api/public/catalog/tracks/${slug}`, {
    transform(track): FeaturedTrack | null {
      // Another Owner can claim the slug after the featured Track is unpublished.
      if (!("topics" in track) || track.visibility !== "public" || track.author.login !== handle)
        return null;
      const lesson = track.topics[0]?.lessons[0];
      return {
        title: track.title,
        slug: track.slug,
        language: track.language,
        topics: track.topics.map(({ slug, title }) => ({ slug, title })),
        lessonCount: track.topics.reduce((sum, topic) => sum + topic.lessons.length, 0),
        edges: track.edges,
        firstLesson: lesson && {
          to: publicTrackPath(track.slug) + "/lessons/" + lesson.id,
          title: lesson.title,
          originalLanguage: lesson.originalLanguage,
        },
      };
    },
  });
}
