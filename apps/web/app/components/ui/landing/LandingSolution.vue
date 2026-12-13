<script setup lang="ts">
defineProps<{ index: number }>();
</script>
<template>
  <UiChapter
    id="solution"
    :index="index"
    :kicker="$t('home.solution.kicker')"
    :title="$t('home.solution.title')"
    :lead="$t('home.solution.lead')"
  >
    <UiFacts signal="live">
      <UiFact icon="track" :title="$t('home.solution.graph')">{{
        $t("home.solution.graphText")
      }}</UiFact>
      <UiFact icon="lesson" :title="$t('home.solution.lessons')">{{
        $t("home.solution.lessonsText")
      }}</UiFact>
      <UiFact icon="review" :title="$t('home.solution.reviews')">{{
        $t("home.solution.reviewsText")
      }}</UiFact>
      <UiFact icon="progress" :title="$t('home.solution.mastery')">{{
        $t("home.solution.masteryText")
      }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
