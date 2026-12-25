<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";

/** The same official lockup and hit area in each product; the rail uses its compact mark. */
defineProps<{
  to: LinkTarget;
  label?: string;
  compact?: boolean;
  /** Reserve space for the Board controls on narrow phones. */
  compactOnPhone?: boolean;
}>();
</script>
<template>
  <NuxtLinkLocale
    :to="to"
    class="s-brand-link"
    :class="{ 's-brand-link--compact': compact, 's-brand-link--responsive': compactOnPhone }"
    :aria-label="label ?? $t('nav.home')"
    :title="label ?? $t('nav.home')"
  >
    <span class="s-brand-link__full" aria-hidden="true">
      <img class="s-brand-link__light" src="/brand/logo.svg" alt="" width="189" height="32" />
      <img class="s-brand-link__dark" src="/brand/logo-dark.svg" alt="" width="189" height="32" />
    </span>
    <span class="s-brand-link__mark" aria-hidden="true">
      <UiLogo variant="tile" :size="30" />
    </span>
  </NuxtLinkLocale>
</template>
<style scoped>
.s-brand-link {
  /* Hosts may reserve just a tap target. Keep the matching artwork here. */
  container: s-brand / inline-size;
  width: calc(30px * 189 / 32);
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  color: var(--s-ink);
  text-decoration: none;
  border-radius: var(--s-radius-xs);
}
.s-brand-link__full {
  display: inline-flex;
  align-items: center;
  width: 100%;
}
.s-brand-link__full img {
  flex: none;
  width: 100%;
  height: auto;
}
.s-brand-link__light {
  display: var(--_brand-light-display);
}
.s-brand-link__dark {
  display: var(--_brand-dark-display);
}
.s-brand-link__mark {
  display: none;
}
.s-brand-link--compact {
  width: 2.75rem;
}
@media (width <= 24rem) {
  .s-brand-link--responsive {
    width: 2.75rem;
  }
}
@container s-brand (max-width: 2.75rem) {
  .s-brand-link__full {
    display: none;
  }
  .s-brand-link__mark {
    display: inline-flex;
  }
}
</style>
