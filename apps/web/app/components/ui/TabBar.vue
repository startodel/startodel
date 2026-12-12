<script setup lang="ts">
import type { NavItem } from "../../ui-types/nav";
defineProps<{ items: NavItem[]; current?: string }>();
</script>
<template>
  <nav class="s-tabbar" :aria-label="$t('nav.main')">
    <NuxtLinkLocale
      v-for="item in items"
      :key="item.id"
      :to="item.to"
      class="s-tabbar__item"
      :aria-label="
        item.short
          ? [item.label, item.count && item.count + ' ' + $t('nav.pending')]
              .filter(Boolean)
              .join(' ')
          : undefined
      "
      :class="{ 'is-current': item.id === current }"
      :aria-current="item.id === current ? 'page' : undefined"
    >
      <span class="s-tabbar__icon">
        <UiIcon :name="item.icon" :size="18" />
        <span v-if="item.count" class="s-tabbar__count"
          >{{ item.count }}<span class="s-sr">{{ " " + $t("nav.pending") }}</span></span
        >
      </span>
      <span class="s-tabbar__label">{{ item.short ?? item.label }}</span>
    </NuxtLinkLocale>
  </nav>
</template>
<style scoped>
.s-tabbar {
  display: grid;
  grid-auto-flow: column;
  padding: 0 var(--s-1) env(safe-area-inset-bottom);
  border-top: 1px solid var(--s-line);
  background: var(--s-surface);
}
.s-tabbar__item {
  position: relative;
  display: grid;
  min-width: 0;
  justify-items: center;
  gap: var(--s-1);
  padding: var(--s-3) 2px var(--s-2);
  color: var(--s-muted);
  font: 500 var(--s-text-xs) / 1.25 var(--s-font-read);
}
.s-tabbar__item:focus-visible {
  outline-offset: -2px;
}
.s-tabbar__item::before {
  content: "";
  position: absolute;
  top: -1px;
  left: 50%;
  width: 1.5rem;
  height: 2px;
  background: var(--s-copper);
  translate: -50% 0;
  scale: 0 1;
  transition: scale var(--s-dur-2) var(--s-ease);
}
.s-tabbar__item.is-current {
  color: var(--s-ink);
  font-weight: 600;
}
.s-tabbar__item.is-current::before {
  scale: 1 1;
}
.s-tabbar__item.is-current .s-tabbar__icon {
  color: var(--s-slate);
}
.s-tabbar__icon {
  position: relative;
}
.s-tabbar__count {
  position: absolute;
  top: -0.375rem;
  left: 0.75rem;
  min-width: 0.9375rem;
  padding: 0.125rem 0.1875rem;
  border-radius: var(--s-radius-xs);
  background: var(--s-deep);
  color: var(--s-on-deep);
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
  text-align: center;
}
.s-tabbar__label {
  max-width: 100%;
  overflow-wrap: anywhere;
  text-align: center;
}
@container s-shell (max-width: 22rem) {
  .s-tabbar__item {
    padding-inline: 1px;
    letter-spacing: -0.025em;
  }
}
</style>
