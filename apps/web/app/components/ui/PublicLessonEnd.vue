<script setup lang="ts">
import type { UiLocale } from "../../../shared/locale";
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{
  trackTitle: string;
  trackTo: LinkTarget;
  startTo?: LinkTarget;
  locale?: UiLocale;
  shareUrl?: string;
  shareTitle?: string;
  shareText?: string;
}>();
</script>
<template>
  <div class="s-cluster s-public-lesson-end">
    <UiButton v-if="startTo" variant="primary" :to="startTo" :locale="locale">{{
      $t("public.startTrack")
    }}</UiButton>
    <span v-else>{{ $t("analytics.cannotFork") }}</span>
    <UiShare v-if="shareUrl" :url="shareUrl" :title="shareTitle ?? trackTitle" :text="shareText" />
    <UiButton :to="trackTo" :locale="locale" icon="arrow-left">{{ trackTitle }}</UiButton>
  </div>
</template>
