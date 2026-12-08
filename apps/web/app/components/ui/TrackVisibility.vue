<script setup lang="ts">
import type { PublishIssue } from "../../../shared/publish-issue";
/** The dialog that publishes a Track or makes it private again. Publishing needs the Terms
 * Acceptance of the current version, so the Owner agrees here unless they already have.
 */
const props = defineProps<{
  /** The Track is public now, so the dialog makes it private. */
  published: boolean;
  /** When the Owner accepted the current terms, if they have. */
  accepted?: string | false | null;
  saving?: boolean;
  failed?: boolean;
  /** Advisory wording before publishing, or errors from a failed save. */
  issues?: PublishIssue[];
}>();
defineEmits<{ save: [] }>();
const open = defineModel<boolean>("open", { default: false });
const agree = defineModel<boolean>("agree", { default: false });
const displayDate = useDisplayDate();
const ready = computed(() => !!(props.published || props.accepted || agree.value));
const { t } = useI18n();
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
  <UiModal
    v-model:open="open"
    :title="published ? $t('visibility.closeTitle') : $t('visibility.publishTitle')"
    :description="published ? $t('visibility.closeInfo') : $t('visibility.publishInfo')"
  >
    <template v-if="!published">
      <ul class="s-visibility__facts">
        <li><UiIcon name="eye" :size="14" />{{ $t("visibility.shared") }}</li>
        <li><UiIcon name="lock" :size="14" />{{ $t("visibility.personal") }}</li>
        <li><UiIcon name="track" :size="14" />{{ $t("visibility.copies") }}</li>
      </ul>
      <p v-if="accepted">{{ $t("visibility.accepted", { date: displayDate(accepted) }) }}</p>
      <UiTermsCheckbox v-else v-model="agree" />
    </template>
    <UiNotice
      v-if="failed || issues?.length"
      :tone="failed ? 'danger' : 'warning'"
      :title="
        failed
          ? issues?.length
            ? $t('visibility.blocked')
            : $t('visibility.error')
          : $t('visibility.wordingWarning')
      "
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
        >{{ published ? $t("visibility.unpublish") : $t("visibility.publish") }}</UiButton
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
  color: var(--s-ink-3);
}
.s-visibility__issues {
  margin: 0;
  padding-left: 1.1rem;
}
</style>
