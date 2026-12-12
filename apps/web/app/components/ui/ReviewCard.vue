<script setup lang="ts">
/**
 * A ReviewItem: a Topic that is due or coming due. It shows the Review Box interval and
 * the Topic title. Put the actions in the actions slot. The interval, title and actions
 * share a top edge so a wrapping title does not leave a gap under a shorter column.
 */
const formatInterval = useReviewInterval();
const props = defineProps<{
  title: string;
  /** The Review Box, 0 to 4. */
  box: number;
  level: number;
  overdue?: boolean;
}>();
const interval = computed(() => formatInterval(props.box));
</script>
<template>
  <article class="s-review" :class="{ 'is-overdue': overdue }">
    <div class="s-review__box">
      <span class="s-review__pips" aria-hidden="true"
        ><i v-for="n in 5" :key="n" :class="{ 'is-on': n - 1 <= box }"
      /></span>
      <span class="s-review__box-name" aria-hidden="true">{{ interval }}</span>
      <span class="s-sr">{{ $t("review.boxFull", { interval }) }}</span>
    </div>
    <div class="s-review__main">
      <h3 class="s-review__title">{{ title }}</h3>
      <UiMasteryRing :level="level" size="sm" named />
    </div>
    <div v-if="$slots.extra" class="s-review__extra"><slot name="extra" /></div>
    <div v-if="$slots.actions" class="s-review__actions"><slot name="actions" /></div>
  </article>
</template>
<style scoped>
.s-review {
  container: s-review / inline-size;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  overflow-wrap: anywhere;
  align-items: start;
  gap: var(--s-4) var(--s-5);
  padding: var(--s-4) var(--s-5);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
}
.s-review.is-overdue {
  border-color: var(--s-line-strong);
  box-shadow: inset 3px 0 0 var(--s-ochre);
}
.s-review__box {
  display: grid;
  justify-items: center;
  gap: var(--s-2);
}
.s-review__pips {
  display: flex;
  flex-direction: column-reverse;
  gap: 2px;
}
.s-review__pips i {
  width: 1.5rem;
  height: 0.3125rem;
  border-radius: 1px;
  background: var(--s-line);
}
.s-review__pips i.is-on {
  background: var(--s-deep);
}
.s-review__box-name {
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  color: var(--s-muted);
  white-space: nowrap;
}
.s-review__main {
  display: grid;
  gap: var(--s-2);
  min-width: 0;
}
.s-review__title {
  font-size: var(--s-text-lg);
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
}
.s-review__extra,
.s-review__actions {
  grid-column: 1 / -1;
}
.s-review__extra:not(:has(*)) {
  display: none;
}
.s-review__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  gap: var(--s-2);
}
@container s-review (max-width: 24rem) {
  .s-review__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}
@container s-review (width > 34rem) {
  .s-review__extra {
    grid-column: 2 / 3;
  }
  .s-review__actions {
    grid-column: 3;
    grid-row: 1;
    justify-content: flex-end;
  }
}
</style>
