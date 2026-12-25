<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
/**
 * A page with one job and no navigation: sign-in and consent. The logo leads home and
 * the content sits in one centred column. The bar shows who is signed in with a way out, or
 * whatever the actions slot puts there instead.
 */
withDefaults(
  defineProps<{
    home?: LinkTarget;
    width?: "sm" | "md" | "lg";
    user?: NavUser;
    /** The product hub uses the same account menu as the two spaces. */
    settingsTo?: LinkTarget;
  }>(),
  { home: "/", width: "sm" },
);
defineEmits<{ logout: [] }>();
</script>
<template>
  <div class="s-focus">
    <header class="s-chrome-bar s-focus__bar">
      <UiBrandLink
        :to="home"
        class="s-focus__home"
        :label="user ? $t('nav.productHub') : undefined"
      />
      <div class="s-focus__actions">
        <UiLanguageSwitcher v-if="!settingsTo" compact />
        <slot name="actions">
          <UiNavAccount
            v-if="user && settingsTo"
            top-bar
            floating
            language-in-menu
            :user="user"
            :settings-to="settingsTo"
            @logout="$emit('logout')"
          />
          <template v-else-if="user">
            <span class="s-focus__who"
              ><UiAvatar :name="user.name || user.login" :src="user.avatarUrl" :size="24" /><bdi>{{
                user.login
              }}</bdi></span
            >
            <UiButton variant="ghost" size="sm" icon="logout" @click="$emit('logout')">{{
              $t("nav.logout")
            }}</UiButton>
          </template>
        </slot>
      </div>
    </header>
    <main class="s-focus__main" :class="'s-focus__main--' + width"><slot /></main>
    <footer v-if="$slots.footer" class="s-focus__foot"><slot name="footer" /></footer>
  </div>
</template>
<style scoped>
.s-focus {
  container: s-focus / inline-size;
  display: flex;
  flex-direction: column;
  min-height: var(--s-shell-height, 100dvh);
  background: var(--s-bg);
}
.s-focus__bar {
  flex-wrap: wrap;
}
.s-focus__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--s-2);
  min-width: 0;
  margin-left: auto;
}
.s-focus__who {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  min-width: 0;
  max-width: 100%;
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-focus__who bdi {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@container s-focus (width < 32rem) {
  .s-focus__bar:has(.s-focus__who) .s-focus__home {
    width: 2.75rem;
  }
}
@container s-focus (width < 26rem) {
  .s-focus__who bdi {
    display: none;
  }
}
.s-focus__main {
  container: s-main / inline-size;
  flex: 1;
  width: 100%;
  max-width: 40rem;
  margin: 0 auto;
  padding: clamp(var(--s-6), 6vh, var(--s-16)) var(--s-5) var(--s-16);
}
.s-focus__main--md {
  max-width: 52rem;
}
.s-focus__main--lg {
  max-width: 70rem;
}
.s-focus__foot {
  padding: var(--s-4) var(--s-5);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
  color: var(--s-muted);
  text-align: center;
}
</style>
