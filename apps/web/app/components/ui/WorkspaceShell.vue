<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
import type { ProductLinks, ProductSpace } from "../../ui-types/product-space";
import { settingsDestination, spaceHome } from "../../ui-types/product-space";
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
    <header class="s-chrome-bar s-workspace-shell__bar">
      <UiBrandLink
        class="s-workspace-shell__home"
        :to="links?.hub ?? '/app'"
        :label="$t('nav.productHub')"
      />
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
  .s-workspace-shell__main {
    padding: var(--s-5) var(--s-4) var(--s-10);
  }
}
</style>
