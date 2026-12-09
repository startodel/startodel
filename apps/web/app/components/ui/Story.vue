<script setup lang="ts">
const applied = ref(false);
</script>
<template>
  <div>
    <UiLandingHero :applied="applied" />
    <UiStoryProblem />
    <UiStorySolution />
    <UiStorySteps v-model:applied="applied" />
    <UiStoryAdvantages />
    <UiStoryAuthors />
    <UiStoryBuild />
    <UiStoryStart />
  </div>
</template>
