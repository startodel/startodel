<script setup lang="ts">
import { sampleUser } from "../sample";
</script>
<template>
  <UiFocusLayout :user="sampleUser">
    <UiConsentPanel name="Cursor" host="grok.com" />
    <template #footer>{{ $t("oauth.disconnectHint") }}</template>
  </UiFocusLayout>
</template>
