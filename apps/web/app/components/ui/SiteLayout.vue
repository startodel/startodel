<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
/**
 * The frame of public pages: the site header, the page and the footer. It declares the container
 * that public pages query, and sets the page width for the header, the content and the footer.
 */
withDefaults(
  defineProps<{
    landing?: boolean;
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
  <div class="s-site-layout" :class="{ 's-site-layout--landing': landing }">
    <UiSiteHeader
      :home="home"
      :user="user"
      :sign-in="signIn"
      :dashboard="dashboard"
      @sign-in="$emit('signIn')"
    >
      <nav v-if="landing" class="s-home-nav" :aria-label="$t('home.board.label')">
        <a href="#track">{{ $t("home.board.map") }}</a>
        <a href="#lesson">{{ $t("home.lesson.kicker") }}</a>
        <a href="#practice">{{ $t("home.practice.kicker") }}</a>
        <a href="#reviews">{{ $t("home.reviews.kicker") }}</a>
      </nav>
    </UiSiteHeader>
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
.s-site-layout--landing :deep(.s-site__inner),
.s-site-layout--landing :deep(.s-footer__inner) {
  max-width: 81.5rem;
}
.s-site-layout--landing :deep(.s-site__inner) {
  min-height: 4.25rem;
}
.s-site-layout--landing :deep(.s-site a),
.s-site-layout--landing :deep(.s-site button),
.s-site-layout--landing :deep(.s-footer button),
.s-site-layout--landing :deep(.s-footer a) {
  min-height: max(var(--s-control-sm), 2.75rem);
  min-width: max(var(--s-control-sm), 2.75rem);
}
.s-home-nav {
  display: none;
}
@container s-site (min-width:55rem) {
  .s-site-layout--landing :deep(.s-site__inner) {
    min-height: 5.25rem;
  }
  .s-home-nav {
    display: flex;
    margin-inline-start: auto;
    gap: var(--s-8);
    color: var(--s-muted);
    font-weight: 480;
  }
  .s-home-nav a {
    display: flex;
    align-items: center;
  }
  .s-home-nav a:hover {
    color: var(--s-ink);
    text-decoration: underline;
    text-underline-offset: 0.25em;
  }
}
</style>
