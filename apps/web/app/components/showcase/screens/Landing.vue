<script setup lang="ts">
import { screenPath } from "../sample";
defineProps<{ state?: string }>();
</script>
<template>
  <ShowcaseSite>
    <UiLanding
      :error="state === 'error'"
      :sign-in-to="screenPath('signin')"
      :how-to="{ path: screenPath('landing'), hash: '#how' }"
    />
  </ShowcaseSite>
</template>
