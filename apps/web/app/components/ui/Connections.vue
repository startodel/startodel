<script setup lang="ts">
import type { AgentConnection } from "../../ui-types/connect-agent";
import type { LinkTarget } from "../../ui-types/nav";
import { connectionLabel, formatConnectionLabel } from "../../../shared/connection-label";
const { t } = useI18n();
function appLabel(name: string | null, host: string) {
  return formatConnectionLabel(connectionLabel(name, host), t) ?? t("oauth.unnamed");
}
/** OAuth card title: the recognised product label, else the name the client reports over MCP. */
function cardTitle(item: AgentConnection) {
  if (item.via === "token") return item.clientName;
  const identity = connectionLabel(item.label, item.host);
  return !identity.product && item.clientName?.trim()
    ? item.clientName.trim()
    : appLabel(item.label, item.host);
}
withDefaults(
  defineProps<{
    connections: AgentConnection[];
    busy?: boolean;
    /** Where the Owner can connect another agent. */
    connectTo?: LinkTarget;
  }>(),
  { connectTo: "/settings/connect" },
);
const emit = defineEmits<{ disconnect: [id: string]; revoke: [id: string] }>();
const revoking = defineModel<Extract<AgentConnection, { via: "token" }>>("revoking");
function confirmRevoke() {
  if (!revoking.value) return;
  emit("revoke", revoking.value.id);
  revoking.value = undefined;
}
const date = useDisplayDate();
</script>
<template>
  <template v-if="connections.length">
    <ul class="s-connections" :aria-label="t('settings.connections')">
      <li v-for="item in connections" :key="item.via + item.id">
        <UiAgentIdentity
          :via="item.via"
          :token-name="item.via === 'token' ? item.label : undefined"
          :name="cardTitle(item)"
          :version="item.via === 'oauth' ? undefined : item.clientVersion"
          :last-active-at="item.lastActiveAt"
        >
          <template #details>
            <template v-if="item.via === 'oauth'">
              <strong><bdi>{{ appLabel(item.label, item.host) }}</bdi></strong>
              <bdi class="s-mono">{{ item.host }}</bdi>
              <span>{{ t("oauth.connectedOn", { date: date(item.createdAt) }) }}</span>
            </template>
            <template v-else>
              <code class="s-mono">{{ item.prefix }}…</code>
              <span>{{ t("settings.tokenCreated", { date: date(item.createdAt) }) }}</span>
            </template>
          </template>
          <template #action>
            <UiButton
              class="s-connections__action"
              size="sm"
              variant="danger"
              :disabled="busy"
              @click="item.via === 'oauth' ? emit('disconnect', item.id) : (revoking = item)"
              >{{ item.via === "oauth" ? t("oauth.disconnect") : t("token.revoke") }}</UiButton
            >
          </template>
        </UiAgentIdentity>
      </li>
    </ul>
    <div>
      <UiButton size="sm" icon="plug" :to="connectTo">{{ $t("agent.another") }}</UiButton>
    </div>
  </template>
  <UiEmptyState v-else :title="$t('settings.connectionsEmpty')" icon="plug" compact>
    <template #actions
      ><UiButton size="sm" icon="plug" :to="connectTo">{{
        $t("dashboard.connect")
      }}</UiButton></template
    >
  </UiEmptyState>
  <UiModal
    :open="!!revoking"
    :title="t('settings.confirm')"
    :description="t('settings.revokeEffect', { name: revoking?.label })"
    size="sm"
    @update:open="$event || (revoking = undefined)"
  >
    <template #footer>
      <UiButton variant="ghost" @click="revoking = undefined">{{ t("common.cancel") }}</UiButton>
      <UiButton variant="danger" icon="trash" :disabled="busy" @click="confirmRevoke">{{
        t("token.revoke")
      }}</UiButton>
    </template>
  </UiModal>
</template>
<style scoped>
.s-connections {
  display: grid;
  gap: var(--s-3);
  list-style: none;
}
.s-connections__action {
  min-inline-size: var(--s-24);
}
</style>
