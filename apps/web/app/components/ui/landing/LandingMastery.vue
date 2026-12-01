<script setup lang="ts">
const { t } = useI18n();
const evidence = computed(() => [
  t("home.mastery.zero"),
  t("home.mastery.one"),
  t("home.mastery.two"),
  t("home.mastery.three"),
  t("home.mastery.four"),
]);
</script>
<template>
  <UiLandingBand id="mastery" :title="$t('home.mastery.title')">
    <template #intro><p>{{ $t("home.mastery.intro") }}</p></template>
    <ol class="scale" :aria-label="$t('progress.levels')">
      <li v-for="(rule, level) in evidence" :key="level">
        <UiMastery :level="level" size="lg" />
        <div>
          <strong>{{ $t(`mastery.level${level}`) }}</strong>
          <p>{{ rule }}</p>
        </div>
      </li>
    </ol>
  </UiLandingBand>
</template>
<style scoped>
.scale {
  list-style: none;
  border-top: 1px solid var(--s-line-strong);
}
.scale li {
  display: flex;
  align-items: baseline;
  gap: var(--s-5);
  padding-block: var(--s-3);
  border-bottom: 1px solid var(--s-line);
}
.scale p {
  color: var(--s-ink-2);
}
</style>
