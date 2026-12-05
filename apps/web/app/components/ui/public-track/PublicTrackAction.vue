<script setup lang="ts">
import type { PublicTrackViewer } from "../../../ui-types/track";
/**
 * The one action of a Public Track, in the words that fit who reads it. The Owner opens the
 * workspace, a reader with a Fork opens it, and everyone else starts the Track.
 */
defineProps<{ viewer: PublicTrackViewer; size?: "md" | "lg"; block?: boolean }>();
defineEmits<{ fork: [] }>();
</script>
<template>
  <UiButton
    v-if="viewer.role === 'owner'"
    variant="primary"
    :size="size"
    :block="block"
    icon-right="arrow-right"
    :to="viewer.workspaceTo"
    >{{ $t("public.workspace") }}</UiButton
  >
  <p v-else-if="viewer.isFork && !viewer.forked">{{ $t("analytics.cannotFork") }}</p>
  <UiForkButton
    v-else
    :size="size"
    :block="block"
    :busy="viewer.forking"
    :forked="viewer.forked"
    :sign-in-to="viewer.role === 'guest' ? viewer.signInTo : undefined"
    @fork="$emit('fork')"
  />
</template>
