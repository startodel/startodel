<script setup lang="ts">
import type { TrackLanguage } from "@startodel/core";
const props = defineProps<{ language: TrackLanguage; showName?: boolean }>();
const { locale } = useI18n();
const label = computed(() => {
  if (!props.showName) return props.language;
  const name = new Intl.DisplayNames(locale.value, { type: "language" }).of(props.language);
  return name ? props.language + " · " + name : props.language;
});
</script>
<template>
  <UiBadge variant="outline" :title="$t('trackLanguage.label')">
    <span class="s-sr">{{ $t("trackLanguage.label") }} </span>{{ label }}
  </UiBadge>
</template>
