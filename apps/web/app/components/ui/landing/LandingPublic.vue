<template>
  <UiLandingBand id="public" :title="$t('home.public.title')">
    <ul class="home-list">
      <li>{{ $t("home.public.intro") }}</li>
      <li>{{ $t("home.public.fork") }}</li>
      <li>{{ $t("home.public.translations") }}</li>
    </ul>
    <p>{{ $t("home.public.privacy") }}</p>
  </UiLandingBand>
</template>
