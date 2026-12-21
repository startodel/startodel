import type { TrackPageLinks, WorkspaceTrackHeader } from "../ui-types/track";

export function trackGraphKey(slug: string, locale: string, userId: string | undefined) {
  return `track-graph:${userId}:${slug}:${locale}`;
}

export function useTrackGraph(slug: string, locale: string, key: string) {
  return useFetch(`/api/tracks/${encodeURIComponent(slug)}/graph`, {
    headers: readingHeaders(locale),
    key,
  });
}

export type WorkspaceGraph = NonNullable<
  Awaited<ReturnType<typeof useTrackGraph>>["data"]["value"]
>;

export function useTrackPages(
  track: MaybeRefOrGetter<WorkspaceTrackHeader | undefined>,
  listCodes: MaybeRefOrGetter<boolean> = false,
) {
  const request = useRequestFetch();
  const ownerId = computed(() => {
    const row = toValue(track);
    return row && !row.enrolled ? row.id : undefined;
  });
  // An Invite Track always has a Codes link. Only the overview and Codes page need its list.
  const codesId = computed(() =>
    toValue(listCodes) || toValue(track)?.visibility !== "invite" ? ownerId.value : undefined,
  );
  const codes = useAsyncData(
    () => "invite-codes:" + codesId.value,
    () =>
      codesId.value ? request(`/api/tracks/${codesId.value}/invite-codes`) : Promise.resolve([]),
  );
  const links = computed<TrackPageLinks>(() => {
    const row = toValue(track);
    const base = "/tracks/" + row?.slug;
    return {
      track: base,
      exercises: row?.exerciseCount
        ? { to: base + "/exercises", count: row.exerciseCount }
        : undefined,
      audit: base + "/audit",
      analytics: base + "/analytics",
      codes: row?.visibility === "invite" || codes.data.value?.length ? base + "/codes" : undefined,
    };
  });
  return { ownerId, codes, links };
}

type AuthorReadOptions = { immediate?: boolean };

export function useTrackAudit(id: Ref<string | undefined>, { immediate }: AuthorReadOptions = {}) {
  const request = useRequestFetch();
  return useAsyncData(
    () => "content-audit:" + id.value,
    (_, { signal }) =>
      id.value
        ? request(`/api/tracks/${id.value}/audit`, { signal, retry: 0 })
        : Promise.resolve(null),
    { immediate, dedupe: "defer" },
  );
}

export function useAuthorAnalytics(
  id: Ref<string | undefined>,
  { learner, immediate }: AuthorReadOptions & { learner?: Ref<string | undefined> } = {},
) {
  const request = useRequestFetch();
  return useAsyncData(
    () => `author-analytics/${id.value}/${learner?.value ?? ""}`,
    async (_, { signal }) => {
      if (!id.value) return { overview: null, detail: null };
      if (learner?.value)
        return {
          overview: null,
          detail: await request(
            `/api/tracks/${id.value}/analytics/${encodeURIComponent(learner.value)}`,
            { signal, retry: 0 },
          ),
        };
      return {
        overview: await request(`/api/tracks/${id.value}/analytics`, { signal, retry: 0 }),
        detail: null,
      };
    },
    { immediate, dedupe: "defer" },
  );
}
