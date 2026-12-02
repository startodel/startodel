<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{
  signInTo?: LinkTarget;
  busy?: boolean;
  disabled?: boolean;
  forked?: LinkTarget;
  size?: "md" | "lg";
  block?: boolean;
}>();
defineEmits<{ fork: [] }>();
</script>
<template>
  <UiButton
    v-if="forked"
    variant="primary"
    :size="size"
    :block="block"
    :to="forked"
    icon-right="arrow-right"
    >{{ $t("public.openFork") }}</UiButton
  >
  <UiTooltip v-else :text="$t('public.forkHint')">
    <UiButton
      variant="primary"
      :size="size"
      :block="block"
      :to="signInTo"
      icon-right="arrow-right"
      :loading="busy"
      :disabled="disabled"
      @click="!signInTo && $emit('fork')"
      >{{ $t("public.startTrack") }}</UiButton
    >
  </UiTooltip>
</template>
