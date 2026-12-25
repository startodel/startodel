<script setup lang="ts">
definePageMeta({ layout: "focus", wideFocus: true });
const { t } = useI18n();
useHead(() => ({
  title: t("platformEntry.title"),
  meta: [{ name: "robots", content: "noindex" }],
}));

// The onboarding probe is read-only. Do not fetch the full Dashboard, which can
// enrol due Reviews. The Board listing is ordered by creation, not last edit.
const [learning, boards] = await Promise.all([
  useFetch("/api/dashboard/onboarding", { key: "product-hub-learning", retry: 0 }),
  useFetch("/api/boards", { key: "product-hub-boards", retry: 0 }),
]);
const hasTrack = computed(() => (learning.error.value ? undefined : learning.data.value?.hasTrack));
const connected = computed(() =>
  learning.error.value ? undefined : learning.data.value?.hasConnectedAgent,
);
const boardAvailable = computed(() => !boards.error.value && !!boards.data.value);
const latest = computed(() => (boardAvailable.value ? boards.data.value?.items[0] : undefined));
</script>
<template>
  <UiProductHub
    :has-track="hasTrack"
    :connected="connected"
    :boards-available="boardAvailable"
    :latest-board="latest ? { title: latest.name, to: '/boards/' + latest.id } : undefined"
  />
</template>
