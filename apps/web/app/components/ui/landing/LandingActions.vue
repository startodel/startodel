<script setup lang="ts">
import type { LinkTarget } from "../../../ui-types/nav";
import type { FeaturedTrack } from "../../../composables/useFeaturedTrack";
defineProps<{
  signInTo: LinkTarget;
  final?: boolean;
  track?: FeaturedTrack | null;
  stars?: number | null;
}>();
defineEmits<{ signIn: [] }>();
</script>
<template>
  <div class="s-home-actions" :class="{ 's-home-actions--final': final }">
    <template v-if="final">
      <svg
        width="112"
        height="28"
        viewBox="0 0 112 28"
        aria-hidden="true"
        fill="none"
        stroke="var(--s-copper)"
        stroke-width="1.75"
      >
        <path d="M6 22H32C56 22 56 6 80 6H101" />
        <circle cx="6" cy="22" r="4" fill="var(--s-copper)" />
        <circle cx="106" cy="6" r="5" />
      </svg>
      <h2 class="s-heading">{{ $t("home.cta.title") }}</h2>
      <p class="s-read s-muted">{{ $t("home.cta.lead") }}</p>
    </template>
    <UiButton
      variant="primary"
      size="lg"
      :to="final ? signInTo : '/dashboard'"
      icon-right="arrow-right"
      @click="final && $emit('signIn')"
      >{{ final ? $t("home.hero.start") : $t("home.products.learnLink") }}</UiButton
    >
    <a v-if="!final" href="#lesson">{{ $t("home.hero.lesson") }}<UiIcon name="arrow-right" /></a>
    <div v-else class="s-cluster s-home-actions__links">
      <template v-if="track">
        <NuxtLinkLocale :to="track.to">{{ $t("home.cta.track") }}</NuxtLinkLocale>
        <NuxtLinkLocale v-if="track.firstLesson" :to="track.firstLesson">{{
          $t("home.cta.first")
        }}</NuxtLinkLocale>
      </template>
      <a href="https://github.com/startodel/startodel" rel="noopener" target="_blank">
        <UiIcon name="star" />{{ $t("home.github.star")
        }}<span v-if="stars != null">{{ $n(stars) }}</span>
      </a>
    </div>
  </div>
</template>
<style scoped>
.s-home-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--s-2) var(--s-6);
}
.s-home-actions .s-button {
  font-size: 0.875rem;
  padding-inline: var(--s-6);
  gap: var(--s-3);
}
.s-home-actions--final {
  flex-direction: column;
  text-align: center;
  padding-block: var(--s-4);
  gap: var(--s-6);
}
.s-home-actions--final h2 {
  max-width: 22em;
  font-size: clamp(2rem, 4cqi, 3rem);
  letter-spacing: -0.04em;
  font-weight: 550;
  margin-top: var(--s-2);
}
.s-home-actions--final p {
  max-width: 32rem;
  font-size: clamp(1rem, 1.35cqi, var(--s-read-size));
}
.s-home-actions--final .s-button {
  margin-top: var(--s-2);
}
.s-home-actions__links {
  justify-content: center;
  gap: 0 var(--s-6);
}
.s-home-actions a:not(.s-button) {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  font: 500 var(--s-text-sm) / 1.4 var(--s-font-mono);
  color: var(--s-stone);
  min-height: var(--s-control-lg);
}
.s-home-actions a:not(.s-button):hover {
  text-decoration: underline;
  text-underline-offset: 0.25em;
}
.s-home-actions a[href="#lesson"] .s-icon {
  rotate: 90deg;
}
@container s-main (max-width: 76rem) {
  .s-home-actions:not(.s-home-actions--final) {
    gap: var(--s-1) var(--s-4);
  }
  .s-home-actions .s-button {
    font-size: var(--s-text-sm);
    padding-inline: var(--s-4);
    gap: var(--s-2);
  }
  .s-home-actions a:not(.s-button) {
    font-size: var(--s-text-xs);
  }
}
</style>
