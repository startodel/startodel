<script setup lang="ts">
import { InviteCodeBatch } from "@startodel/core";
import { useNarrow } from "../../ui-types/narrow";
import type { InviteCodeRow } from "../../ui-types/track";
import type { TableColumn } from "./Table.vue";
const props = defineProps<{
  codes?: InviteCodeRow[];
  issue: (batch: InviteCodeBatch) => Promise<string[]>;
  revoke: (id: string) => Promise<void>;
}>();
const { t, n } = useI18n();
const groups = computed(() => [...Map.groupBy(props.codes ?? [], (code) => code.batchId)]);
const date = useDisplayDate();
const label = ref("");
const count = ref("1");
const issued = ref<string[]>([]);
const selected = ref<InviteCodeRow>();
const busy = ref(false);
const failed = ref(false);
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(root, 560);
const columns = computed<TableColumn<InviteCodeRow>[]>(() => [
  { key: "code", label: t("invite.code"), width: "6rem" },
  { key: "status", label: t("invite.status") },
  ...(narrow.value
    ? []
    : [
        { key: "redeemer", label: t("invite.redeemer") },
        { key: "date", label: t("invite.date") },
      ]),
  { key: "action", label: t("access.manage"), align: "right" },
]);
const statusIcon = { unused: "key", redeemed: "check", revoked: "lock" } as const;
const statusTone = { unused: "neutral", redeemed: "verdigris", revoked: "oxide" } as const;
function when(code: InviteCodeRow) {
  const at = code.revokedAt ?? code.redeemedAt;
  return at ? date(at) : "";
}
async function issueBatch() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    issued.value = await props.issue({ label: label.value, count: Number(count.value) });
    label.value = "";
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
async function revokeCode() {
  if (!selected.value || busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    await props.revoke(selected.value.id);
    selected.value = undefined;
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section ref="root" class="s-stack s-invite-codes">
    <UiSectionHeading :title="$t('invite.title')" :count="codes?.length" />
    <form class="s-form-row s-invite-codes__form" @submit.prevent="issueBatch">
      <UiField :label="$t('invite.label')"
        ><UiInput
          v-model="label"
          required
          :maxlength="InviteCodeBatch.shape.label.maxLength ?? undefined"
      /></UiField>
      <UiField class="s-invite-codes__count" :label="$t('invite.count')"
        ><UiInput
          v-model="count"
          type="number"
          :min="InviteCodeBatch.shape.count.minValue ?? undefined"
          :max="InviteCodeBatch.shape.count.maxValue ?? undefined"
          required
      /></UiField>
      <UiButton
        class="s-form-row__action"
        type="submit"
        icon="key"
        :loading="busy"
        :disabled="!label.trim()"
        >{{ $t("invite.issue") }}</UiButton
      >
    </form>
    <UiNotice v-if="failed && !selected" tone="danger" :title="$t('common.error')" />
    <UiEmptyState v-if="codes?.length === 0" icon="key" compact :title="$t('invite.empty')" />
    <section v-for="[batchId, batch] in groups" :key="batchId" class="s-invite-codes__batch">
      <header class="s-invite-codes__batch-head">
        <h3>{{ batch[0]?.label }}</h3>
        <span>{{
          $t("invite.usedOf", {
            used: n(batch.filter((code) => code.status === "redeemed").length),
            total: n(batch.length),
          })
        }}</span>
      </header>
      <UiTable
        :columns="columns"
        :rows="batch"
        :row-key="(row) => row.id"
        :caption="batch[0]?.label ?? $t('invite.title')"
        dense
      >
        <template #cell-code="{ row }">
          <code class="s-invite-codes__tail">…{{ row.codeTail }}</code>
        </template>
        <template #cell-status="{ row }">
          <span class="s-invite-codes__status">
            <UiBadge :icon="statusIcon[row.status]" :tone="statusTone[row.status]">{{
              $t(`invite.${row.status}`)
            }}</UiBadge>
            <span v-if="narrow && (row.redeemer || when(row))" class="s-invite-codes__meta">
              <bdi v-if="row.redeemer">@{{ row.redeemer }}</bdi>
              <template v-if="row.redeemer && when(row)"> · </template>{{ when(row) }}
            </span>
          </span>
        </template>
        <template #cell-redeemer="{ row }">
          <bdi v-if="row.redeemer">@{{ row.redeemer }}</bdi>
        </template>
        <template #cell-date="{ row }">{{ when(row) }}</template>
        <template #cell-action="{ row }">
          <UiButton
            v-if="!row.revokedAt"
            size="sm"
            @click="
              selected = row;
              failed = false;
            "
            >{{ $t("invite.revoke") }}</UiButton
          >
        </template>
      </UiTable>
    </section>
    <UiModal
      :open="!!issued.length"
      :title="$t('invite.title')"
      :description="$t('invite.once')"
      @update:open="issued = []"
    >
      <UiCopyField :label="$t('invite.title')" :value="issued.join('\n')" multiline />
    </UiModal>
    <UiModal
      :open="!!selected"
      :title="$t('invite.revoke')"
      :description="$t('invite.confirm', { tail: selected?.codeTail })"
      @update:open="selected = undefined"
    >
      <UiNotice v-if="failed" tone="danger" :title="$t('common.error')" />
      <template #footer>
        <UiButton @click="selected = undefined">{{ $t("common.cancel") }}</UiButton>
        <UiButton variant="danger" :loading="busy" @click="revokeCode">{{
          $t("invite.revoke")
        }}</UiButton>
      </template>
    </UiModal>
  </section>
</template>
<style scoped>
.s-invite-codes__form > .s-field:first-child {
  flex: 0 1 22rem;
  max-width: 22rem;
}
.s-invite-codes__count {
  flex: 0 1 8rem;
  max-width: 8rem;
}
.s-invite-codes__batch {
  display: grid;
  gap: var(--s-3);
}
.s-invite-codes__batch-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--s-2) var(--s-4);
}
.s-invite-codes__batch-head h3 {
  font-size: var(--s-text-md);
}
.s-invite-codes__batch-head span {
  color: var(--s-ink-3);
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
}
.s-invite-codes__status {
  display: grid;
  justify-items: start;
  gap: var(--s-1);
}
.s-invite-codes__meta {
  color: var(--s-ink-3);
  font-size: var(--s-text-xs);
}
.s-invite-codes__tail {
  font-family: var(--s-font-mono);
  white-space: nowrap;
  overflow-wrap: normal;
}
</style>
