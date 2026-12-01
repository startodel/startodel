<template>
  <UiLandingBand id="sources" :title="$t('home.sources.title')">
    <template #intro
      ><p>{{ $t("home.sources.intro") }}</p>
      <p>{{ $t("home.sources.check") }}</p></template
    >
    <aside class="sources">
      <h3 class="s-label">{{ $t("home.sources.example") }}</h3>
      <a href="https://www.postgresql.org/docs/current/using-explain.html"
        ><UiIcon name="link" />{{ $t("home.sources.explain") }}</a
      >
      <a href="https://www.postgresql.org/docs/current/planner-stats.html"
        ><UiIcon name="link" />{{ $t("home.sources.statistics") }}</a
      >
      <a href="https://github.com/postgres/postgres"
        ><UiIcon name="github" />{{ $t("home.sources.repo") }}</a
      >
    </aside>
  </UiLandingBand>
</template>
<style scoped>
.sources {
  display: grid;
  padding: var(--s-5);
  gap: var(--s-3);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
}
.sources a {
  display: flex;
  align-items: baseline;
  gap: var(--s-3);
  padding-top: var(--s-3);
  border-top: 1px solid var(--s-line);
  color: var(--s-ink);
  text-underline-offset: 0.2em;
}
.sources a :deep(svg) {
  flex-shrink: 0;
  align-self: center;
  color: var(--s-copper);
}
</style>
