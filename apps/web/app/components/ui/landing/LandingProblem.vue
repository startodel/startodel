<template>
  <section id="problem" class="s-home-problem">
    <h2 class="s-title">{{ $t("home.problem.title") }}</h2>
    <ul class="s-home-problem__rows" role="list">
      <li><UiIcon name="fork" /><span>{{ $t("home.problem.plan") }}</span></li>
      <li><UiIcon name="clock" /><span>{{ $t("home.problem.recall") }}</span></li>
      <li><UiIcon name="unclear" /><span>{{ $t("home.problem.progress") }}</span></li>
    </ul>
  </section>
</template>
<style scoped>
.s-home-problem__rows {
  margin-top: var(--s-6);
  display: grid;
}
.s-home-problem__rows li {
  display: flex;
  align-items: center;
  gap: var(--s-4);
  padding-block: var(--s-4);
  border-top: 1px dashed var(--s-line-strong);
  color: var(--s-ink-2);
  font: 400 var(--s-text-lg) / 1.4 var(--s-font-read);
}
.s-home-problem__rows :deep(.s-icon) {
  flex-shrink: 0;
  color: var(--s-ink-3);
}
</style>
