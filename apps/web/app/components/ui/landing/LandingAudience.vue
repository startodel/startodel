<template>
  <UiLandingBand id="audience" :title="$t('home.audience.title')">
    <template #intro>
      <ul class="home-list">
        <li>{{ $t("home.audience.interview") }}</li>
        <li>{{ $t("home.audience.stack") }}</li>
        <li>{{ $t("home.audience.repo") }}</li>
        <li>{{ $t("home.audience.depth") }}</li>
      </ul>
    </template>
    <h3 class="s-title">{{ $t("home.audience.other") }}</h3>
    <ul class="home-list">
      <li>{{ $t("home.audience.course") }}</li>
      <li>{{ $t("home.audience.certificate") }}</li>
    </ul>
  </UiLandingBand>
</template>
