<script setup lang="ts">
import type { WorkspaceTrackHeader } from "../../../ui-types/track";
definePageMeta({ layout: "app", trackAuthorPage: true });
const { t } = useI18n();
const { track } = defineProps<{ track: WorkspaceTrackHeader }>();
const { ownerId, codes, links } = useTrackPages(track);
const [{ data: audit, error, refresh }] = await Promise.all([useTrackAudit(ownerId), codes]);
useHead({ title: () => t("audit.title") + " · " + track.title });
</script>
<template>
  <UiTrackNavigation :links="links" page="audit" :track-title="track.title">
    <UiNotice v-if="error" :title="t('common.error')" tone="danger">
      <UiButton @click="refresh()">{{ t("common.retry") }}</UiButton>
    </UiNotice>
    <UiContentAudit
      v-else-if="audit"
      :lessons="audit.lessons"
      :lesson-rubrics="audit.lessonRubrics"
      :exercises="audit.exercises"
      :subjects="audit.subjects"
      :runs="audit.runs"
    />
  </UiTrackNavigation>
</template>
