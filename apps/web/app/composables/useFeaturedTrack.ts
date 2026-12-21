export interface FeaturedTrack {
  to: string;
  firstLesson?: string;
}

export function useFeaturedTrack(needed: () => boolean = () => true) {
  const request = useRequestFetch();
  return useAsyncData(
    () => (needed() ? "featured-track" : "featured-track:skip"),
    () =>
      needed() ? request("/api/public/catalog/links/featured") : Promise.resolve({ track: null }),
  );
}
