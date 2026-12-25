<script setup lang="ts">
import { privateTrackPath } from "../../shared/locale";
import { appNavigation, type NavItem } from "../ui-types/nav";
import { settingsDestination } from "../ui-types/product-space";

const { t } = useI18n();
const { user } = useUserSession();
const route = useRoute();
const logout = useLogout();
const collapsed = useCookie<boolean>("startodel-rail-collapsed", {
  default: () => false,
  sameSite: "lax",
  maxAge: 60 * 60 * 24 * 365,
});
const { data: dashboard } = await useDashboard();
const items = computed<NavItem[]>(() => [
  {
    id: "dashboard",
    label: t("nav.dashboard"),
    icon: "dashboard",
    to: "/dashboard",
  },
  {
    id: "reviews",
    label: t("nav.reviews"),
    icon: "review",
    to: "/reviews",
    count: dashboard.value?.dueReviewsCount,
  },
  { id: "grills", label: t("nav.grills"), icon: "grill", to: "/grills" },
  {
    id: "progress",
    label: t("nav.progress"),
    icon: "progress",
    to: "/progress",
  },
  {
    id: "flags",
    label: t("comments.nav"),
    icon: "comment",
    to: "/flags",
    count: dashboard.value?.openFlagCount,
  },
  {
    id: "settings",
    label: t("nav.settings"),
    icon: "settings",
    to: settingsDestination("/settings", "learning"),
  },
]);
const tracks = computed(() =>
  dashboard.value?.tracks.map(({ trackSlug, title, language, percent }) => ({
    id: trackSlug,
    language,
    title,
    to: privateTrackPath(trackSlug),
    percent,
  })),
);
const navigation = computed(() => appNavigation(route.path, items.value));
</script>
<template>
  <UiRoot>
    <UiAppShell
      v-model:collapsed="collapsed"
      style="--s-sticky-top: 0px"
      :items="items"
      :settings-to="settingsDestination('/settings', 'learning')"
      home="/app"
      :tracks="tracks"
      :user="user ?? undefined"
      :current="navigation.current"
      :current-track="navigation.currentTrack"
      :crumbs="navigation.crumbs"
      @logout="logout"
    >
      <slot />
    </UiAppShell>
  </UiRoot>
</template>
