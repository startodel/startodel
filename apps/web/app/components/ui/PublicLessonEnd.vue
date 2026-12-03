<script setup lang="ts">
import type { UiLocale } from "../../../shared/locale";
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{
  trackTitle: string;
  trackTo: LinkTarget;
  startTo: LinkTarget;
  locale?: UiLocale;
}>();
</script>
<template>
  <div class="s-cluster">
    <UiButton variant="primary" :to="startTo" :locale="locale">{{
      $t("public.startTrack")
    }}</UiButton>
    <UiButton :to="trackTo" :locale="locale" icon="arrow-left">{{ trackTitle }}</UiButton>
  </div>
</template>
