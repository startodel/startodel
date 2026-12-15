<script setup lang="ts">
defineProps<{ code: string; language: string; title?: string }>();
const { state, copy } = useCopy();
</script>
<template>
  <div class="s-code__bar">
    <span class="s-code__file">
      <span class="s-code__lang">{{ language }}</span>
      <span v-if="title" class="s-code__title">{{ title }}</span>
    </span>
    <button
      type="button"
      class="s-code__copy"
      :aria-label="$t('ui.copy')"
      :title="$t('ui.copy')"
      @click="copy(code)"
    >
      <UiIcon :name="state === 'copied' ? 'check' : 'copy'" :size="14" />
      <span role="status" :class="{ 'is-failed': state === 'failed' }">{{
        state === "copied"
          ? $t("common.copied")
          : state === "failed"
            ? $t("ui.copyManual")
            : $t("ui.copy")
      }}</span>
    </button>
  </div>
</template>
<style scoped>
.s-code__bar {
  display: flex;
  align-items: center;
  container-type: inline-size;
  gap: var(--s-2);
  min-height: var(--s-control-sm);
  min-width: 0;
  flex: 1;
  font: 500 var(--s-text-xs) / 1.45 var(--s-font-mono);
  color: var(--s-muted);
}
.s-code__bar:has(.is-failed) {
  flex-wrap: wrap;
}
.s-code__file {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--s-1) var(--s-3);
  min-width: 0;
  overflow-wrap: anywhere;
  padding-block: var(--s-2);
}
.s-code__lang {
  min-width: var(--s-8);
  color: var(--s-stone);
}
.s-code__title {
  color: var(--s-ink);
}
.s-code__copy {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  justify-content: center;
  flex: none;
  max-width: 100%;
  min-width: 2.75rem;
  min-height: 2.75rem;
  overflow-wrap: anywhere;
  margin-left: auto;
  padding: 0 var(--s-2);
  border-radius: var(--s-radius-xs);
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  color: var(--s-muted);
}
@container (max-width: 18rem) {
  .s-code__lang {
    min-width: 0;
  }
  .s-code__copy [role="status"]:not(.is-failed) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
.s-code__copy:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
</style>
