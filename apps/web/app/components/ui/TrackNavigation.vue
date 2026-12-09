<script setup lang="ts">
import type { TrackPageLinks } from "../../ui-types/track";
const props = defineProps<{
  links: TrackPageLinks;
  page: keyof TrackPageLinks;
  trackTitle?: string;
}>();
const { t } = useI18n();
const entries = computed(() => [
  { id: "track", to: props.links.track, label: t("trackPages.track") },
  { id: "audit", to: props.links.audit, label: t("trackPages.audit") },
  { id: "analytics", to: props.links.analytics, label: t("trackPages.analytics") },
  { id: "codes", to: props.links.codes, label: t("trackPages.codes") },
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
      <UiPageHeader v-if="trackTitle" :title="title">
        <template #kicker
          ><NuxtLinkLocale class="s-link" :to="links.track">{{
            trackTitle
          }}</NuxtLinkLocale></template
        >
      </UiPageHeader>
      <nav class="s-tabs__list" :aria-label="t('trackPages.label')">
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
    </div>
    <slot />
  </div>
</template>
