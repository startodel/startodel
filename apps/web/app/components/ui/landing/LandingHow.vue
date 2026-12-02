<template>
  <section id="how">
    <h2 class="s-title">{{ $t("home.how.title") }}</h2>
    <ol class="s-home-steps" role="list">
      <li
        v-for="(step, i) in [$t('home.how.build'), $t('home.how.study'), $t('home.how.review')]"
        :key="step"
      >
        <span class="s-num" aria-hidden="true">{{ $n(i + 1) }}</span>{{ step }}
      </li>
    </ol>
  </section>
</template>
<style scoped>
.s-home-steps {
  display: grid;
  margin-top: var(--s-6);
}
.s-home-steps li {
  display: flex;
  align-items: center;
  gap: var(--s-4);
  padding-block: var(--s-4);
  border-top: 1px solid var(--s-line-strong);
  font-size: var(--s-text-lg);
  line-height: 1.4;
}
.s-home-steps span {
  color: var(--s-copper);
  font-weight: 600;
}
</style>
