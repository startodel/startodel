<script setup lang="ts">
import { sampleBoxes } from "../../showcase/sample";
const counts = sampleBoxes.map((box) => box.count);
</script>
<template>
  <UiLandingBand id="reviews" :title="$t('home.reviews.title')">
    <template #intro>
      <p>{{ $t("home.reviews.intro") }}</p>
      <p>{{ $t("home.reviews.rule") }}</p>
      <p>{{ $t("home.reviews.practice") }}</p>
    </template>
    <UiLeitnerRack :counts="counts" />
    <p>{{ $t("home.reviews.example") }}</p>
  </UiLandingBand>
</template>
