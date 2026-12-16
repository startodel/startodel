<script setup lang="ts">
import type { LinkTarget, NavItem, NavTrack, NavUser } from "../../ui-types/nav";
withDefaults(
  defineProps<{
    items: NavItem[];
    current?: string;
    tracks?: NavTrack[];
    currentTrack?: string;
    user?: NavUser;
    radio?: boolean;
    home?: LinkTarget;
  }>(),
  { home: "/dashboard" },
);
defineEmits<{ logout: [] }>();
const collapsed = defineModel<boolean>("collapsed", { default: false });
const outline = useRailOutline();
const panelId = useId();
const panel = useTemplateRef("panel");
const toggle = useTemplateRef("toggle");
watch(collapsed, (closed) => {
  if (closed && panel.value?.contains(document.activeElement))
    toggle.value?.focus({ preventScroll: true });
});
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
            ref="toggle"
            class="s-rail__toggle"
            :aria-controls="panelId"
            :aria-label="toggleLabel"
            :aria-expanded="!collapsed"
            @click="collapsed = !collapsed"
          >
            <UiIcon :name="collapsed ? 'rail-expand' : 'rail-collapse'" :size="22" />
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
      <!-- SSR of the lazy trigger also prefetches its unopened player and Worker. -->
      <div v-if="radio && user" class="s-rail__radio">
        <ClientOnly><LazyUiNavRadio /></ClientOnly>
      </div>
      <UiLanguageSwitcher compact />
      <UiNavAccount v-if="user" :user="user" @logout="$emit('logout')" />
    </div>
    <div v-if="tracks?.length" :id="panelId" ref="panel" class="s-rail__panel" :inert="collapsed">
      <UiNavProgramme
        :key="outline?.slug"
        :tracks="tracks"
        :current-track="currentTrack"
        :review="items.find((item) => item.id === 'reviews')"
        @select-track="focusTrack = $event"
      />
    </div>
  </aside>
</template>
<style scoped>
.s-rail {
  display: grid;
  grid-template-columns: var(--s-rail-collapsed) calc(var(--s-rail) - var(--s-rail-collapsed));
  grid-template-rows: minmax(0, 1fr);
}
/* Clip the moving panel at the icon strip. Its text and scrollport keep their full width. */
.s-rail__panel {
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  overflow: clip;
  transition: visibility var(--s-dur-2);
}
.s-rail__panel[inert] {
  visibility: hidden;
  pointer-events: none;
}
.s-rail__panel .s-programme {
  background: var(--s-sidebar);
  border-right: 1px solid var(--s-line);
  transition: translate var(--s-dur-2) var(--s-ease);
}
.s-rail__panel[inert] .s-programme {
  translate: -100% 0;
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
.s-rail__radio,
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
.s-rail__toggle[aria-expanded="true"] {
  color: var(--s-stone);
  background: var(--s-selected);
}
.s-rail__toggle[aria-expanded="true"]:hover {
  color: var(--s-ink);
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
