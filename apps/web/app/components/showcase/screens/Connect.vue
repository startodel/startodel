<script setup lang="ts">
import type { AgentClient } from "../../../ui-types/connect-agent";
import { sampleConnectAgents, sampleMcpUrl, sampleToken, screenPath } from "../sample";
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
  <ShowcaseApp
    v-if="state === 'settings' || state === 'settings-connected' || state === 'settings-created'"
    current="settings"
    :crumbs="[{ label: $t('nav.settings') }]"
  >
    <UiConnectAgent
      settings
      :next="screenPath('settings')"
      :endpoint="sampleMcpUrl"
      :agents="state === 'settings-connected' ? sampleConnectAgents.slice(0, 1) : []"
      :issued="issued ? { token: sampleToken } : undefined"
      :token-busy="busy"
      @token="create"
      @dismiss="issued = false"
    />
  </ShowcaseApp>
  <UiFocusLayout v-else :home="screenPath('landing')">
    <template #actions>
      <UiButton variant="ghost" size="sm" :to="screenPath('dashboard')">{{
        $t("agent.skip")
      }}</UiButton>
    </template>
    <div class="s-stack" style="--s-gap: var(--s-8)">
      <UiFocusHeader
        :kicker="$t('onboarding.step', { n: 2, total: 2 })"
        :title="$t('agent.connect')"
        :lead="$t('agent.access')"
      />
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
    </div>
  </UiFocusLayout>
</template>
