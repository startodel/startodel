<template>
  <UiLandingBand id="audience" :title="$t('home.audience.title')">
    <template #intro><p>{{ $t("home.audience.fit") }}</p></template>
    <h3 class="s-title">{{ $t("home.audience.other") }}</h3>
    <p>{{ $t("home.audience.mismatch") }}</p>
  </UiLandingBand>
</template>
