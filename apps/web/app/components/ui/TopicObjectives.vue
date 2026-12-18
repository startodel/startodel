<script setup lang="ts">
defineProps<{ objectives: string[]; lang?: string; collapsible?: boolean }>();
const { locale } = useI18n();
const labelId = useId();
</script>

<template>
  <component
    :is="collapsible ? 'details' : 'div'"
    class="s-topic-objectives"
    :class="{ 's-stack': !collapsible }"
  >
    <summary v-if="collapsible" class="s-topic-objectives__toggle" :lang="locale">
      <span :id="labelId">{{ $t("topic.objectives") }}</span>
      <span>· {{ $n(objectives.length) }}</span>
      <UiIcon name="chevron-down" :size="14" />
    </summary>
    <p v-else :id="labelId" class="s-eyebrow" :lang="locale">{{ $t("topic.objectives") }}</p>
    <ul :aria-labelledby="labelId" :lang="lang">
      <li v-for="(objective, i) in objectives" :key="i">{{ objective }}</li>
    </ul>
  </component>
</template>

<style scoped>
.s-topic-objectives {
  --s-gap: var(--s-1);
}
.s-topic-objectives__toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  min-height: var(--s-control-sm);
  color: var(--s-muted);
  font: 500 var(--s-text-xs) / 1.4 var(--s-font-mono);
  cursor: pointer;
}
.s-topic-objectives__toggle::-webkit-details-marker {
  display: none;
}
.s-topic-objectives__toggle:hover {
  color: var(--s-ink);
}
.s-topic-objectives[open] .s-topic-objectives__toggle svg {
  rotate: 180deg;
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
  color: var(--s-stone);
}
</style>
