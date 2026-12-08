<script setup lang="ts">
import { InviteCodeBatch } from "@startodel/core";
import type { InviteCodeRow } from "../../ui-types/track";
const props = defineProps<{
  codes?: InviteCodeRow[];
  issue: (batch: InviteCodeBatch) => Promise<string[]>;
  revoke: (id: string) => Promise<void>;
}>();
const groups = computed(() => Map.groupBy(props.codes ?? [], (code) => code.batchId));
const date = useDisplayDate();
const label = ref("");
const count = ref("1");
const issued = ref<string[]>([]);
const selected = ref<InviteCodeRow>();
const busy = ref(false);
const failed = ref(false);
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
  <section class="s-stack">
    <UiSectionHeading :title="$t('invite.title')" />
    <form class="s-cluster" @submit.prevent="issueBatch">
      <UiField :label="$t('invite.label')"
        ><UiInput
          v-model="label"
          required
          :maxlength="InviteCodeBatch.shape.label.maxLength ?? undefined"
      /></UiField>
      <UiField :label="$t('invite.count')"
        ><UiInput
          v-model="count"
          type="number"
          :min="InviteCodeBatch.shape.count.minValue ?? undefined"
          :max="InviteCodeBatch.shape.count.maxValue ?? undefined"
          required
      /></UiField>
      <UiButton type="submit" :loading="busy" :disabled="!label.trim()">{{
        $t("invite.issue")
      }}</UiButton>
    </form>
    <UiNotice v-if="failed && !selected" tone="danger" :title="$t('common.error')" />
    <p v-if="codes?.length === 0">{{ $t("invite.empty") }}</p>
    <section v-for="[batchId, batch] in groups" :key="batchId" class="s-stack">
      <h3>{{ batch[0]?.label }}</h3>
      <div v-for="code in batch" :key="code.id" class="s-cluster">
        <code>…{{ code.codeTail }}</code>
        <UiBadge
          :icon="code.status === 'unused' ? 'key' : code.status === 'redeemed' ? 'check' : 'lock'"
          >{{ $t(`invite.${code.status}`) }}</UiBadge
        >
        <span v-if="code.redeemer"
          ><bdi>@{{ code.redeemer }}</bdi> · {{ date(code.redeemedAt!) }}</span
        >
        <span v-if="code.revokedAt">{{ date(code.revokedAt) }}</span>
        <UiButton
          v-else
          size="sm"
          @click="
            selected = code;
            failed = false;
          "
          >{{ $t("invite.revoke") }}</UiButton
        >
      </div>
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
