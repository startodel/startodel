<script setup lang="ts">
/** The dialog that confirms leaving a Track. The learner's progress is kept. */
defineProps<{ busy?: boolean }>();
defineEmits<{ leave: [] }>();
const open = defineModel<boolean>("open", { default: false });
</script>
<template>
  <UiModal
    v-model:open="open"
    size="sm"
    :title="$t('track.leaveTitle')"
    :description="$t('track.leaveText')"
  >
    <template #footer>
      <UiButton variant="ghost" @click="open = false">{{ $t("common.cancel") }}</UiButton>
      <UiButton variant="danger" :loading="busy" @click="$emit('leave')">{{
        $t("track.leave")
      }}</UiButton>
    </template>
  </UiModal>
</template>
