<script setup lang="ts">
defineProps<{ tag: string }>();
</script>
<template>
  <UiExhibit
    id="reviews"
    :tag="tag"
    live
    :title="$t('home.reviews.title')"
    :text="$t('home.reviews.text')"
    :status="$t('home.reviews.due')"
    :label="$t('review.boxes')"
  >
    <UiLeitnerRack :counts="[1, 1, 0, 0, 0]" :current="0" />
  </UiExhibit>
</template>
