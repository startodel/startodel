import type { PublicTopic, PublicTrack } from "@startodel/core";

export interface FeaturedTrack extends Pick<PublicTrack, "title" | "slug" | "language" | "edges"> {
  topics: Pick<PublicTopic, "slug" | "title">[];
}

export function useFeaturedTrack() {
  return useFetch("/api/public/catalog/tracks/nodejs-backend-event-loop-streams", {
    transform(track): FeaturedTrack | null {
      // Another Owner can claim the slug after the featured Track is unpublished.
      if (track.author.login !== "hmbanan666") return null;
      return {
        title: track.title,
        slug: track.slug,
        language: track.language,
        topics: track.topics.map(({ slug, title }) => ({ slug, title })),
        edges: track.edges,
      };
    },
  });
}
