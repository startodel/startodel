<script setup lang="ts">
import { sampleUser, screenPath } from "../sample";
const props = defineProps<{ state: string }>();
const items = ref(
  props.state === "list"
    ? [
        {
          id: "example",
          name: "How does a request reach a Lesson?",
          updatedAt: "2026-03-15T10:00:00Z",
        },
      ]
    : [],
);
const failed = ref(props.state === "failed");
const localePath = useLocalePath();
function open() {
  return navigateTo(localePath(screenPath("board-workspace")));
}
</script>
<template>
  <UiWorkspaceShell
    kind="boards"
    :user="sampleUser"
    :settings-to="screenPath('settings')"
    :links="{
      learning: screenPath('dashboard'),
      boards: screenPath('board-list'),
      hub: screenPath('dashboard'),
    }"
  >
    <UiBoardList
      :sample-path="screenPath('board-workspace')"
      :list="{ items, failed, more: false, loading: state === 'loading' }"
      @load="failed = false"
      @create="open"
    />
  </UiWorkspaceShell>
</template>
