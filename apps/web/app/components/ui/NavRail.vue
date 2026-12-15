<script setup lang="ts">
import type { LinkTarget, NavItem, NavTrack, NavUser } from "../../ui-types/nav";
withDefaults(
  defineProps<{
    items: NavItem[];
    current?: string;
    tracks?: NavTrack[];
    currentTrack?: string;
    user?: NavUser;
    home?: LinkTarget;
  }>(),
  { home: "/dashboard" },
);
defineEmits<{ logout: [] }>();
const collapsed = defineModel<boolean>("collapsed", { default: false });
const outline = useRailOutline();
// The programme remounts when its Track changes. Hand focus to the new title once it exists.
const rail = useTemplateRef("rail");
const focusTrack = ref<string>();
watch(
  [focusTrack, () => outline?.value?.slug],
  ([target, slug]) => {
    if (!target || target !== slug) return;
    focusTrack.value = undefined;
    if (document.activeElement === document.body)
      rail.value?.querySelector<HTMLElement>(".s-programme__track")?.focus({ preventScroll: true });
  },
  { flush: "post" },
);
const { t } = useI18n();
const toggleLabel = computed(() => (collapsed.value ? t("nav.expand") : t("nav.collapse")));
</script>
<template>
  <aside ref="rail" class="s-rail" :class="{ 's-rail--collapsed': collapsed }">
    <div class="s-rail__icons">
      <NuxtLinkLocale :to="home" class="s-rail__home" :aria-label="$t('nav.home')"
        ><UiLogo variant="tile" :size="30"
      /></NuxtLinkLocale>
      <nav class="s-rail__nav" :aria-label="$t('nav.main')">
        <UiTooltip v-if="tracks?.length" :text="toggleLabel" side="right">
          <button
            type="button"
            class="s-rail__toggle"
            :aria-label="toggleLabel"
            :aria-expanded="!collapsed"
            @click="collapsed = !collapsed"
          >
            <UiIcon name="rail" :size="19" />
          </button>
        </UiTooltip>
        <UiTooltip v-for="item in items" :key="item.id" :text="item.label" side="right">
          <NuxtLinkLocale
            :to="item.to"
            class="s-rail__item"
            :class="{ 'is-current': item.id === current }"
            :aria-current="item.id === current ? 'page' : undefined"
          >
            <UiIcon :name="item.icon" :size="20" />
            <span class="s-sr">{{ item.label }}</span>
            <span v-if="item.count" class="s-rail__count"
              >{{ item.count }}<span class="s-sr">{{ " " + $t("nav.pending") }}</span></span
            >
          </NuxtLinkLocale>
        </UiTooltip>
      </nav>
      <slot name="foot" />
      <UiNavAccount v-if="user" :user="user" @logout="$emit('logout')" />
    </div>
    <UiNavProgramme
      v-if="!collapsed && tracks?.length"
      :tracks="tracks"
      :current-track="currentTrack"
      :review="items.find((item) => item.id === 'reviews')"
      :key="outline?.slug"
      @select-track="focusTrack = $event"
    />
  </aside>
</template>
<style scoped>
.s-rail {
  display: grid;
  grid-template-columns: var(--s-rail-collapsed) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  background: var(--s-sidebar);
  border-right: 1px solid var(--s-line);
}
.s-rail__icons,
.s-rail__nav {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--s-2);
}
.s-rail__icons {
  overflow: hidden auto;
  scrollbar-width: thin;
  padding-block: var(--s-3);
  background: var(--s-bg);
  border-right: 1px solid var(--s-line);
}
.s-rail__nav {
  flex: 1;
}
.s-rail__home,
.s-rail__item,
.s-rail__toggle {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 2.75rem;
  height: 2.75rem;
  color: var(--s-muted);
  border-radius: var(--s-radius-sm);
}
.s-rail__toggle {
  margin-bottom: var(--s-3);
}
.s-rail__toggle::after {
  content: "";
  position: absolute;
  bottom: calc(-1 * var(--s-3));
  width: var(--s-6);
  height: 1px;
  background: var(--s-line);
}
.s-rail__item:hover,
.s-rail__toggle:hover {
  color: var(--s-ink);
  background: var(--s-hover);
}
.s-rail__item.is-current {
  background: var(--s-selected);
  color: var(--s-copper);
}
.s-rail__item.is-current::before {
  content: "";
  position: absolute;
  left: 0;
  height: var(--s-5);
  width: 3px;
  border-radius: var(--s-radius-pill);
  background: currentColor;
}
.s-rail__count {
  position: absolute;
  right: -2px;
  top: -2px;
  padding: 0.1875rem 0.25rem;
  min-width: 1.125rem;
  text-align: center;
  border-radius: var(--s-radius-xs);
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  box-shadow: inset 0 0 0 1px var(--s-bar);
  color: var(--s-on-solid);
  background: var(--s-solid);
}
</style>
