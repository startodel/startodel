<script setup lang="ts">
const revealed = ref(false);
const starter = `async function load(id) {
  const user = await fetchUser(id);
  const tracks = await fetchTracks(id);
  return [user, tracks];
}`;
const solution =
  "\n\n```js\nasync function load(id) {\n  return Promise.all([fetchUser(id), fetchTracks(id)]);\n}\n```";
</script>
<template>
  <UiLandingBand id="exercises" :title="$t('home.exercises.title')">
    <template #intro><p>{{ $t("home.exercises.intro") }}</p></template>
    <UiExercise
      lesson-id="home-sample"
      block-id="parallel-requests"
      language="javascript"
      :starter-code="starter"
      :prompt="$t('home.exercises.prompt')"
      :hints="[$t('home.exercises.hint')]"
      :solution="revealed ? $t('home.exercises.solution') + solution : undefined"
      @reveal="revealed = true"
    />
  </UiLandingBand>
</template>
