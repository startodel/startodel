<script setup lang="ts">
import { sampleUser, screenPath } from "../sample";
const props = defineProps<{ state?: string }>();
const filled = {
  goals: ["Understand internals"],
  stack: ["TypeScript", "SQL"],
  experience: "senior" as const,
  notes: "",
  yearsOfExperience: 8,
};
const busy = ref(false);
const localePath = useLocalePath();
function next() {
  busy.value = true;
  const target = localePath(
    screenPath(
      props.state === "edit" ? "settings" : props.state === "start-track" ? "lesson" : "connect",
    ),
  );
  setTimeout(() => navigateTo(target), 500);
}
</script>
<template>
  <UiFocusLayout :home="screenPath('landing')" :user="sampleUser">
    <UiQuestionnaire
      :initial="state === 'filled' || state === 'edit' ? filled : undefined"
      :busy="busy"
      :start-track="state === 'start-track'"
      :edit="state === 'edit'"
      :checked="state === 'errors'"
      @submit="next"
    />
    <template #footer>{{ $t("onboarding.privacy") }}</template>
  </UiFocusLayout>
</template>
