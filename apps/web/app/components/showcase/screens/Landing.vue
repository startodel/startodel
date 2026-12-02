<script setup lang="ts">
import { screenPath } from "../sample";
import { sampleFeaturedTrack } from "../featured-track";
defineProps<{ state?: string }>();
</script>
<template>
  <ShowcaseSite>
    <UiLanding
      :track="state === 'unavailable' ? null : sampleFeaturedTrack"
      :stars="state === 'unavailable' ? null : 42"
      :error="state === 'error'"
      :sign-in-to="screenPath('signin')"
    />
  </ShowcaseSite>
</template>
