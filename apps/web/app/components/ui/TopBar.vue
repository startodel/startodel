<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
defineEmits<{ logout: [] }>();
withDefaults(
  defineProps<{
    crumbs?: { label: string; to?: LinkTarget }[];
    user?: NavUser;
    settingsTo?: LinkTarget;
    home?: LinkTarget;
  }>(),
  { home: "/dashboard" },
);
</script>
<template>
  <header class="s-chrome-bar s-topbar">
    <UiBrandLink :to="home" class="s-topbar__home" :label="$t('nav.productHub')" />
    <div v-if="$slots.navigation" class="s-topbar__navigation"><slot name="navigation" /></div>
    <UiBreadcrumbs v-if="crumbs?.length" :items="crumbs" class="s-topbar__crumbs" />
    <div class="s-topbar__actions">
      <div v-if="!user" class="s-topbar__lang"><UiLanguageSwitcher /></div>
      <!-- Vue also renders this fallback for empty forwarded or conditional actions. -->
      <slot>
        <span v-if="(crumbs?.length ?? 0) <= 1" class="s-topbar__idle" hidden />
      </slot>
      <div v-if="user" class="s-topbar__user">
        <UiNavAccount
          top-bar
          floating
          language-in-menu
          :user="user"
          :settings-to="settingsTo"
          @logout="$emit('logout')"
        />
      </div>
    </div>
  </header>
</template>
<style scoped>
.s-topbar {
  position: sticky;
  top: var(--s-sticky-top, 0px);
  z-index: var(--s-z-nav);
  gap: var(--s-3);
  background: color-mix(in srgb, var(--s-bg) 92%, transparent);
  backdrop-filter: blur(6px);
}
.s-topbar .s-topbar__home,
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
  .s-topbar {
    min-height: 3rem;
    padding-inline: var(--s-6);
  }
  /* The rail already has the account. Breadcrumb pages keep this bar. */
  .s-topbar__lang {
    display: none;
  }
}
@container s-shell (max-width: 52rem) {
  .s-topbar {
    gap: var(--s-2);
  }
  .s-topbar__crumbs :deep(.s-crumbs__item:last-child:not(:only-child):has(.s-crumbs__here)) {
    display: none;
  }
  .s-topbar .s-topbar__home,
  .s-topbar__navigation,
  .s-topbar__user {
    display: inline-flex;
  }
}
@container s-shell (width < 32rem) {
  .s-topbar:has(.s-topbar__actions > .s-segmented) {
    flex-wrap: wrap;
  }
  .s-topbar__crumbs {
    display: none;
  }
  .s-topbar__crumbs:has(+ .s-topbar__actions > :is(.s-button, .s-segmented)) {
    display: none;
  }
}
@container s-shell (width < 24rem) {
  /* Do not crowd page actions on the smallest screens. At the product entry,
     retain the full lockup even on a phone. */
  .s-topbar:has(.s-topbar__actions > :is(.s-button, .s-segmented)) .s-topbar__home {
    width: 2.75rem;
  }
  .s-topbar:has(.s-topbar__actions > :is(.s-button, .s-segmented))
    .s-topbar__home
    :deep(.s-brand-link__full) {
    display: none;
  }
  .s-topbar:has(.s-topbar__actions > :is(.s-button, .s-segmented))
    .s-topbar__home
    :deep(.s-brand-link__mark) {
    display: inline-flex;
  }
}
</style>
