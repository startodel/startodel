<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
import type { ProductSpace } from "../../ui-types/product-space";
import { settingsDestination, spaceHome } from "../../ui-types/product-space";
import type { ProductLinks } from "./ProductSwitcher.vue";
const props = defineProps<{
  kind: "boards" | "settings";
  from?: ProductSpace;
  user?: NavUser;
  links?: ProductLinks;
  settingsTo?: LinkTarget;
}>();
defineEmits<{ logout: [] }>();
const back = computed(
  () => (props.from ? props.links?.[props.from] : props.links?.hub) ?? spaceHome(props.from),
);
const { t } = useI18n();
const backLabel = computed(() =>
  props.from === "learning"
    ? t("nav.productLearning")
    : props.from === "boards"
      ? t("nav.productBoards")
      : t("nav.productHub"),
);
</script>
<template>
  <div class="s-workspace-shell">
    <a class="s-workspace-shell__skip" href="#s-main">{{ $t("nav.skip") }}</a>
    <header class="s-workspace-shell__bar">
      <div class="s-workspace-shell__identity">
        <NuxtLinkLocale
          :to="links?.hub ?? '/app'"
          class="s-workspace-shell__home"
          :aria-label="$t('nav.productHub')"
        >
          <UiLogo :size="24" />
        </NuxtLinkLocale>
        <span class="s-workspace-shell__divider" aria-hidden="true" />
        <UiProductSwitcher v-if="kind === 'boards'" space="boards" :links="links" />
        <span v-else class="s-workspace-shell__account">{{ $t("nav.settings") }}</span>
      </div>
      <UiNavAccount
        v-if="user"
        top-bar
        floating
        language-in-menu
        :user="user"
        :settings-to="
          kind === 'boards' ? (settingsTo ?? settingsDestination('/settings', 'boards')) : undefined
        "
        @logout="$emit('logout')"
      />
    </header>
    <main id="s-main" class="s-workspace-shell__main" tabindex="-1">
      <UiButton
        v-if="kind === 'settings'"
        variant="ghost"
        size="sm"
        icon="arrow-left"
        :to="back"
        class="s-workspace-shell__back"
        >{{ $t("nav.returnToSpace", { product: backLabel }) }}</UiButton
      >
      <slot />
    </main>
  </div>
</template>
<style scoped>
.s-workspace-shell {
  container: s-workspace-shell / inline-size;
  background: var(--s-bg);
  min-height: var(--s-shell-height, 100dvh);
}
.s-workspace-shell__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 3.75rem;
  gap: var(--s-2);
  padding: var(--s-1) var(--s-8);
  border-bottom: 1px solid var(--s-line);
  background: var(--s-bg);
}
.s-workspace-shell__identity {
  display: flex;
  align-items: center;
  gap: var(--s-3);
}
.s-workspace-shell__home {
  display: flex;
  align-items: center;
  min-height: var(--s-control-md);
}
.s-workspace-shell__divider {
  width: 1px;
  height: var(--s-6);
  background: var(--s-line);
}
.s-workspace-shell__account {
  color: var(--s-muted);
  font: 500 var(--s-text-sm) / 1.4 var(--s-font-mono);
}
.s-workspace-shell__main {
  container: s-main / inline-size;
  width: 100%;
  max-width: 76rem;
  padding: var(--s-8) var(--s-8) var(--s-16);
  margin: 0 auto;
}
.s-workspace-shell__main:focus-visible {
  outline: none;
}
.s-workspace-shell .s-workspace-shell__back {
  margin-bottom: var(--s-4);
  padding-inline: 0;
  color: var(--s-stone);
}
.s-workspace-shell__skip {
  position: absolute;
  left: var(--s-3);
  top: var(--s-3);
  z-index: var(--s-z-overlay);
  padding: var(--s-2) var(--s-3);
  border-radius: var(--s-radius-sm);
  background: var(--s-solid);
  color: var(--s-on-solid);
  translate: 0 -200%;
}
.s-workspace-shell__skip:focus-visible {
  translate: 0;
}
@container s-workspace-shell (width < 44rem) {
  .s-workspace-shell__bar {
    padding-inline: var(--s-4);
  }
  .s-workspace-shell__identity {
    gap: var(--s-2);
  }
  .s-workspace-shell__main {
    padding: var(--s-5) var(--s-4) var(--s-10);
  }
}
</style>
