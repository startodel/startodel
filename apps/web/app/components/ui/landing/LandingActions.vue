<script setup lang="ts">
import type { LinkTarget } from "../../../ui-types/nav";
/**
 * The actions of the Landing in the order the page asks for them: a star on GitHub, a Session,
 * and in the closing chapter a visit to the channel.
 */
defineProps<{ signInTo?: LinkTarget; stars?: number | null; final?: boolean }>();
defineEmits<{ signIn: [] }>();
</script>
<template>
  <div class="s-cluster s-home-actions">
    <UiButton variant="primary" icon="star" size="lg" href="https://github.com/startodel/startodel">
      {{ $t("home.github.star") }}
      <span v-if="stars != null" class="s-home-actions__count">{{ $n(stars) }}</span>
    </UiButton>
    <UiButton size="lg" :to="signInTo" icon-right="arrow-right" @click="$emit('signIn')">{{
      $t("home.hero.start")
    }}</UiButton>
    <UiButton v-if="final" size="lg" icon="play" :href="youtubeChannel">{{
      $t("home.cta.youtube")
    }}</UiButton>
  </div>
</template>
<style scoped>
.s-home-actions {
  gap: var(--s-2);
}
.s-home-actions__count {
  margin-inline-start: var(--s-3);
  padding-inline-start: var(--s-3);
  border-inline-start: 1px solid currentColor;
  font: 600 var(--s-text-sm) / 1.4 var(--s-font-mono);
  font-variant-numeric: tabular-nums;
}
@container s-main (max-width: 34rem) {
  .s-home-actions {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
