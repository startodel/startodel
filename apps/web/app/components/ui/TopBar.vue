<script setup lang="ts">
import type { LinkTarget, NavItem, NavUser } from "../../ui-types/nav";
defineEmits<{ logout: [] }>();
withDefaults(
  defineProps<{
    crumbs?: { label: string; to?: LinkTarget }[];
    user?: NavUser;
    boards?: NavItem;
    current?: string;
    home?: LinkTarget;
  }>(),
  { home: "/dashboard" },
);
</script>
<template>
  <header class="s-topbar">
    <NuxtLinkLocale :to="home" class="s-topbar__home" :aria-label="$t('nav.home')">
      <UiLogo variant="mark" :size="22" />
    </NuxtLinkLocale>
    <div v-if="$slots.navigation" class="s-topbar__navigation"><slot name="navigation" /></div>
    <div v-if="boards" class="s-topbar__boards">
      <UiTooltip :text="boards.label">
        <NuxtLinkLocale
          :to="boards.to"
          :aria-label="boards.label"
          :aria-current="boards.id === current ? 'page' : undefined"
          ><UiIcon :name="boards.icon" :size="20"
        /></NuxtLinkLocale>
      </UiTooltip>
    </div>
    <UiBreadcrumbs v-if="crumbs?.length" :items="crumbs" class="s-topbar__crumbs" />
    <div class="s-topbar__actions">
      <div class="s-topbar__lang"><UiLanguageSwitcher /></div>
      <!-- Vue also renders this fallback for empty forwarded or conditional actions. -->
      <slot>
        <span v-if="(crumbs?.length ?? 0) <= 1" class="s-topbar__idle" hidden />
      </slot>
      <div v-if="user" class="s-topbar__user">
        <UiNavAccount top-bar :user="user" @logout="$emit('logout')" />
      </div>
    </div>
  </header>
</template>
<style scoped>
.s-topbar {
  position: sticky;
  top: var(--s-sticky-top, 0px);
  z-index: var(--s-z-nav);
  display: flex;
  align-items: center;
  gap: var(--s-3);
  min-height: 3rem;
  padding: 0 var(--s-6);
  border-bottom: 1px solid var(--s-line);
  background: color-mix(in srgb, var(--s-bg) 92%, transparent);
  backdrop-filter: blur(6px);
}
.s-topbar__boards,
.s-topbar__home,
.s-topbar__navigation,
.s-topbar__user {
  display: none;
}
.s-topbar__crumbs {
  flex: 1;
}
.s-topbar__actions {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  margin-left: auto;
}
@container s-shell (width > 52rem) {
  .s-topbar:has(.s-topbar__idle) {
    display: none;
  }
  /* The rail already offers the language. Breadcrumb pages keep this bar. */
  .s-topbar__lang {
    display: none;
  }
}
@container s-shell (max-width: 52rem) {
  .s-topbar {
    padding: 0 var(--s-3) 0 var(--s-4);
    gap: var(--s-2);
  }
  .s-topbar__crumbs :deep(.s-crumbs__item:last-child:not(:only-child):has(.s-crumbs__here)) {
    display: none;
  }
  .s-topbar__boards,
  .s-topbar__boards a {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    flex: none;
    color: var(--s-stone);
    border-radius: var(--s-radius-sm);
  }
  .s-topbar__boards a[aria-current] {
    background: var(--s-selected);
    color: var(--s-copper);
  }
  .s-topbar__home,
  .s-topbar__navigation,
  .s-topbar__user {
    display: inline-flex;
  }
  .s-topbar__home {
    align-items: center;
    justify-content: center;
    width: var(--s-control-md);
    height: var(--s-control-md);
    margin-inline: calc((22px - var(--s-control-md)) / 2);
  }
}
@container s-shell (width < 32rem) {
  .s-topbar__boards + .s-topbar__crumbs {
    display: none;
  }
  /* The home mark still links to the Dashboard beside a page action. */
  .s-topbar__crumbs:has(+ .s-topbar__actions > :is(.s-button, .s-segmented)) {
    display: none;
  }
}
</style>
