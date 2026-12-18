<script setup lang="ts">
import { isFirstTrackConnect } from "../../utils/connect-agents";

definePageMeta({ layout: "app" });
const { t } = useI18n();
useHead({ title: () => t("dashboard.connect") });
const route = useRoute();
const learning = computed(() => isFirstTrackConnect(route.query.learn));
const firstPrompt = useFirstTrackPrompt();
const { agents, endpoint, issued, busy, message, createToken } = useConnectAgent({
  includeExisting: learning,
});
</script>
<template>
  <UiConnectAgent
    settings
    :first-track="learning"
    next="/settings"
    :endpoint="endpoint ?? ''"
    :agents="agents"
    :prompt="learning ? firstPrompt : undefined"
    :issued="issued"
    :token-busy="busy"
    :token-error="message"
    @token="createToken"
    @dismiss="issued = undefined"
  />
</template>
