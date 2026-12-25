<script setup lang="ts">
import type { AgentClient } from "../../../ui-types/connect-agent";
import { sampleUser, sampleConnectAgents, sampleMcpUrl, sampleToken, screenPath } from "../sample";
const props = defineProps<{ state?: string }>();
const clients = ["chatgpt", "claude", "grok", "other"] as const;
const client = ref<AgentClient>(
  clients.includes(props.state as AgentClient) ? (props.state as AgentClient) : "claude",
);
const adding = ref(props.state === "another");
const issued = ref(props.state === "settings-created");
const busy = ref(false);
const agents = computed(() =>
  props.state === "connected" || props.state === "another" ? sampleConnectAgents : [],
);
function create() {
  busy.value = true;
  setTimeout(() => {
    issued.value = true;
    busy.value = false;
  }, 500);
}
</script>
<template>
  <UiWorkspaceShell
    v-if="
      state === 'settings' ||
      state === 'settings-connected' ||
      state === 'settings-created' ||
      state === 'learning'
    "
    kind="settings"
    from="learning"
    :user="sampleUser"
    :links="{
      learning: screenPath('dashboard'),
      boards: screenPath('board-list'),
      hub: screenPath('dashboard'),
    }"
  >
    <UiConnectAgent
      settings
      :first-track="state === 'learning'"
      :next="screenPath('settings')"
      :tracks-to="screenPath('dashboard')"
      :endpoint="sampleMcpUrl"
      :agents="
        state === 'settings-connected' || state === 'learning'
          ? sampleConnectAgents.slice(0, 1)
          : []
      "
      :prompt="
        state === 'learning'
          ? $t('next.buildPrompt', { goals: $t('onboarding.internals') })
          : undefined
      "
      :issued="issued ? { token: sampleToken } : undefined"
      :token-busy="busy"
      @token="create"
      @dismiss="issued = false"
    />
  </UiWorkspaceShell>
  <ShowcaseApp v-else current="settings" :crumbs="[{ label: $t('dashboard.connect') }]">
    <UiConnectAgent
      v-model:client="client"
      v-model:adding="adding"
      :endpoint="sampleMcpUrl"
      :agents="agents"
      :prompt="$t('next.buildPrompt', { goals: $t('onboarding.internals') })"
      :next="screenPath('dashboard')"
      :issued="issued ? { token: sampleToken } : undefined"
      :token-busy="busy"
      @token="create"
      @dismiss="issued = false"
    />
  </ShowcaseApp>
</template>
