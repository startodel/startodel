<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import { connectionLabel, formatConnectionLabel } from "../../../shared/connection-label";
const { t } = useI18n();
function appLabel(name: string | null, host: string) {
  return formatConnectionLabel(connectionLabel(name, host), t) ?? t("oauth.unnamed");
}
withDefaults(
  defineProps<{
    connections: {
      id: string;
      name: string | null;
      host: string;
      createdAt: string;
      lastActiveAt: string | null;
      clientName: string | null;
      clientVersion: string | null;
    }[];
    busy?: boolean;
    /** Where the Owner can connect another agent. */
    connectTo?: LinkTarget;
  }>(),
  { connectTo: "/settings/connect" },
);
defineEmits<{ disconnect: [id: string] }>();
const date = useDisplayDate();
</script>
<template>
  <template v-if="connections.length">
    <ul class="s-connections">
      <li v-for="item in connections" :key="item.id">
        <UiAgentIdentity
          via="oauth"
          :name="item.clientName"
          :version="item.clientVersion"
          :last-active-at="item.lastActiveAt"
        >
          <template #details>
            <strong><bdi>{{ appLabel(item.name, item.host) }}</bdi></strong>
            <bdi class="s-mono">{{ item.host }}</bdi>
            <span>{{ $t("oauth.connectedOn", { date: date(item.createdAt) }) }}</span>
          </template>
          <template #action>
            <UiButton
              size="sm"
              variant="danger"
              :disabled="busy"
              @click="$emit('disconnect', item.id)"
              >{{ $t("oauth.disconnect") }}</UiButton
            >
          </template>
        </UiAgentIdentity>
      </li>
    </ul>
    <div>
      <UiButton size="sm" icon="plug" :to="connectTo">{{ $t("agent.another") }}</UiButton>
    </div>
  </template>
  <UiEmptyState v-else :title="$t('oauth.empty')" icon="plug" compact>
    <template #actions
      ><UiButton size="sm" icon="plug" :to="connectTo">{{
        $t("dashboard.connect")
      }}</UiButton></template
    >
  </UiEmptyState>
</template>
<style scoped>
.s-connections {
  display: grid;
  gap: var(--s-3);
  list-style: none;
}
</style>
