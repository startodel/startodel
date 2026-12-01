<script setup lang="ts">
import type { FlagStatus } from "@startodel/core";
import { useSampleFlags } from "../sample-flags";
import { screenPath } from "../sample";
const props = defineProps<{ state?: string }>();
const { inbox, change } = useSampleFlags();
const filter = ref<FlagStatus | "all">(props.state === "all" ? "all" : "open");
</script>
<template>
  <ShowcaseApp current="flags" :crumbs="[{ label: $t('comments.nav') }]">
    <UiFeedbackInbox
      v-model:filter="filter"
      :flags="state === 'empty' ? [] : inbox"
      :lesson-path="screenPath('lesson')"
      @change="change"
    />
  </ShowcaseApp>
</template>
