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
      <UiFact :tag="$t('home.solution.plan')" icon="track" :title="$t('home.solution.graph')">{{
        $t("home.solution.graphText")
      }}</UiFact>
      <UiFact :tag="$t('home.solution.order')" icon="lesson" :title="$t('home.solution.lessons')">{{
        $t("home.solution.lessonsText")
      }}</UiFact>
      <UiFact
        :tag="$t('home.solution.memory')"
        icon="review"
        :title="$t('home.solution.reviews')"
        >{{ $t("home.solution.reviewsText") }}</UiFact
      >
      <UiFact
        :tag="$t('home.solution.progress')"
        icon="progress"
        :title="$t('home.solution.mastery')"
        >{{ $t("home.solution.masteryText") }}</UiFact
      >
    </UiFacts>
  </UiChapter>
</template>
