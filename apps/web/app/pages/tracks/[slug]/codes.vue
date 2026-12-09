<script setup lang="ts">
import type { WorkspaceTrackHeader } from "../../../ui-types/track";
import type { InviteCodeBatch } from "@startodel/core";
definePageMeta({ layout: "app", trackAuthorPage: true });
const { t } = useI18n();
const request = useRequestFetch();
const { track } = defineProps<{ track: WorkspaceTrackHeader }>();
const { codes, links } = useTrackPages(track, true);
const { data, error, refresh } = await codes;
useHead({ title: () => t("invite.title") + " · " + track.title });

async function issueCodes(batch: InviteCodeBatch) {
  const issued = await request(`/api/tracks/${track.id}/invite-codes`, {
    method: "POST",
    body: batch,
  });
  await refresh();
  return issued.map((row) => row.code);
}
async function revokeCode(id: string) {
  await request(`/api/tracks/${track.id}/invite-codes/${id}`, { method: "DELETE" });
  clearNuxtData((key) => key.startsWith(`author-analytics/${track.id}/`));
  await refresh();
}
</script>
<template>
  <UiTrackNavigation :links="links" page="codes" :track-title="track.title">
    <UiNotice v-if="error" :title="t('common.error')" tone="danger">
      <UiButton @click="refresh()">{{ t("common.retry") }}</UiButton>
    </UiNotice>
    <UiInviteCodes v-else :codes="data" :issue="issueCodes" :revoke="revokeCode" />
  </UiTrackNavigation>
</template>
