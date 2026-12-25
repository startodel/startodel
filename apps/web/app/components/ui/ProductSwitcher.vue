<script setup lang="ts">
import { spaceHome, type ProductSpace } from "../../ui-types/product-space";
import type { LinkTarget } from "../../ui-types/nav";
export interface ProductLinks {
  learning?: LinkTarget;
  boards?: LinkTarget;
  hub?: LinkTarget;
}
const props = defineProps<{
  space: ProductSpace;
  compact?: boolean;
  links?: ProductLinks;
}>();
const { t } = useI18n();
const name = computed(() =>
  t(props.space === "learning" ? "nav.productLearning" : "nav.productBoards"),
);
const label = computed(() => t("nav.productSwitch", { product: name.value }));
const items = computed(() => [
  {
    id: "learning",
    label: t("nav.productLearning"),
    icon: props.space === "learning" ? ("check" as const) : ("lesson" as const),
    to: props.links?.learning ?? spaceHome("learning"),
    hint: props.space === "learning" ? t("nav.current") : undefined,
  },
  {
    id: "boards",
    label: t("nav.productBoards"),
    icon: props.space === "boards" ? ("check" as const) : ("diagram" as const),
    to: props.links?.boards ?? spaceHome("boards"),
    hint: props.space === "boards" ? t("nav.current") : undefined,
  },
  {
    id: "hub",
    label: t("nav.productHub"),
    separated: true,
    icon: "dashboard" as const,
    to: props.links?.hub ?? spaceHome(),
  },
]);
</script>
<template>
  <UiMenu :items="items" align="start" :side="compact ? 'right' : 'bottom'">
    <button
      type="button"
      class="s-products"
      :class="{ 's-products--compact': compact }"
      :aria-label="label"
      :title="label"
    >
      <UiIcon
        class="s-products__icon"
        :name="space === 'learning' ? 'lesson' : 'diagram'"
        :size="19"
      />
      <span v-if="!compact" class="s-products__name">{{ name }}</span>
      <UiIcon name="chevron-down" :size="compact ? 11 : 13" />
    </button>
  </UiMenu>
</template>
<style scoped>
.s-products {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  gap: var(--s-2);
  min-height: var(--s-control-md);
  padding-inline: var(--s-2);
  color: var(--s-ink);
  font: 530 var(--s-text-sm) / 1.4 var(--s-font-mono);
  border-radius: var(--s-radius-sm);
}
.s-products__icon {
  display: none;
}
.s-products--compact .s-products__icon {
  display: inline-flex;
}
.s-products--compact {
  width: 2.75rem;
  padding-inline: 0;
  gap: 1px;
  color: var(--s-stone);
}
.s-products:is(:hover, [aria-expanded="true"]) {
  background: var(--s-hover);
}
@container s-shell (width < 24rem) {
  .s-products__name {
    display: none;
  }
  .s-products__icon {
    display: inline-flex;
  }
  .s-products {
    width: 2.75rem;
    padding-inline: 0;
    gap: 1px;
  }
}
</style>
