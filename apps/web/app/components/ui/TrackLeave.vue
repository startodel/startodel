<script setup lang="ts">
import type { TrackVisibility } from "@startodel/core";

/** The dialog that confirms leaving a Track. Progress is kept. Rejoin is offered only when the Track is not private. */
defineProps<{ busy?: boolean; visibility: TrackVisibility }>();
defineEmits<{ leave: [] }>();
const open = defineModel<boolean>("open", { default: false });
</script>
<template>
  <UiModal
    v-model:open="open"
    size="sm"
    :title="$t('track.leaveTitle')"
    :description="visibility === 'private' ? $t('track.leavePrivate') : $t('track.leaveText')"
  >
    <template #footer>
      <UiButton variant="ghost" @click="open = false">{{ $t("common.cancel") }}</UiButton>
      <UiButton variant="danger" :loading="busy" @click="$emit('leave')">{{
        $t("track.leave")
      }}</UiButton>
    </template>
  </UiModal>
</template>
