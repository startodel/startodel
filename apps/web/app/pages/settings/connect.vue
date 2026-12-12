<script setup lang="ts">
definePageMeta({ layout: "app" });
const { t } = useI18n();
useHead({ title: () => t("dashboard.connect") });
const { agents, endpoint, issued, busy, message, createToken } = useConnectAgent("settings");
</script>
<template>
  <UiConnectAgent
    settings
    next="/settings"
    :endpoint="endpoint ?? ''"
    :agents="agents"
    :issued="issued"
    :token-busy="busy"
    :token-error="message"
    @token="createToken"
    @dismiss="issued = undefined"
  />
</template>
