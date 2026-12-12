<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import { NuxtLinkLocale } from "#components";
/**
 * A Track in one row: its title and one numbered cell per Topic showing Mastery. The strip reads
 * like a signal meter, so a learner can compare Tracks at a glance.
 */
const props = defineProps<{
  title: string;
  /** The Mastery level of every Topic, in Track order. */
  levels: number[];
  completed: number;
  total?: number;
  note?: string;
  to?: LinkTarget;
}>();
const countArgs = useCountArgs();
const { n, t } = useI18n();
const mastered = computed(() =>
  t("progress.masteredOf", {
    ...countArgs(props.completed),
    total: n(props.total ?? props.levels.length),
  }),
);
</script>
<template>
  <component
    :is="to ? NuxtLinkLocale : 'div'"
    :to="to"
    class="s-trackstrip"
    :class="{ 's-trackstrip--link': to }"
  >
    <div class="s-trackstrip__head">
      <h3 class="s-trackstrip__title">{{ title }}</h3>
      <p class="s-trackstrip__count">
        {{ mastered }}
      </p>
    </div>
    <div
      v-if="levels.length"
      class="s-trackstrip__cells"
      role="img"
      :aria-label="t('progress.mastery') + ' · ' + levels.join(', ')"
    >
      <i
        v-for="(level, i) in levels"
        :key="i"
        :class="'is-l' + level"
        :title="t('ui.mastery', { level, name: t(`mastery.level${level}`) })"
        >{{ level }}</i
      >
    </div>
    <p v-if="note || $slots.default" class="s-trackstrip__note"><slot>{{ note }}</slot></p>
  </component>
</template>
<style scoped>
.s-trackstrip {
  display: grid;
  gap: var(--s-2);
  min-width: 0;
  padding: var(--s-4) 0;
  color: var(--s-ink);
  text-decoration: none;
}
.s-trackstrip--link:hover .s-trackstrip__title {
  text-decoration: underline;
  text-decoration-color: var(--s-copper-fill);
  text-underline-offset: 0.2em;
}
.s-trackstrip__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--s-1) var(--s-4);
}
.s-trackstrip__title {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--s-text-md);
  font-weight: 600;
  line-height: 1.3;
}
.s-trackstrip__count,
.s-trackstrip__note {
  font: 500 var(--s-text-2xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--s-ink-3);
  white-space: nowrap;
}
.s-trackstrip__note {
  text-transform: none;
  letter-spacing: 0.02em;
  white-space: normal;
}
.s-trackstrip__cells {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
}
.s-trackstrip__cells i {
  display: grid;
  place-items: center;
  font: 500 var(--s-text-2xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  height: var(--s-5);
  flex: 1 0 var(--s-4);
  max-width: 2rem;
  border-radius: 1px;
  box-shadow: inset 0 0 0 1px var(--s-copper-fill);
}
.s-trackstrip__cells .is-l0 {
  color: var(--s-ink-3);
  box-shadow: inset 0 0 0 1px var(--s-line-strong);
}
.s-trackstrip__cells .is-l1 {
  color: var(--s-on-mastery-1);
  background: var(--s-mastery-1);
}
.s-trackstrip__cells .is-l2 {
  color: var(--s-on-mastery-2);
  background: var(--s-mastery-2);
}
.s-trackstrip__cells .is-l3 {
  color: var(--s-on-mastery-3);
  background: var(--s-mastery-3);
}
.s-trackstrip__cells .is-l4 {
  color: var(--s-on-mastery-4);
  background: var(--s-mastery-4);
}
</style>
