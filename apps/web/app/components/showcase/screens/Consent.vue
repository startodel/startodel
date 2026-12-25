<script setup lang="ts">
import { sampleUser } from "../sample";
</script>
<template>
  <UiFocusLayout :user="sampleUser">
    <UiConsentPanel scope="mcp" name="Cursor" host="www.cursor.com" />
    <template #footer>{{ $t("oauth.disconnectHint") }}</template>
  </UiFocusLayout>
</template>
