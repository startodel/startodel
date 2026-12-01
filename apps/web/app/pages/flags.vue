<script setup lang="ts">
import type { FlagStatus } from "@startodel/core";

definePageMeta({ layout: "app" });
const { t } = useI18n();
useHead({ title: () => t("comments.inbox") });
const { data, error, refresh } = await useFetch("/api/flags");
const busy = ref<string>();
const failure = ref("");
async function change(id: string, status: FlagStatus) {
  if (busy.value) return;
  busy.value = id;
  failure.value = "";
  try {
    await $fetch(`/api/flags/${id}`, { method: "PATCH", body: { status } });
    await Promise.all([refresh(), refreshDashboard()]);
  } catch (error) {
    failure.value =
      (error as { statusCode?: number }).statusCode === 409
        ? t("comments.conflict")
        : t("common.error");
  } finally {
    busy.value = undefined;
  }
}
</script>
<template>
  <UiNotice v-if="error" tone="danger" :title="$t('common.error')"
    ><template #actions
      ><UiButton @click="refresh()">{{ $t("common.retry") }}</UiButton></template
    ></UiNotice
  >
  <UiSkeletonList v-else-if="!data" />
  <template v-else>
    <UiNotice v-if="failure" tone="danger" :title="failure" />
    <UiFeedbackInbox :flags="data" :busy="busy" @change="change" />
  </template>
</template>
