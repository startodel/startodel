<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
/**
 * The header of public pages: the landing page, Public Tracks, Public Profiles and legal pages.
 * A signed-in Owner sees a way back to the product hub instead of the sign-in action.
 */
withDefaults(
  defineProps<{
    home?: LinkTarget;
    user?: NavUser;
    /** Where sign-in starts. */
    signIn?: LinkTarget;
    /** Where the signed-in Owner chooses a product. */
    cabinet?: LinkTarget;
  }>(),
  { home: "/", cabinet: "/app" },
);
defineEmits<{ signIn: [] }>();
</script>
<template>
  <header class="s-site">
    <div class="s-site__inner">
      <UiBrandLink :to="home" class="s-site__home" :class="{ 's-site__home--signed': user }" />
      <slot />
      <div class="s-site__actions">
        <UiLanguageSwitcher class="s-site__lang" />
        <UiButton v-if="user" :to="cabinet" size="sm" icon-right="arrow-right">{{
          $t("nav.productHub")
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
}
/* The signed-in action has the longer product hub label in both languages. */
@container s-site (width < 29rem) {
  .s-site .s-site__home--signed {
    width: 2.75rem;
  }
}
@container s-site (max-width: 24rem) {
  .s-site .s-site__home {
    width: 2.75rem;
  }
  .s-site__inner {
    padding-inline: var(--s-2);
  }
}
</style>
