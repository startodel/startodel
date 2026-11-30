<script setup lang="ts">
import type { TranslationNotice } from "../../ui-types/reading";
defineProps<TranslationNotice>();
</script>
<template>
  <UiNotice
    :tone="status === 'stale' ? 'warning' : 'info'"
    :title="status === 'stale' ? $t('reading.staleTitle') : $t('reading.missingTitle')"
  >
    {{ status === "stale" ? $t("reading.stale") : $t("reading.missing") }}
    <template v-if="status === 'stale' && originalTo" #actions>
      <UiButton size="sm" variant="ghost" :to="originalTo" :locale="locale">{{
        $t("reading.original")
      }}</UiButton>
    </template>
  </UiNotice>
</template>
