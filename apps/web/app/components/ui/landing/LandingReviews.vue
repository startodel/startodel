<script setup lang="ts">
defineProps<{ tag: string; applied: boolean }>();
</script>
<template>
  <UiExhibit
    id="reviews"
    :tag="tag"
    :live="applied"
    :title="$t('home.reviews.title')"
    :text="$t('home.reviews.text')"
    :status="applied ? $t('home.reviews.due') : $t('home.reviews.waiting')"
    :label="$t('review.boxes')"
  >
    <UiLeitnerRack
      :counts="applied ? [1, 1, 0, 0, 0] : [0, 1, 0, 0, 0]"
      :current="applied ? 0 : undefined"
    />
  </UiExhibit>
</template>
