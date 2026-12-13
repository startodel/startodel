<script setup lang="ts">
import { screenPath } from "../sample";
defineProps<{ state?: string }>();
const track = { to: screenPath("public-track"), firstLesson: screenPath("lesson") };
</script>
<template>
  <ShowcaseSite landing>
    <UiLanding
      :track="state === 'unavailable' ? null : track"
      :stars="state === 'unavailable' ? null : 42"
      :error="state === 'error'"
      :sign-in-to="screenPath('signin')"
    />
  </ShowcaseSite>
</template>
