<script setup lang="ts">
import { trackAccessIcon, type TrackAccess } from "../../ui-types/access";
/** How a Track is shared, as a shape and a word. */
defineProps<{ access: TrackAccess }>();
</script>
<template>
  <UiBadge variant="outline" :icon="trackAccessIcon[access]">{{ $t(`access.${access}`) }}</UiBadge>
</template>
