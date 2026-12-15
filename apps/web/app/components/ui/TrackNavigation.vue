<script setup lang="ts">
import type { TrackPageLinks } from "../../ui-types/track";
const props = defineProps<{
  links?: TrackPageLinks;
  page: keyof TrackPageLinks;
  trackTitle?: string;
  lang?: string;
}>();
const { t } = useI18n();
const entries = computed(() => [
  { id: "track", to: props.links?.track, label: t("trackPages.track") },
  { id: "audit", to: props.links?.audit, label: t("trackPages.audit") },
  { id: "analytics", to: props.links?.analytics, label: t("trackPages.analytics") },
  { id: "codes", to: props.links?.codes, label: t("trackPages.codes") },
]);
const title = computed(
  () =>
    ({
      track: props.trackTitle ?? "",
      audit: t("audit.title"),
      analytics: t("analytics.title"),
      codes: t("invite.title"),
    })[props.page],
);
</script>
<template>
  <div class="s-stack">
    <div>
      <UiPageHeader
        v-if="trackTitle"
        class="s-track-nav__title"
        :title="trackTitle"
        :lang="lang"
        voice="content"
      />
      <div class="s-track-nav">
        <nav
          v-if="links"
          class="s-tabs__list s-track-nav__links"
          :aria-label="t('trackPages.label')"
        >
          <template v-for="entry in entries" :key="entry.id">
            <NuxtLinkLocale v-if="entry.to" v-slot="{ href, navigate }" :to="entry.to" custom>
              <a
                class="s-tabs__tab"
                :href="href"
                :aria-current="entry.id === page ? 'page' : undefined"
                @click="navigate"
                >{{ entry.label }}</a
              >
            </NuxtLinkLocale>
          </template>
        </nav>
        <slot name="tools" />
      </div>
    </div>
    <h2 v-if="page !== 'track'" class="s-subtitle">{{ title }}</h2>
    <slot />
  </div>
</template>
<style scoped>
.s-track-nav__title.s-page-header {
  padding-bottom: var(--s-2);
  border: none;
}
.s-track-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2) var(--s-4);
  border-bottom: 1px solid var(--s-line);
}
.s-track-nav .s-tabs__list.s-track-nav__links {
  border: none;
  flex-wrap: wrap;
  gap: 0 var(--s-6);
}
.s-track-nav .s-track-nav__links .s-tabs__tab {
  font-size: var(--s-text-md);
  min-height: var(--s-control-lg);
}
.s-track-nav .s-track-nav__links .s-tabs__tab[aria-current]::after {
  background: var(--s-copper);
}
@container s-main (max-width: 45rem) {
  .s-track-nav {
    border: none;
    gap: var(--s-3);
  }
  .s-track-nav .s-tabs__list.s-track-nav__links {
    width: 100%;
    border-bottom: 1px solid var(--s-line);
  }
}
@container s-main (max-width: 36rem) {
  .s-track-nav .s-tabs__list.s-track-nav__links {
    width: 100%;
    gap: 0 var(--s-2);
    justify-content: space-between;
  }
  .s-track-nav .s-track-nav__links .s-tabs__tab {
    min-height: var(--s-control-md);
    font-size: var(--s-text-sm);
  }
}
</style>
