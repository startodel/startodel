<script setup lang="ts">
import { sampleBoxes } from "../../showcase/sample";
const countArgs = useCountArgs();
const counts = sampleBoxes.map((box) => box.count);
</script>
<template>
  <UiLandingBand id="reviews" :title="$t('home.reviews.title')">
    <template #intro>
      <p>{{ $t("home.reviews.intro") }}</p>
      <p>{{ $t("home.reviews.rule") }}</p>
      <p>{{ $t("home.reviews.practice") }}</p>
    </template>
    <UiLeitnerRack class="home-rack" :counts="counts">
      <template #caption="{ box, count, interval }">
        <strong class="home-rack__box">{{ $t("home.reviews.box", { n: $n(box + 1) }) }}</strong>
        <span>{{ $t("home.reviews.interval", countArgs(interval)) }}</span>
        <span>{{ $t("count.topics", countArgs(count)) }}</span>
      </template>
    </UiLeitnerRack>
    <p>{{ $t("home.reviews.example") }}</p>
  </UiLandingBand>
</template>
<style scoped>
.s-rack.home-rack {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6.25rem), 1fr));
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
  text-align: center;
}
.home-rack__box {
  margin-top: var(--s-1);
  color: var(--s-ink);
}
</style>
