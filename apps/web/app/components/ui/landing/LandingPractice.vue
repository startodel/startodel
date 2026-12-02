<script setup lang="ts">
const { t } = useI18n();
const examples = computed(() => [
  [t("home.practice.write"), t("home.practice.writeTask")],
  [t("home.practice.predict"), t("home.practice.predictTask")],
  [t("home.practice.explain"), t("home.practice.explainTask")],
]);
</script>
<template>
  <section id="practice" class="s-page s-home-practice">
    <div class="s-home-practice__tasks">
      <h2 class="s-title">{{ $t("home.practice.title") }}</h2>
      <dl>
        <div v-for="[kind, task] in examples" :key="kind">
          <dt>{{ kind }}</dt>
          <dd>{{ task }}</dd>
        </div>
      </dl>
    </div>
    <div class="s-home-practice__grill">
      <h3 class="s-label">{{ $t("home.grill.title") }}</h3>
      <blockquote>{{ $t("home.grill.question") }}</blockquote>
      <p>{{ $t("home.grill.intro") }}</p>
    </div>
    <div class="s-home-practice__levels">
      <UiSectionHeading :level="3" :title="$t('home.mastery.title')" />
      <ol role="list">
        <li v-for="level in [0, 1, 2, 3, 4]" :key="level">
          <UiMastery :level="level" show="level" />
          <span>{{ $t(`mastery.level${level}`) }}</span>
        </li>
      </ol>
    </div>
  </section>
</template>
<style scoped>
.s-home-practice {
  display: grid;
  gap: var(--s-8);
  padding-block: clamp(var(--s-10), 5cqi, var(--s-16));
}
.s-home-practice dl {
  margin-top: var(--s-5);
}
.s-home-practice dl div {
  display: grid;
  grid-template-columns: minmax(6rem, 0.6fr) minmax(0, 1.4fr);
  gap: var(--s-3);
  padding-block: var(--s-2);
  border-top: 1px solid var(--s-line);
}
.s-home-practice dt {
  font-weight: 600;
}
.s-home-practice dd,
.s-home-practice__grill p {
  color: var(--s-ink-2);
}
.s-home-practice__grill {
  display: grid;
  gap: var(--s-4);
  align-content: center;
  padding: var(--s-6);
  background: var(--s-surface);
  border-left: 3px solid var(--s-line-strong);
}
.s-home-practice blockquote {
  font: 500 var(--s-text-2xl) / 1.3 var(--s-font-read);
}
.s-home-practice__levels ol {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
  gap: var(--s-3);
  margin-top: var(--s-3);
}
.s-home-practice__levels li {
  display: grid;
  align-content: start;
  gap: var(--s-2);
  padding: var(--s-3) 0;
  border-top: 1px solid var(--s-line-strong);
}
@container s-main (max-width: 32rem) {
  .s-home-practice__levels ol {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .s-home-practice__levels li {
    grid-template-columns: 3.5rem minmax(0, 1fr);
    align-items: baseline;
    padding-block: var(--s-2);
  }
}
@container s-main (min-width: 52rem) {
  .s-home-practice {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s-8) var(--s-12);
  }
  .s-home-practice__levels {
    grid-column: 1 / -1;
  }
}
</style>
