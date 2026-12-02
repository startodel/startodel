<script setup lang="ts">
const props = defineProps<{ tag: string; applied: boolean }>();
const { level } = useLandingSample(() => props.applied);
</script>
<template>
  <UiExhibit
    id="mastery"
    flush
    :tag="tag"
    :live="applied"
    :title="$t('home.mastery.title')"
    :text="$t('home.mastery.text')"
    :status="applied ? $t('home.mastery.raised') : $t('home.mastery.beforeQuiz')"
  >
    <UiMasteryScale :current="level" :mark="$t('home.board.pressure')">
      <template #how="{ level: step }">
        <template v-if="step === 1">{{ $t("home.mastery.read") }}</template>
        <template v-else-if="step === 2">{{ $t("home.mastery.apply") }}</template>
        <template v-else-if="step > 2">{{ $t("home.mastery.grill") }}</template>
      </template>
    </UiMasteryScale>
  </UiExhibit>
</template>
