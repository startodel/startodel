<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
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
    /** Where an Owner with no Connection goes to make one. */
    connectTo?: LinkTarget;
  }>(),
  { connectTo: "/onboarding/connect" },
);
defineEmits<{ disconnect: [id: string] }>();
const date = useDisplayDate();
</script>
<template>
  <ul v-if="connections.length" class="s-connections">
    <li v-for="item in connections" :key="item.id">
      <UiAgentIdentity
        via="oauth"
        :name="item.clientName"
        :version="item.clientVersion"
        :last-active-at="item.lastActiveAt"
      >
        <template #details>
          <strong><bdi>{{ item.name ?? $t("oauth.unnamed") }}</bdi></strong>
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
