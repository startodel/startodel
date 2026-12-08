<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{
  signInTo?: LinkTarget;
  busy?: boolean;
  disabled?: boolean;
  started?: LinkTarget;
  size?: "md" | "lg";
  block?: boolean;
}>();
defineEmits<{ start: [] }>();
</script>
<template>
  <UiButton
    v-if="started"
    variant="primary"
    :size="size"
    :block="block"
    :to="started"
    icon-right="arrow-right"
    >{{ $t("public.openTrack") }}</UiButton
  >
  <UiTooltip v-else :text="$t('public.startHint')">
    <UiButton
      variant="primary"
      :size="size"
      :block="block"
      :to="signInTo"
      icon-right="arrow-right"
      :loading="busy"
      :disabled="disabled"
      @click="!signInTo && $emit('start')"
      >{{ $t("public.startTrack") }}</UiButton
    >
  </UiTooltip>
</template>
