<script setup lang="ts">
const { t } = useI18n();
const clients = computed(() => [
  t("home.agents.clients.claude"),
  t("home.agents.clients.chatgpt"),
  t("home.agents.clients.grok"),
  t("home.agents.clients.codex"),
  t("home.agents.clients.claudeCode"),
]);
</script>
<template>
  <UiLandingBand id="agents" :title="$t('home.agents.title')">
    <template #intro>
      <p>{{ $t("home.agents.intro") }}</p>
      <ul class="s-cluster" role="list">
        <li v-for="client in clients" :key="client"><UiChip>{{ client }}</UiChip></li>
      </ul>
      <p>{{ $t("home.agents.plans") }}</p>
    </template>
    <h3>{{ $t("home.agents.skills") }}</h3>
    <ul class="home-list">
      <li>{{ $t("home.agents.onboarding") }}</li>
      <li>{{ $t("home.agents.buildTrack") }}</li>
      <li>{{ $t("home.agents.fromRepo") }}</li>
      <li>{{ $t("home.agents.grill") }}</li>
      <li>{{ $t("home.agents.reviews") }}</li>
    </ul>
    <p>{{ $t("home.agents.free") }}</p>
  </UiLandingBand>
</template>
