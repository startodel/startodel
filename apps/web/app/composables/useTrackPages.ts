import type { TrackPageLinks, WorkspaceTrackHeader } from "../ui-types/track";

export function trackGraphKey(slug: string, locale: string) {
  return `track-graph:${slug}:${locale}`;
}

export function useTrackPages(
  track: MaybeRefOrGetter<WorkspaceTrackHeader | undefined>,
  listCodes = false,
) {
  const request = useRequestFetch();
  const ownerId = computed(() => {
    const row = toValue(track);
    return row && !row.enrolled ? row.id : undefined;
  });
  // An Invite Track always has a Codes link. Only the overview and Codes page need its list.
  const codesId = computed(() =>
    listCodes || toValue(track)?.visibility !== "invite" ? ownerId.value : undefined,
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
      audit: base + "/audit",
      analytics: base + "/analytics",
      codes: row?.visibility === "invite" || codes.data.value?.length ? base + "/codes" : undefined,
    };
  });
  return { ownerId, codes, links };
}

export function useTrackAudit(id: Ref<string | undefined>) {
  const request = useRequestFetch();
  return useAsyncData(
    () => "content-audit:" + id.value,
    () => (id.value ? request(`/api/tracks/${id.value}/audit`) : Promise.resolve(null)),
  );
}

export function useAuthorAnalytics(id: Ref<string | undefined>, learner?: Ref<string | undefined>) {
  const request = useRequestFetch();
  return useAsyncData(
    () => `author-analytics/${id.value}/${learner?.value ?? ""}`,
    async () => {
      if (!id.value) return { overview: null, detail: null };
      if (learner?.value)
        return {
          overview: null,
          detail: await request(
            `/api/tracks/${id.value}/analytics/${encodeURIComponent(learner.value)}`,
          ),
        };
      return { overview: await request(`/api/tracks/${id.value}/analytics`), detail: null };
    },
  );
}
