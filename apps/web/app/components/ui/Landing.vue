<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { FeaturedTrack } from "../../composables/useFeaturedTrack";

withDefaults(
  defineProps<{
    track?: FeaturedTrack | null;
    stars?: number | null;
    error?: boolean;
    signInTo?: LinkTarget;
  }>(),
  { signInTo: "/signin" },
);
defineEmits<{ signIn: [] }>();
// The preview is one read Topic with one Quiz. It lasts only for this visit.
const applied = ref(false);
</script>
<template>
  <div class="landing">
    <UiLandingHero :applied="applied" :error="error">
      <UiLandingActions :stars="stars" :sign-in-to="signInTo" @sign-in="$emit('signIn')" />
    </UiLandingHero>
    <div class="s-home-story s-page">
      <UiLandingProblem />
      <UiLandingHow />
    </div>
    <UiLandingLesson :applied="applied" @apply="applied = true" />
    <UiLandingPractice />
    <UiLandingReviews :applied="applied" />
    <UiLandingPublic v-if="track" :track="track" />
    <UiLandingFaq />
    <section id="start" class="s-home-start">
      <div class="s-page s-home-start__inner">
        <h2 class="s-title">{{ $t("home.cta.title") }}</h2>
        <UiLandingActions :stars="stars" :sign-in-to="signInTo" final @sign-in="$emit('signIn')" />
      </div>
    </section>
  </div>
</template>
<style scoped>
.s-home-story {
  display: grid;
  padding-block: clamp(var(--s-10), 5cqi, var(--s-20));
  gap: var(--s-10);
}
.s-home-start {
  background: var(--s-copper-soft);
  border-top: 1px solid var(--s-copper-line);
}
.s-home-start__inner {
  padding-block: clamp(var(--s-10), 6cqi, var(--s-20));
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-6);
}
@container s-main (min-width: 56rem) {
  .s-home-story {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s-16);
  }
}
</style>
