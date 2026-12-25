<script setup lang="ts">
import type { LinkTarget, NavItem, NavTrack, NavUser } from "../../ui-types/nav";
withDefaults(
  defineProps<{
    items: NavItem[];
    settingsTo?: LinkTarget;
    current?: string;
    tracks?: NavTrack[];
    currentTrack?: string;
    user?: NavUser;
    crumbs?: { label: string; to?: LinkTarget }[];
    /** Lets the content run edge to edge, for a canvas such as the Track board. */
    flush?: boolean;
    /** Where the logo leads. */
    home?: LinkTarget;
  }>(),
  { home: "/app" },
);
defineEmits<{ logout: [] }>();
provideStudyOutline();
const panelOpen = ref(false);
const collapsed = defineModel<boolean>("collapsed", { default: false });
const main = useTemplateRef("main");

// Line wrapping above a visible Lesson Block can change when the pane moves.
// Anchor the first visible Block heading without scrolling a page at its start.
function readingAnchor(content: HTMLElement) {
  if (!window.scrollY) return;
  for (const block of content.querySelectorAll(".lesson__blocks > .s-block")) {
    const top = block.getBoundingClientRect().top;
    if (top >= window.innerHeight) break;
    if (top >= 0) return { block, top };
  }
}

// Lay out the reading column once at its destination, then move it from its previous
// position. Animating grid tracks would reflow the Lesson at every intermediate width.
async function setCollapsed(value: boolean) {
  const content = main.value!;
  const left = content.getBoundingClientRect().left;
  const anchor = readingAnchor(content);
  collapsed.value = value;
  await nextTick();
  if (anchor) {
    const delta = anchor.block.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
  }
  content.style.transition = "none";
  const distance = left - content.getBoundingClientRect().left;
  content.style.translate = distance + "px";
  // Commit the starting position before restoring the token-driven transition.
  content.getBoundingClientRect();
  content.style.removeProperty("translate");
  content.style.removeProperty("transition");
}
</script>
<template>
  <div class="s-shell">
    <div class="s-shell__frame" :class="{ 'is-collapsed': collapsed, 'is-empty': !tracks?.length }">
      <a class="s-shell__skip" href="#s-main">{{ $t("nav.skip") }}</a>
      <UiNavRail
        :collapsed="collapsed"
        @update:collapsed="setCollapsed"
        class="s-shell__rail"
        :items="items"
        :settings-to="settingsTo"
        :current="current"
        :tracks="tracks"
        :current-track="currentTrack"
        :user="user"
        :home="home"
        @logout="$emit('logout')"
      >
        <template #foot><slot name="rail-foot" /></template>
      </UiNavRail>
      <div class="s-shell__column">
        <UiTopBar
          :settings-to="settingsTo"
          :crumbs="crumbs"
          :user="user"
          :home="home"
          @logout="$emit('logout')"
        >
          <template v-if="tracks?.length" #navigation>
            <UiModal v-model:open="panelOpen" size="nav" :title="$t('nav.tracks')">
              <template #trigger>
                <button type="button" class="s-shell__programme" :aria-label="$t('nav.tracks')">
                  <UiIcon name="rail" :size="18" />
                  <span>{{ $t("nav.tracks") }}</span>
                </button>
              </template>
              <UiNavProgramme
                class="s-shell__panel"
                :tracks="tracks"
                :current-track="currentTrack"
                @navigate="panelOpen = false"
              />
            </UiModal>
          </template>
          <slot name="actions" />
        </UiTopBar>
        <main
          id="s-main"
          ref="main"
          class="s-shell__main"
          :class="{ 's-shell__main--flush': flush }"
          tabindex="-1"
        >
          <slot />
        </main>
      </div>
      <UiTabBar class="s-shell__tabs" :items="items" :current="current" />
    </div>
  </div>
</template>
<style scoped>
.s-shell {
  container: s-shell / inline-size;
  min-height: var(--s-shell-height, 100dvh);
  background: var(--s-bg);
}
.s-shell__frame {
  display: grid;
  overflow-x: clip;
  grid-template-columns: var(--s-rail) minmax(0, 1fr);
  min-height: var(--s-shell-height, 100dvh);
}
.s-shell__frame:is(.is-collapsed, .is-empty) {
  grid-template-columns: var(--s-rail-collapsed) minmax(0, 1fr);
}
.s-shell__programme {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  padding-inline: var(--s-2);
  justify-content: center;
  border-radius: var(--s-radius-sm);
  min-width: 2.75rem;
  min-height: 2.75rem;
  color: var(--s-stone);
  font-size: var(--s-text-sm);
}
@container s-shell (width < 29rem) {
  .s-shell__programme span {
    display: none;
  }
}
.s-shell__programme:hover {
  background: var(--s-selected);
}
.s-shell__panel.s-programme {
  max-height: min(50rem, calc(100dvh - var(--s-8) - 2px));
  padding: var(--s-2) var(--s-1);
}
.s-shell__panel.s-programme:has(.s-programme__action) {
  height: 100dvh;
  background: var(--s-sidebar);
}
.s-shell__panel :deep(.s-programme__views) {
  padding-right: calc(2.75rem + var(--s-4));
}
.s-shell__skip {
  position: absolute;
  left: var(--s-3);
  top: var(--s-3);
  z-index: var(--s-z-overlay);
  padding: var(--s-2) var(--s-3);
  border-radius: var(--s-radius-sm);
  background: var(--s-solid);
  color: var(--s-on-solid);
  font-size: var(--s-text-sm);
  font-weight: 600;
  translate: 0 -200%;
}
.s-shell__skip:focus-visible {
  translate: 0;
}
.s-shell .s-shell__rail {
  position: sticky;
  z-index: var(--s-z-nav);
  top: var(--s-sticky-top, 0px);
  height: var(--s-shell-height, 100dvh);
}
.s-shell__column {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.s-shell__main {
  container: s-main / inline-size;
  flex: 1;
  width: 100%;
  max-width: 76rem;
  margin: 0 auto;
  padding: var(--s-8) var(--s-8) var(--s-16);
}
.s-shell__main:focus-visible {
  outline: none;
}
.s-shell__main--flush {
  max-width: none;
  padding: 0;
}
.s-shell .s-shell__tabs {
  display: none;
}
@container s-shell (width > 52rem) {
  /* The breadcrumb bar beside the rail is shorter. Sticky Lesson navigation
     and scroll targets must use the same height as the bar above them. */
  .s-shell__column {
    --s-chrome-height: var(--s-12);
  }
  .s-shell__main {
    transition: translate var(--s-dur-2) var(--s-ease);
  }
}
@container s-shell (52rem < width <= 82rem) {
  .s-shell__main:not(.s-shell__main--flush) {
    padding-inline: var(--s-5);
  }
}
@container s-shell (max-width: 52rem) {
  .s-shell__frame,
  .s-shell__frame:is(.is-collapsed, .is-empty) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr auto;
  }
  .s-shell .s-shell__rail {
    display: none;
  }
  .s-shell__main {
    padding: var(--s-5) var(--s-4) var(--s-10);
    scroll-margin-top: var(--s-chrome-height);
  }
  .s-shell__main--flush {
    padding: 0;
  }
  .s-shell .s-shell__tabs {
    display: grid;
    position: sticky;
    bottom: 0;
    z-index: var(--s-z-nav);
  }
}
</style>
