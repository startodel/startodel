<script setup lang="ts">
const { t } = useI18n();
const questions = computed(() => [
  [t("home.faq.cost"), t("home.faq.costText")],
  [t("home.faq.agent"), t("home.faq.agentText")],
  [t("home.faq.privacy"), t("home.faq.privacyText")],
]);
</script>
<template>
  <UiLandingBand id="faq" :title="$t('home.faq.title')">
    <div class="faq">
      <details v-for="[question, answer] in questions" :key="question">
        <summary>{{ question }}</summary>
        <p>{{ answer }}</p>
      </details>
    </div>
  </UiLandingBand>
</template>
<style scoped>
.faq {
  border-top: 1px solid var(--s-line-strong);
}
.faq details {
  border-bottom: 1px solid var(--s-line);
}
.faq summary {
  cursor: pointer;
  padding: var(--s-4) var(--s-1);
  font-weight: 600;
}
.faq summary::marker {
  color: var(--s-copper);
}
.faq p {
  padding: 0 var(--s-4) var(--s-4);
  color: var(--s-ink-2);
}
</style>
