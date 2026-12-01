<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { FeaturedTrack } from "../../composables/useFeaturedTrack";
withDefaults(
  defineProps<{
    track?: FeaturedTrack | null;
    /** The last sign-in attempt failed. */
    error?: boolean;
    signInTo?: LinkTarget;
    howTo?: LinkTarget;
  }>(),
  { signInTo: "/signin", howTo: () => ({ path: "/", hash: "#how" }) },
);
defineEmits<{ signIn: [] }>();
</script>
<template>
  <div class="landing">
    <UiLandingHero
      :track="track"
      :error="error"
      :sign-in-to="signInTo"
      :how-to="howTo"
      @sign-in="$emit('signIn')"
    />
    <UiLandingHow />
    <UiLandingSources />
    <UiLandingLesson />
    <UiLandingExercises />
    <UiLandingGrill />
    <UiLandingMastery />
    <UiLandingReviews />
    <UiLandingAgents />
    <UiLandingPublic />
    <UiLandingAudience />
    <UiLandingOpenSource />
    <UiLandingFaq>
      <UiLandingCta :sign-in-to="signInTo" @sign-in="$emit('signIn')" />
    </UiLandingFaq>
  </div>
</template>
