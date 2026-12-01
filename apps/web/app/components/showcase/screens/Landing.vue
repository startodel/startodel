<script setup lang="ts">
import { screenPath } from "../sample";
defineProps<{ state?: string }>();
const { data: track } = await useFeaturedTrack();
</script>
<template>
  <ShowcaseSite>
    <UiLanding
      :track="track"
      :error="state === 'error'"
      :sign-in-to="screenPath('signin')"
      :how-to="{ path: screenPath('landing'), hash: '#how' }"
    />
  </ShowcaseSite>
</template>
