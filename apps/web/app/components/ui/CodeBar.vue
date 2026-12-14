<script setup lang="ts">
defineProps<{ code: string; language: string; title?: string }>();
const { state, copy } = useCopy();
</script>
<template>
  <div class="s-code__bar">
    <span class="s-code__lang">{{ language }}</span>
    <span v-if="title" class="s-code__title">{{ title }}</span>
    <button type="button" class="s-code__copy" :aria-label="$t('ui.copy')" @click="copy(code)">
      <UiIcon :name="state === 'copied' ? 'check' : 'copy'" :size="14" />
      <span role="status">{{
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
  gap: var(--s-3);
  min-height: 2rem;
  min-width: 0;
  flex: 1;
  flex-wrap: wrap;
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-code__lang {
  color: var(--s-stone);
  overflow-wrap: anywhere;
}
.s-code__title {
  flex: 1 1 4rem;
  min-width: 0;
  overflow-wrap: anywhere;
  line-height: 1.45;
  padding-block: var(--s-2);
}
.s-code__copy {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 2.75rem;
  margin-left: auto;
  padding: 0 var(--s-2);
  border-radius: var(--s-radius-xs);
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  color: var(--s-muted);
}
.s-code__copy:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
</style>
