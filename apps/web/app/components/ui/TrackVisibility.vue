<script setup lang="ts">
import type { PublishIssue } from "../../../shared/publish-issue";
import { TrackVisibility } from "@startodel/core";
const props = defineProps<{
  current: TrackVisibility;
  inviteReady?: boolean | null;
  auditLoading?: boolean;
  auditFailed?: boolean;
  /** When the Owner accepted the current terms, if they have. */
  accepted?: string | false | null;
  saving?: boolean;
  failed?: boolean;
  /** Advisory wording before publishing, or errors from a failed save. */
  issues?: PublishIssue[];
}>();
defineEmits<{ save: []; retryAudit: [] }>();
const open = defineModel<boolean>("open", { default: false });
const agree = defineModel<boolean>("agree", { default: false });
const displayDate = useDisplayDate();
const target = defineModel<TrackVisibility>("target", { default: "public" });
const ready = computed(
  () =>
    (target.value !== "invite" || (!props.auditLoading && !props.auditFailed)) &&
    target.value !== props.current &&
    (target.value === "private" || !!props.accepted || agree.value),
);
const { t } = useI18n();
const noticeTitle = computed(() => {
  if (!props.failed) return t("visibility.wordingWarning");
  if (!props.issues?.length) return t("visibility.error");
  return target.value === "invite" ? t("audit.blocked") : t("visibility.blocked");
});
function issueParams(issue: PublishIssue) {
  if (!issue.untaughtTerms) return issue.params;
  const terms = issue.untaughtTerms.map(({ term, optionIndex, variantIndex }) => {
    if (optionIndex !== undefined)
      return t("visibility.termOption", { term, option: optionIndex + 1 });
    if (variantIndex !== undefined)
      return t("visibility.termVariant", { term, variant: variantIndex + 1 });
    return t("visibility.termPrompt", { term });
  });
  return { ...issue.params, terms: terms.join(", ") };
}
</script>
<template>
  <UiModal v-model:open="open" :title="$t('visibility.title')">
    <UiRadioGroup
      v-model="target"
      :label="$t('visibility.title')"
      :options="
        TrackVisibility.options.map((value) => ({
          value,
          label: $t(`access.${value}`),
          hint: $t(`visibility.hints.${value}`),
          disabled: value === current,
        }))
      "
    />
    <p v-if="auditLoading" role="status">{{ $t("ui.loading") }}</p>
    <UiNotice v-else-if="auditFailed" tone="danger" :title="$t('common.error')">
      <template #actions>
        <UiButton @click="$emit('retryAudit')">{{ $t("common.retry") }}</UiButton>
      </template>
    </UiNotice>
    <UiNotice
      v-else-if="!failed && inviteReady != null && (target === 'invite' || current === 'invite')"
      :tone="inviteReady ? 'success' : 'info'"
    >
      {{
        inviteReady
          ? $t("audit.ready")
          : current === "invite"
            ? $t("audit.openNeedsReview")
            : $t("audit.requirements")
      }}
    </UiNotice>
    <template v-if="target !== 'private'">
      <ul class="s-visibility__facts">
        <li v-if="target === 'public'">
          <UiIcon name="eye" :size="14" />{{ $t("visibility.shared") }}
        </li>
        <li><UiIcon name="lock" :size="14" />{{ $t("visibility.personal") }}</li>
        <li><UiIcon name="track" :size="14" />{{ $t("visibility.copies") }}</li>
      </ul>
      <p v-if="accepted">{{ $t("visibility.accepted", { date: displayDate(accepted) }) }}</p>
      <UiTermsCheckbox v-else v-model="agree" />
    </template>
    <UiNotice
      v-if="failed || issues?.length"
      :tone="failed ? 'danger' : 'warning'"
      :title="noticeTitle"
    >
      <ul v-if="issues?.length" class="s-visibility__issues">
        <li v-for="(issue, index) in issues" :key="index">
          {{ $t(`visibility.issues.${issue.code}`, issueParams(issue)) }}
        </li>
      </ul>
    </UiNotice>
    <template #footer>
      <UiButton @click="open = false">{{ $t("common.cancel") }}</UiButton>
      <UiButton
        variant="primary"
        :disabled="!ready || saving"
        :loading="saving"
        @click="$emit('save')"
        >{{ target === "public" ? $t("visibility.publish") : $t("common.save") }}</UiButton
      >
    </template>
  </UiModal>
</template>
<style scoped>
.s-visibility__facts {
  display: grid;
  gap: var(--s-2);
  list-style: none;
  font-size: var(--s-text-sm);
}
.s-visibility__facts li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s-3);
  align-items: start;
}
.s-visibility__facts svg {
  margin-top: var(--s-1);
  color: var(--s-muted);
}
.s-visibility__issues {
  margin: 0;
  padding-left: 1.1rem;
}
</style>
