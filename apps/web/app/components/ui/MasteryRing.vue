<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    level: number;
    size?: "sm" | "md" | "lg";
    named?: boolean;
  }>(),
  { size: "md" },
);
const { t } = useI18n();
const { masteryLabel } = useLearningLabels();
const level = computed(() => Math.min(4, Math.max(0, Math.trunc(props.level) || 0)));
const name = computed(() => masteryLabel(level.value));
const label = computed(() => t("ui.mastery", { level: level.value, name: name.value }));
</script>
<template>
  <span
    class="s-mastery"
    :class="'s-mastery--' + size"
    :data-level="level"
    role="img"
    :aria-label="label"
    :title="named ? undefined : label"
  >
    <span class="s-mastery__ring" aria-hidden="true">
      <svg viewBox="0 0 48 48" :style="{ '--_level': 'var(--s-mastery-' + level + ')' }">
        <path
          v-for="step in 4"
          :key="step"
          :class="{ 'is-filled': step <= level }"
          :transform="'rotate(' + (step - 1) * 90 + ' 24 24)'"
          d="M28 4.405A20 20 0 0 1 43.595 20"
        />
      </svg>
      <span class="s-mastery__level">{{ level }}</span>
    </span>
    <span v-if="named" class="s-mastery__name" aria-hidden="true">{{ name }}</span>
  </span>
</template>
<style scoped>
.s-mastery {
  --_diameter: 1.875rem;
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  max-width: 100%;
  color: var(--s-ink);
  vertical-align: middle;
}
.s-mastery--sm {
  --_diameter: 1.625rem;
}
.s-mastery--lg {
  --_diameter: 2.875rem;
  gap: var(--s-3);
}
.s-mastery__ring {
  display: grid;
  place-items: center;
  position: relative;
  flex: none;
  width: var(--_diameter);
  height: var(--_diameter);
  font: 530 max(var(--s-text-xs), calc(var(--_diameter) * 0.39)) / 1 var(--s-font-mono);
  font-variant-numeric: tabular-nums;
}
.s-mastery__ring svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  fill: none;
  stroke: var(--s-mastery-0);
  stroke-width: 2.5;
  stroke-linecap: round;
}
.s-mastery__ring .is-filled {
  stroke: var(--_level);
  stroke-width: 5.2;
}
.s-mastery__name {
  font: 520 var(--s-text-sm) / 1.4 var(--s-font-read);
  white-space: normal;
  overflow-wrap: anywhere;
}
.s-mastery--lg .s-mastery__name {
  font-size: var(--s-text-lg);
}
</style>
