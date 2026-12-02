<script setup lang="ts">
defineProps<{ index: number }>();
</script>
<template>
  <UiChapter
    id="problem"
    :index="index"
    :kicker="$t('home.problem.kicker')"
    :title="$t('home.problem.title')"
    :lead="$t('home.problem.lead')"
  >
    <UiFacts signal="off">
      <UiFact :title="$t('home.problem.plan')">{{ $t("home.problem.planText") }}</UiFact>
      <UiFact :title="$t('home.problem.chaos')">{{ $t("home.problem.chaosText") }}</UiFact>
      <UiFact :title="$t('home.problem.recall')">{{ $t("home.problem.recallText") }}</UiFact>
      <UiFact :title="$t('home.problem.progress')">{{ $t("home.problem.progressText") }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
