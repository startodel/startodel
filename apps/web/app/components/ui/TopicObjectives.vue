<script setup lang="ts">
defineProps<{ objectives: string[]; lang?: string }>();
const { locale } = useI18n();
const labelId = useId();
</script>

<template>
  <div class="s-topic-objectives s-stack">
    <p :id="labelId" class="s-label" :lang="locale">{{ $t("topic.objectives") }}</p>
    <ul :aria-labelledby="labelId" :lang="lang">
      <li v-for="(objective, i) in objectives" :key="i">{{ objective }}</li>
    </ul>
  </div>
</template>

<style scoped>
.s-topic-objectives {
  --s-gap: var(--s-1);
  margin-block: var(--s-3);
}
.s-topic-objectives ul {
  padding-inline-start: var(--s-5);
  list-style-type: disc;
  overflow-wrap: anywhere;
}
.s-topic-objectives li + li {
  margin-block-start: var(--s-1);
}
.s-topic-objectives li::marker {
  color: var(--s-copper);
}
</style>
