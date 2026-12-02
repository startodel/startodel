<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{
  signInTo?: LinkTarget;
  busy?: boolean;
  disabled?: boolean;
  forked?: LinkTarget;
}>();
defineEmits<{ fork: [] }>();
</script>
<template>
  <UiButton v-if="forked" variant="primary" :to="forked" icon-right="arrow-right">{{
    $t("public.openFork")
  }}</UiButton>
  <UiTooltip v-else :text="$t('public.forkHint')">
    <UiButton
      variant="primary"
      :to="signInTo"
      icon-right="arrow-right"
      :loading="busy"
      :disabled="disabled"
      @click="!signInTo && $emit('fork')"
      >{{ $t("public.startTrack") }}</UiButton
    >
  </UiTooltip>
</template>
