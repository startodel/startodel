<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
/**
 * The header of public pages: the landing page, Public Tracks, Public Profiles and legal pages.
 * A signed-in learner sees a way back to their dashboard instead of the sign-in action.
 */
withDefaults(
  defineProps<{
    home?: LinkTarget;
    user?: NavUser;
    /** Where sign-in starts. */
    signIn?: LinkTarget;
    /** Where a signed-in learner's dashboard is. */
    dashboard?: LinkTarget;
  }>(),
  { home: "/", dashboard: "/dashboard" },
);
defineEmits<{ signIn: [] }>();
</script>
<template>
  <header class="s-site">
    <div class="s-site__inner">
      <NuxtLinkLocale :to="home" class="s-site__home" :aria-label="$t('nav.home')">
        <UiLogo :size="32" />
      </NuxtLinkLocale>
      <slot />
      <div class="s-site__actions">
        <UiLanguageSwitcher class="s-site__lang" />
        <UiButton v-if="user" :to="dashboard" size="sm" icon-right="arrow-right">{{
          $t("nav.dashboard")
        }}</UiButton>
        <UiButton
          v-else
          :to="signIn ?? '/signin'"
          target="_self"
          @click="$emit('signIn')"
          size="sm"
          icon-right="arrow-right"
          >{{ $t("nav.signIn") }}</UiButton
        >
      </div>
    </div>
  </header>
</template>
<style scoped>
.s-site {
  container: s-site / inline-size;
  position: sticky;
  top: var(--s-sticky-top, 0px);
  z-index: var(--s-z-nav);
  border-bottom: 1px solid var(--s-line);
  background: var(--s-bg);
}
.s-site__inner {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  max-width: var(--s-page, 72rem);
  min-height: 3.5rem;
  margin: 0 auto;
  padding: 0 var(--s-page-gutter, var(--s-5));
}
.s-site__home {
  display: flex;
  align-items: center;
  min-height: var(--s-control-md);
  color: var(--s-ink);
  text-decoration: none;
}
.s-site__actions {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  margin-left: auto;
}
@container s-site (width > 52rem) {
  .s-site__inner {
    min-height: 4.5rem;
  }
}
@container s-site (max-width: 26rem) {
  .s-site__inner {
    padding-inline: var(--s-3);
  }
  .s-site__actions {
    gap: var(--s-1);
  }
  .s-site__home :deep(.s-logo__word) {
    font-size: var(--s-text-md);
  }
}
@container s-site (max-width: 22rem) {
  .s-site__home :deep(.s-logo__word) {
    display: none;
  }
  .s-site__inner {
    padding-inline: var(--s-2);
  }
}
</style>
