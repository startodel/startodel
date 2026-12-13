<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
/**
 * The frame of public pages: the site header, the page and the footer. It declares the container
 * that public pages query, and sets the page width for the header, the content and the footer.
 */
withDefaults(
  defineProps<{
    home?: LinkTarget;
    user?: NavUser;
    signIn?: LinkTarget;
    dashboard?: LinkTarget;
    terms?: LinkTarget;
    rules?: LinkTarget;
  }>(),
  {
    home: "/",
    terms: "/terms",
    rules: "/rules",
  },
);
defineEmits<{ signIn: [] }>();
</script>
<template>
  <div class="s-site-layout">
    <UiSiteHeader
      :home="home"
      :user="user"
      :sign-in="signIn"
      :dashboard="dashboard"
      @sign-in="$emit('signIn')"
    />
    <main class="s-site-layout__main"><slot /></main>
    <UiFooter
      :links="[
        { label: $t('legal.terms'), to: terms },
        { label: $t('legal.privacy'), to: '/privacy' },
        { label: $t('legal.rules'), to: rules },
        { label: $t('legal.contact'), href: legalContactHref },
        { label: $t('login.source'), href: 'https://github.com/startodel/startodel' },
        { label: $t('nav.youtube'), href: youtubeChannel },
      ]"
    />
  </div>
</template>
<style scoped>
.s-site-layout {
  container: s-site / inline-size;
  --s-page: 84.5rem;
  --s-page-gutter: var(--s-5);
  display: flex;
  flex-direction: column;
  min-height: var(--s-shell-height, 100dvh);
}
.s-site-layout__main {
  container: s-main / inline-size;
  flex: 1;
  width: 100%;
}
</style>
