<script setup lang="ts">
import type { LinkTarget } from "../../../ui-types/nav";
defineProps<{ signInTo: LinkTarget; stars?: number | null; final?: boolean }>();
defineEmits<{ signIn: [] }>();
</script>
<template>
  <div class="s-cluster s-home-actions">
    <UiButton
      variant="primary"
      size="lg"
      :to="signInTo"
      icon-right="arrow-right"
      @click="$emit('signIn')"
      >{{ $t("nav.signIn") }}</UiButton
    >
    <UiButton size="lg" href="https://github.com/startodel/startodel">
      {{ final || stars == null ? $t("home.github.short") : $t("home.github.star") }}
      <span v-if="stars != null" class="s-home-actions__count">{{ $n(stars) }}</span>
    </UiButton>
    <UiButton v-if="final" size="lg" icon="play" :href="youtubeChannel">{{
      $t("nav.youtube")
    }}</UiButton>
  </div>
</template>
<style scoped>
.s-home-actions {
  gap: var(--s-2);
}
.s-home-actions__count {
  margin-inline-start: var(--s-2);
  padding-inline-start: var(--s-2);
  border-inline-start: 1px solid var(--s-line-strong);
  font: 500 var(--s-text-sm) / 1 var(--s-font-mono);
  font-stretch: 75%;
}
@container s-main (max-width: 29rem) {
  .s-home-actions :deep(.s-button) {
    padding-inline: var(--s-3);
    font-size: var(--s-text-sm);
  }
}
</style>
