<script setup lang="ts">
import { settingsDestination, settingsOrigin } from "../../ui-types/product-space";
import { isFirstTrackConnect } from "../../utils/connect-agents";

definePageMeta({ layout: "workspace" });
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
    :next="
      settingsDestination(
        '/settings',
        settingsOrigin(route.query.from) ?? (learning ? 'learning' : undefined),
      )
    "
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
