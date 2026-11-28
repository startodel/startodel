<script setup lang="ts">
import { sampleUser, screenPath } from "./sample";
/** The public layout with sample links, shared by the mock public screens. */
defineProps<{ signedIn?: boolean }>();
</script>
<template>
  <UiSiteLayout
    :home="screenPath('landing')"
    :sign-in="screenPath('signin')"
    :dashboard="screenPath('dashboard')"
    :user="signedIn ? sampleUser : undefined"
    :how="{ path: screenPath('landing'), hash: '#how' }"
    :terms="screenPath('legal')"
    :rules="screenPath('legal')"
    ><slot
  /></UiSiteLayout>
</template>
