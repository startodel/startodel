<script setup lang="ts">
definePageMeta({ layout: "focus", key: (route) => route.fullPath });
const { t } = useI18n();
useHead({ title: t("resetTrack.title"), meta: [{ name: "robots", content: "noindex" }] });
const ticket = String(useRoute().query.request ?? "");
const path =
  `/api/track-reset/${/^[\w.-]{1,150}$/.test(ticket) && ticket.split(".").length === 4 ? ticket : "invalid"}` as const;
const { loggedIn } = useUserSession();
const { data } = await useFetch(path, { immediate: loggedIn.value });
const pending = ref(false);
const failed = ref(false);
const busy = ref(false);
const done = ref(false);
async function approve() {
  if (!data.value || pending.value || done.value || failed.value) return;
  pending.value = true;
  busy.value = false;
  try {
    await $fetch(path, { method: "POST", body: { approval: data.value.proof }, retry: 0 });
    done.value = true;
    clearNuxtData();
  } catch (error) {
    const statusCode =
      error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined;
    if (statusCode === 503) busy.value = true;
    else failed.value = true;
  } finally {
    pending.value = false;
  }
}
</script>
<template>
  <UiNotice v-if="!loggedIn" :title="$t('resetTrack.signIn')">
    <template #actions><UiButton to="/signin">{{ $t("nav.signIn") }}</UiButton></template>
  </UiNotice>
  <UiNotice v-else-if="done" tone="success" :title="$t('resetTrack.done')">
    <template #actions><UiButton to="/dashboard">{{ $t("nav.dashboard") }}</UiButton></template>
  </UiNotice>
  <UiTrackReset
    v-else-if="data && !failed"
    :learner="data.learner"
    :track="data.track"
    :counts="data.counts"
    :pending="pending"
    @approve="approve"
  >
    <UiNotice v-if="busy" tone="warning" :title="$t('resetTrack.busyTitle')">{{
      $t("resetTrack.busy")
    }}</UiNotice>
  </UiTrackReset>
  <UiNotice v-else tone="danger" :title="$t('resetTrack.unavailable')">
    {{ failed ? $t("resetTrack.failed") : $t("resetTrack.expired") }}
    <template #actions><UiButton to="/dashboard">{{ $t("nav.dashboard") }}</UiButton></template>
  </UiNotice>
</template>
