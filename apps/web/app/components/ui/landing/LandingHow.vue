<script setup lang="ts">
const { t } = useI18n();
const steps = computed(
  () =>
    [
      { icon: "user", title: t("home.how.profile"), text: t("home.how.profileText") },
      {
        icon: "plug",
        title: t("home.how.connect"),
        text: t("home.how.connectText", {
          url: "https://startodel.com/mcp",
          allow: t("oauth.allow"),
        }),
      },
      { icon: "track", title: t("home.how.request"), text: t("home.how.requestText") },
      { icon: "grill", title: t("home.how.study"), text: t("home.how.studyText") },
    ] as const,
);
</script>
<template>
  <UiLandingBand id="how" :title="$t('home.how.title')" wide>
    <ol class="steps">
      <li v-for="(step, i) in steps" :key="step.title" class="steps__step">
        <span class="steps__pad" aria-hidden="true">{{ String(i + 1).padStart(2, "0") }}</span>
        <UiIcon :name="step.icon" :size="20" class="steps__icon" />
        <h3 class="steps__title">{{ step.title }}</h3>
        <p class="steps__text">{{ step.text }}</p>
      </li>
    </ol>
  </UiLandingBand>
</template>
<style scoped>
.steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  list-style: none;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  overflow: hidden;
}
.steps__step {
  position: relative;
  display: grid;
  align-content: start;
  gap: var(--s-2);
  padding: var(--s-5);
  /* Cell borders that collapse whatever the number of columns. */
  box-shadow:
    1px 0 0 var(--s-line),
    0 1px 0 var(--s-line);
}
.steps__pad {
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  color: var(--s-copper);
}
.steps__icon {
  margin-top: var(--s-4);
  color: var(--s-ink);
}
.steps__title {
  font-size: var(--s-text-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
}
.steps__text {
  color: var(--s-ink-2);
}
.steps__text {
  overflow-wrap: anywhere;
}
</style>
