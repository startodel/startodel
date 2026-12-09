<script setup lang="ts">
import type { WorkspaceTrackHeader } from "../../ui-types/track";

definePageMeta({ layout: "app", key: (route) => route.path });
const route = useRoute();
const { t, locale } = useI18n();
let track: WorkspaceTrackHeader | undefined;
if (route.meta.trackAuthorPage) {
  const slug = String(route.params.slug);
  const { data: graph } = useNuxtData<{ track: WorkspaceTrackHeader }>(
    trackGraphKey(slug, locale.value),
  );
  track = graph.value?.track;
  // Direct visits only need the Track header. The board also supplies it in the graph.
  if (!track) {
    const { data, error } = await useFetch<WorkspaceTrackHeader>(
      `/api/tracks/${encodeURIComponent(slug)}`,
      { pick: ["id", "slug", "visibility", "enrolled", "title"] },
    );
    if (error.value)
      throw createError({ statusCode: error.value.statusCode, message: t("common.error") });
    track = data.value;
  }
  if (!track || track.enrolled) throw createError({ statusCode: 404, message: t("common.error") });
}
</script>
<template>
  <NuxtPage v-bind="track ? { track } : {}" />
</template>
