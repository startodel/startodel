<script setup lang="ts">
import type { McpTokenRow } from "../../ui-types/mcp";
import { actionableTokens } from "../../utils/mcp-tokens";
/**
 * The Owner's MCP Tokens: create one, read its secret once, see when each was used, revoke it.
 * Revoked tokens stay stored and stay out of the list until the Owner asks to see them.
 * The secret lives only in `issued`. Clear it on `dismiss`.
 */
const props = defineProps<{
  tokens?: McpTokenRow[] | null;
  loading?: boolean;
  loadFailed?: boolean;
  /** The token created just now, with its secret. */
  issued?: { id: string; token: string };
  /** The MCP server URL an agent connects to. */
  endpoint?: string;
  busy?: boolean;
  /** Why the last create or revoke failed. */
  message?: string;
}>();
const emit = defineEmits<{ create: []; revoke: [id: string]; retry: []; dismiss: [] }>();
const name = defineModel<string>("name", { default: "" });
/** The token awaiting confirmation in the revoke dialog. */
const revoking = defineModel<Pick<McpTokenRow, "id" | "name">>("revoking");
const { t, n } = useI18n();
const displayDate = useDisplayDate();
const active = computed(() => actionableTokens(props.tokens ?? []));
const revoked = computed(() => (props.tokens ?? []).filter((row) => row.revokedAt));
function confirmRevoke() {
  if (!revoking.value) return;
  const id = revoking.value.id;
  revoking.value = undefined;
  emit("revoke", id);
}
</script>
<template>
  <div class="s-tokens">
    <UiNotice v-if="issued" :key="issued.id" tone="success" :title="$t('token.once')">
      <UiCopyField :label="$t('settings.token')" :value="issued.token" secret />
      <template #actions
        ><UiButton size="sm" @click="$emit('dismiss')">{{
          $t("token.dismiss")
        }}</UiButton></template
      >
    </UiNotice>
    <form class="s-tokens__create" @submit.prevent="$emit('create')">
      <UiField class="s-tokens__field" :label="$t('token.name')"
        ><UiInput v-model="name" required
      /></UiField>
      <UiButton type="submit" icon="key" :disabled="busy || !name.trim()">{{
        $t("token.create")
      }}</UiButton>
    </form>
    <UiNotice v-if="message" tone="danger" :title="message" />
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('token.load')">
      <template #actions
        ><UiButton size="sm" @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiSkeletonList v-else-if="loading" variant="table" />
    <ul v-else-if="active.length" class="s-tokens__list" :aria-label="$t('token.title')">
      <li v-for="row in active" :key="row.id">
        <UiAgentIdentity
          via="token"
          :name="row.clientName"
          :version="row.clientVersion"
          :token-name="row.name"
          :last-active-at="row.lastUsedAt"
        >
          <template #details>
            <code class="s-mono">{{ row.prefix }}…</code>
            <span>{{ $t("settings.tokenCreated", { date: displayDate(row.createdAt) }) }}</span>
          </template>
          <template #action>
            <UiButton variant="danger" size="sm" :disabled="busy" @click="revoking = row">{{
              $t("token.revoke")
            }}</UiButton>
          </template>
        </UiAgentIdentity>
      </li>
    </ul>
    <UiEmptyState v-else-if="!revoked.length" :title="$t('token.none')" icon="key" compact />
    <UiCollapsible
      v-if="!loading && !loadFailed && revoked.length"
      :title="t('token.showRevoked', { n: n(revoked.length) })"
    >
      <ul class="s-tokens__list" :aria-label="t('token.revoked')">
        <li v-for="row in revoked" :key="row.id">
          <UiAgentIdentity
            via="token"
            :name="row.clientName"
            :version="row.clientVersion"
            :token-name="row.name"
            :last-active-at="row.lastUsedAt"
            revoked
          >
            <template #details>
              <code class="s-mono">{{ row.prefix }}…</code>
              <span>{{ $t("settings.tokenCreated", { date: displayDate(row.createdAt) }) }}</span>
            </template>
          </UiAgentIdentity>
        </li>
      </ul>
    </UiCollapsible>
    <UiCopyField v-if="endpoint" :label="$t('token.endpoint')" :value="endpoint" />
    <UiModal
      :open="!!revoking"
      :title="$t('settings.confirm')"
      :description="$t('settings.revokeEffect', { name: revoking?.name })"
      size="sm"
      @update:open="$event || (revoking = undefined)"
    >
      <template #footer>
        <UiButton variant="ghost" @click="revoking = undefined">{{ $t("common.cancel") }}</UiButton>
        <UiButton variant="danger" icon="trash" :disabled="busy" @click="confirmRevoke">{{
          $t("token.revoke")
        }}</UiButton>
      </template>
    </UiModal>
  </div>
</template>
<style scoped>
.s-tokens {
  display: grid;
  gap: var(--s-5);
  min-width: 0;
}
.s-tokens__list {
  display: grid;
  gap: var(--s-3);
  list-style: none;
}
.s-tokens__create {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--s-3);
}
.s-tokens__create .s-tokens__field {
  flex: 1 1 16rem;
}
/* Drops the button to the input's line, below the field label. */
.s-tokens__create > :last-child {
  margin-top: calc(var(--s-text-sm) * 1.35 + var(--s-2));
}
</style>
