<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import { NuxtLinkLocale } from "#components";
const indexTag = useIndexTag();
/** The Lessons of a Topic in order. A read Lesson carries a tick. */
defineProps<{
  lessons: {
    id: string;
    title: string;
    lang?: string;
    to?: LinkTarget;
    locale?: "en" | "ru";
    /** Left out on public pages, where there is no Lesson Progress. */
    read?: boolean;
    blocks?: number;
    minutes?: number;
  }[];
  label?: string;
  current?: string;
}>();
const countArgs = useCountArgs();
</script>
<template>
  <ol class="s-lessons" :aria-label="label ?? $t('topic.lessons')">
    <li v-for="(l, i) in lessons" :key="l.id">
      <component
        :is="l.to ? NuxtLinkLocale : 'div'"
        :to="l.to"
        :locale="l.locale"
        :aria-current="current === l.id ? 'step' : undefined"
        class="s-lessons__row"
        :class="{ 'is-read': l.read }"
      >
        <span class="s-lessons__tag">{{ indexTag("lesson", i + 1) }}</span>
        <span class="s-lessons__title" :lang="l.lang">{{ l.title }}</span>
        <span class="s-lessons__facts">
          <span v-if="l.blocks">{{ $t("count.blocks", countArgs(l.blocks)) }}</span>
          <span v-if="l.minutes">{{ $t("lesson.minutes", { n: l.minutes }) }}</span>
        </span>
        <span v-if="l.read !== undefined" class="s-lessons__state">
          <UiIcon v-if="l.read" name="check" :size="14" /><UiIcon
            v-else-if="current === l.id"
            name="play"
            :size="14"
          /><span class="s-sr">{{ l.read ? $t("topic.read") : $t("lesson.unread") }}</span>
        </span>
        <UiIcon v-if="l.to" name="chevron-right" :size="14" class="s-lessons__go" />
      </component>
    </li>
  </ol>
</template>
<style scoped>
.s-lessons {
  list-style: none;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  overflow: hidden;
}
.s-lessons li + li {
  border-top: 1px solid var(--s-line);
}
.s-lessons__row {
  display: grid;
  min-height: var(--s-control-md);
  grid-template-columns: auto minmax(0, 1fr) auto 1rem auto;
  align-items: center;
  gap: var(--s-3);
  padding: var(--s-3) var(--s-4);
  color: var(--s-ink);
  text-decoration: none;
}
a.s-lessons__row[aria-current="step"] {
  background: var(--s-selected);
  box-shadow: inset 3px 0 var(--s-copper);
}
a.s-lessons__row:hover {
  background: var(--s-hover);
}
a.s-lessons__row:focus-visible {
  outline-offset: -2px;
}
.s-lessons__tag,
.s-lessons__facts {
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  color: var(--s-muted);
}
.s-lessons__title {
  overflow-wrap: anywhere;
  font-weight: 600;
  line-height: 1.3;
}
.s-lessons__facts {
  display: flex;
  gap: var(--s-3);
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.s-lessons__state {
  display: grid;
  color: var(--s-sage);
}
[aria-current="step"] .s-lessons__state {
  color: var(--s-copper);
}
.s-lessons__go {
  grid-column: -2;
  color: var(--s-muted);
}
@container (max-width: 30rem) {
  .s-lessons__row {
    grid-template-columns: auto minmax(0, 1fr) 1rem auto;
    gap: var(--s-2);
    padding-inline: var(--s-3);
  }
  .s-lessons__facts {
    display: none;
  }
}
</style>
