<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";

/** Every layout keeps the same tile. A compact link hides only the wordmark. */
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
    <UiLogo variant="tile" :size="30" aria-hidden="true" />
    <span class="s-brand-link__wordmark" aria-hidden="true">
      <img class="s-brand-link__light" src="/brand/wordmark.svg" alt="" width="149" height="32" />
      <img
        class="s-brand-link__dark"
        src="/brand/wordmark-dark.svg"
        alt=""
        width="149"
        height="32"
      />
    </span>
  </NuxtLinkLocale>
</template>
<style scoped>
.s-brand-link {
  /* Keep the original 24px wordmark scale and 6px gap beside the larger tile. */
  --_wordmark-width: calc(24px * 149 / 32);
  container: s-brand / inline-size;
  width: calc(30px + 6px + var(--_wordmark-width));
  gap: 6px;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  color: var(--s-ink);
  text-decoration: none;
  border-radius: var(--s-radius-xs);
}
.s-brand-link__wordmark {
  display: inline-flex;
  width: var(--_wordmark-width);
}
.s-brand-link__wordmark img {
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
.s-brand-link--compact {
  width: 2.75rem;
}
@media (width < 22.5rem) {
  .s-brand-link--responsive {
    width: 2.75rem;
  }
}
@container s-brand (max-width: 2.75rem) {
  .s-brand-link__wordmark {
    display: none;
  }
}
</style>
