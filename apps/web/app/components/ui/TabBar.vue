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
      :class="{ 'is-current': item.id === current }"
      :aria-current="item.id === current ? 'page' : undefined"
    >
      <span class="s-tabbar__icon">
        <UiIcon :name="item.icon" :size="18" />
        <span v-if="item.count" class="s-tabbar__count"
          >{{ item.count }}<span class="s-sr">{{ " " + $t("nav.pending") }}</span></span
        >
      </span>
      <span class="s-tabbar__label">{{ item.label }}</span>
    </NuxtLinkLocale>
  </nav>
</template>
<style scoped>
.s-tabbar {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(max-content, 1fr);
  padding: 0 var(--s-1) env(safe-area-inset-bottom);
  letter-spacing: -0.015em;
  border-top: 1px solid var(--s-line);
  background: var(--s-surface);
}
.s-tabbar__item {
  position: relative;
  display: grid;
  min-width: 2.75rem;
  min-height: 2.75rem;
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
  color: var(--s-stone);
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
  box-shadow: inset 0 0 0 1px var(--s-bar);
  background: var(--s-solid);
  color: var(--s-on-solid);
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
  text-align: center;
}
.s-tabbar__label {
  text-align: center;
}
@container s-shell (width < 24rem) {
  .s-tabbar {
    grid-auto-flow: row;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .s-tabbar__item {
    align-content: center;
    gap: var(--s-1);
    padding-block: var(--s-2);
  }
  .s-tabbar__item.is-current {
    background: var(--s-well);
    border-radius: var(--s-radius-sm);
  }
}
@container s-shell (19.5rem <= width < 24rem) {
  .s-tabbar__item {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .s-tabbar__count {
    top: -0.75rem;
    left: -0.25rem;
  }
}
</style>
