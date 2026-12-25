<script setup lang="ts">
import { accessLabels } from "../../utils/connect-agents";
import type { LinkTarget } from "../../ui-types/nav";
import type { AgentClient, AgentConnection } from "../../ui-types/connect-agent";
import { connectionCardTitle, connectionDetailsLabel } from "../../../shared/connection-label";
/**
 * Connecting an external agent by URL. The learner picks the client, pastes the MCP URL and
 * allows access from the sign-in window that client opens. A personal MCP Token for a CLI or
 * automation sits under Advanced. When an agent is already connected, the same picker adds another.
 */
const props = withDefaults(
  defineProps<{
    /** The MCP URL to paste into the client. */
    endpoint: string;
    /** Agents that have already connected. Each one stays listed. */
    agents?: AgentConnection[];
    /** What to send to the agent once it is connected. */
    prompt?: string;
    /** Opened from Connections, with a way back to Settings throughout setup. */
    settings?: boolean;
    /**
     * The first connection from an empty dashboard. After the agent connects, show the
     * starter prompt and a way back to Tracks. Settings leaves this unset.
     */
    firstTrack?: boolean;
    /** Where the learner goes next. */
    next: LinkTarget;
    /** Where a first-time learner returns after the agent connects. */
    tracksTo?: LinkTarget;
    nextLabel?: string;
    /** The personal MCP Token, shown once after it is issued. */
    issued?: { token: string };
    tokenBusy?: boolean;
    tokenError?: string;
  }>(),
  { agents: () => [], tracksTo: "/dashboard" },
);
const emit = defineEmits<{ token: [name: string]; dismiss: [] }>();
const client = defineModel<AgentClient>("client", { default: "claude" });
const adding = defineModel<boolean>("adding", { default: false });
const { t } = useI18n();
const date = useDisplayDate();
const advanced = ref(!!props.issued);
const copied = ref(false);
const sample = ref("code");
const tokenName = ref(t("agent.tokenName"));
const clients = computed(() => [
  { value: "chatgpt" as const, label: t("agent.chatgpt"), hint: t("agent.chatgptHint") },
  { value: "claude" as const, label: t("agent.claude"), hint: t("agent.claudeHint") },
  { value: "grok" as const, label: t("agent.grok"), hint: t("agent.grokHint") },
  { value: "other" as const, label: t("agent.other"), hint: t("agent.otherHint") },
]);
const links = {
  claude: "https://claude.ai/customize/connectors",
  chatgpt: "https://chatgpt.com/plugins",
};
const showSetup = computed(() => props.agents.length === 0 || adding.value);
const config = (headers?: Record<string, string>) =>
  JSON.stringify(
    {
      mcpServers: { startodel: { type: "http", url: props.endpoint, ...(headers && { headers }) } },
    },
    null,
    2,
  );
const command = computed(() => "claude mcp add --transport http startodel " + props.endpoint);
const tokenConfig = computed(() =>
  config({ Authorization: "Bearer <" + t("token.placeholder") + ">" }),
);
</script>
<template>
  <div class="s-connect" :class="{ 's-connect--settings': settings }">
    <UiPageHeader v-if="settings" :title="t('dashboard.connect')">
      <template #actions>
        <UiButton icon="arrow-left" :to="next">{{ t("settings.back") }}</UiButton>
      </template>
    </UiPageHeader>
    <section v-if="agents.length" class="s-connect__done">
      <p class="s-connect__state">
        <UiBadge tone="sage" variant="solid" icon="check">{{ t("agent.connected") }}</UiBadge>
      </p>
      <ul class="s-connect__agents" :aria-label="t('settings.connections')">
        <li v-for="agent in agents" :key="agent.via + agent.id">
          <UiAgentIdentity
            :via="agent.via"
            :name="connectionCardTitle(agent, t)"
            :version="agent.via === 'oauth' ? undefined : agent.clientVersion"
            :token-name="agent.via === 'token' ? agent.label : undefined"
            :last-active-at="agent.lastActiveAt"
          >
            <template v-if="agent.via === 'oauth'" #details>
              <strong v-if="connectionDetailsLabel(agent, t)"
                ><bdi>{{ connectionDetailsLabel(agent, t) }}</bdi></strong
              >
              <bdi class="s-mono">{{ agent.host }}</bdi>
              <UiBadge v-for="label in accessLabels(agent.scope)" :key="label">{{
                t(`oauth.access.${label}`)
              }}</UiBadge>
              <span>{{ t("oauth.connectedOn", { date: date(agent.createdAt) }) }}</span>
            </template>
          </UiAgentIdentity>
        </li>
      </ul>
      <template v-if="prompt && !adding">
        <p v-if="firstTrack" class="s-connect__text">{{ t("dashboard.sendPrompt") }}</p>
        <p v-else class="s-connect__text">{{ t("agent.ask") }}</p>
        <UiAgentPrompt :text="prompt" :tool="firstTrack ? undefined : 'get_guide'" />
      </template>
      <div v-if="firstTrack && !adding" class="s-cluster">
        <UiButton variant="primary" size="lg" :to="tracksTo" icon-right="arrow-right">{{
          t("dashboard.returnTracks")
        }}</UiButton>
      </div>
      <div v-else-if="!settings" class="s-cluster">
        <UiButton variant="primary" size="lg" :to="next" icon-right="arrow-right">{{
          nextLabel ?? t("agent.done")
        }}</UiButton>
        <UiButton v-if="!adding" size="lg" icon="plug" @click="adding = true">{{
          t("agent.another")
        }}</UiButton>
      </div>
    </section>
    <template v-if="showSetup">
      <UiRadioGroup
        v-model="client"
        :label="t('agent.choose')"
        name="agent-client"
        variant="cards"
        :options="clients"
      />
      <UiSteps :label="t('agent.steps')">
        <UiStep :title="t('agent.copyUrl')" :done="copied">
          <UiCopyField :label="t('agent.url')" :value="endpoint" @copied="copied = true" />
        </UiStep>
        <template v-if="client === 'chatgpt'">
          <UiStep :title="t('agent.chatgptAdd')">
            <div>
              <UiButton size="sm" :href="links.chatgpt" icon-right="external">{{
                t("agent.openChatgpt")
              }}</UiButton>
            </div>
          </UiStep>
          <UiStep :title="t('agent.chatgptAllow')" />
        </template>
        <template v-else-if="client === 'claude'">
          <UiStep :title="t('agent.claudeAdd')">
            <div>
              <UiButton size="sm" :href="links.claude" icon-right="external">{{
                t("agent.openClaude")
              }}</UiButton>
            </div>
          </UiStep>
          <UiStep :title="t('agent.claudeAllow')" />
        </template>
        <template v-else-if="client === 'grok'">
          <UiStep :title="t('agent.grokAdd')" />
          <UiStep :title="t('agent.grokAllow')" />
        </template>
        <template v-else-if="client === 'other'">
          <UiStep :title="t('agent.otherAdd')">
            <UiTabs
              v-model="sample"
              :label="t('agent.config')"
              :tabs="[
                { id: 'code', label: t('agent.claudeCode') },
                { id: 'json', label: t('agent.json') },
              ]"
            >
              <template #code
                ><UiCodeViewer language="bash" :code="command" :line-numbers="false"
              /></template>
              <template #json
                ><UiCodeViewer language="json" :code="config()" :line-numbers="false"
              /></template>
            </UiTabs>
          </UiStep>
          <UiStep :title="t('agent.otherAllow')" />
        </template>
      </UiSteps>
      <UiNotice v-if="client === 'chatgpt'" :title="t('agent.chatgptNote')" />
    </template>
    <UiCollapsible v-if="showSetup || issued" v-model:open="advanced" :title="t('agent.advanced')">
      <div class="s-connect__token">
        <p class="s-connect__text">{{ t("agent.tokenText") }}</p>
        <UiNotice v-if="issued" tone="warning" :title="t('token.once')">
          <UiCopyField :label="t('settings.token')" :value="issued.token" secret />
          <template #actions
            ><UiButton size="sm" @click="emit('dismiss')">{{
              t("token.dismiss")
            }}</UiButton></template
          >
        </UiNotice>
        <form
          v-else
          class="s-form-row s-connect__create"
          @submit.prevent="emit('token', tokenName)"
        >
          <UiField :label="t('token.name')"><UiInput v-model="tokenName" required /></UiField>
          <UiButton type="submit" icon="key" :loading="tokenBusy" :disabled="!tokenName.trim()">{{
            t("token.create")
          }}</UiButton>
        </form>
        <UiNotice v-if="tokenError" tone="danger" :title="tokenError" />
        <UiCodeViewer language="json" :code="tokenConfig" :line-numbers="false" />
      </div>
    </UiCollapsible>
    <p v-if="showSetup" class="s-connect__wait" role="status">
      <UiPending /><span>{{ t("agent.waiting") }}</span>
    </p>
  </div>
</template>
<style scoped>
.s-connect,
.s-connect__done,
.s-connect__token {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-6);
}
.s-connect--settings {
  max-width: var(--s-bench-measure);
}
.s-connect__done,
.s-connect__token {
  gap: var(--s-4);
}
.s-connect__create {
  align-items: flex-end;
}
.s-connect__agents {
  display: grid;
  gap: var(--s-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.s-connect__state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-3);
}
.s-connect__text {
  color: var(--s-muted);
  text-wrap: pretty;
}
.s-connect__wait {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  padding-top: var(--s-5);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
  color: var(--s-muted);
}
</style>
