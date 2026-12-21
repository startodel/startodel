<script setup lang="ts">
import type { WorkspaceTrackHeader } from "../../../ui-types/track";
definePageMeta({ layout: "app", trackAuthorPage: true });
const { t } = useI18n();
const route = useRoute();
const { track } = defineProps<{ track: WorkspaceTrackHeader }>();
const { ownerId, codes, links } = useTrackPages(track);
const learner = computed(() =>
  typeof route.query.learner === "string" ? route.query.learner : undefined,
);
const [{ data: analytics, error, refresh }] = await Promise.all([
  useAuthorAnalytics(ownerId, { learner }),
  codes,
]);
const analyticsTo = (learner?: string) => ({
  path: "/tracks/" + track.slug + "/analytics",
  query: { ...route.query, learner },
});
useHead({ title: () => t("analytics.title") + " · " + track.title });
</script>
<template>
  <UiTrackNavigation :links="links" page="analytics" :track-title="track.title">
    <UiNotice v-if="error" :title="t('common.error')" tone="danger">
      <UiButton @click="refresh()">{{ t("common.retry") }}</UiButton>
      <UiButton v-if="learner" :to="analyticsTo()">{{ t("analytics.cohort") }}</UiButton>
    </UiNotice>
    <UiLearnerAnalytics
      v-else-if="analytics?.detail"
      :detail="analytics.detail"
      :back-to="analyticsTo()"
    />
    <UiAuthorAnalytics
      v-else-if="analytics?.overview"
      :data="analytics.overview"
      :learner-to="analyticsTo"
    />
  </UiTrackNavigation>
</template>
