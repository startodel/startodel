<script setup lang="ts">
const config = useRuntimeConfig();
const showcase = computed(() =>
  designShowcaseEnabled(import.meta.dev, config.public.designShowcase),
);
</script>
<template>
  <UiLandingBand id="open" :title="$t('home.open.title')">
    <p>{{ $t("home.open.intro") }}</p>
    <div class="s-cluster">
      <UiButton href="https://github.com/startodel/startodel" size="sm" icon="github">{{
        $t("home.open.github")
      }}</UiButton>
      <UiButton
        href="https://github.com/orgs/startodel/projects/1"
        size="sm"
        icon-right="external"
        >{{ $t("home.open.roadmap") }}</UiButton
      >
      <UiButton
        :to="showcase ? '/design' : undefined"
        :href="
          showcase ? undefined : 'https://github.com/startodel/startodel/tree/main/docs/design'
        "
        size="sm"
        :icon-right="showcase ? 'arrow-right' : 'external'"
        >{{ $t("home.open.design") }}</UiButton
      >
    </div>
  </UiLandingBand>
</template>
