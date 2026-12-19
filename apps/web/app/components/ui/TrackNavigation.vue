<script setup lang="ts">
import type { TrackPageLinks } from "../../ui-types/track";
const props = defineProps<{
  links?: Partial<TrackPageLinks>;
  page: keyof TrackPageLinks;
  trackTitle?: string;
  lang?: string;
}>();
const { t } = useI18n();
const entries = computed(() => [
  { id: "track", to: props.links?.track, label: t("trackPages.track") },
  {
    id: "exercises",
    to: props.links?.exercises?.to,
    label: t("trackProgress.exercises"),
    count: props.links?.exercises?.count,
  },
  { id: "audit", to: props.links?.audit, label: t("trackPages.audit") },
  { id: "analytics", to: props.links?.analytics, label: t("trackPages.analytics") },
  { id: "codes", to: props.links?.codes, label: t("trackPages.codes") },
]);
const title = computed(
  () =>
    ({
      track: "",
      exercises: "",
      audit: t("audit.title"),
      analytics: t("analytics.title"),
      codes: t("invite.title"),
    })[props.page],
);
// A narrow author navigation scrolls horizontally. Keep the active link in view
// on direct visits without scrolling the document or moving keyboard focus.
const navigation = useTemplateRef("navigation");
onMounted(() => {
  const bar = navigation.value;
  const current = bar?.querySelector<HTMLElement>('[aria-current="page"]');
  if (bar && current) {
    const clipped = current.getBoundingClientRect().right - bar.getBoundingClientRect().right;
    if (clipped > 0) bar.scrollLeft += clipped;
  }
});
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
          ref="navigation"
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
                >{{ entry.label
                }}<span v-if="entry.id === 'exercises'" class="s-tabs__count">{{
                  entry.count ? " · " + $n(entry.count) : ""
                }}</span></a
              >
            </NuxtLinkLocale>
          </template>
        </nav>
        <slot name="tools" />
      </div>
    </div>
    <h2 v-if="title" class="s-subtitle">{{ title }}</h2>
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
  max-width: 100%;
  gap: var(--s-6);
}
.s-track-nav .s-track-nav__links .s-tabs__tab {
  font-size: var(--s-text-md);
  min-height: var(--s-control-lg);
}
/* The shared Tabs stylesheet may arrive only after switching to Programme.
   Set the type here and reserve the separator and two digits through font swaps. */
.s-track-nav__links .s-tabs__count {
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
  min-inline-size: 3.25em;
  white-space: nowrap;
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
    gap: var(--s-4);
  }
  .s-track-nav .s-tabs__list.s-track-nav__links:has(> :nth-child(3)) {
    gap: var(--s-2);
    justify-content: space-between;
  }
  .s-track-nav .s-track-nav__links .s-tabs__tab {
    min-height: var(--s-control-md);
    font-size: var(--s-text-sm);
  }
}
@container s-main (max-width: 23rem) {
  .s-track-nav__links:has(> :nth-child(5)) .s-tabs__count {
    display: none;
  }
}
</style>
