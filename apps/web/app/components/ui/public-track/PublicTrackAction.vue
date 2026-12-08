<script setup lang="ts">
import type { PublicTrackViewer } from "../../../ui-types/track";
defineProps<{ viewer: PublicTrackViewer; size?: "md" | "lg"; block?: boolean }>();
defineEmits<{ start: [] }>();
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
  <UiStartTrackButton
    v-else
    :size="size"
    :block="block"
    :busy="viewer.starting"
    :started="viewer.started"
    :sign-in-to="viewer.role === 'guest' ? viewer.signInTo : undefined"
    @start="$emit('start')"
  />
</template>
