<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{ wrap?: boolean; items: { label: string; to?: LinkTarget }[] }>();
</script>
<template>
  <nav class="s-crumbs" :class="{ 's-crumbs--wrap': wrap }" :aria-label="$t('nav.breadcrumb')">
    <ol class="s-crumbs__list">
      <li v-for="(item, i) in items" :key="i" class="s-crumbs__item">
        <span v-if="i" class="s-crumbs__sep" aria-hidden="true">/</span>
        <NuxtLinkLocale v-if="item.to" class="s-crumbs__link" :to="item.to">{{
          item.label
        }}</NuxtLinkLocale>
        <span
          v-else
          class="s-crumbs__here"
          :aria-current="i === items.length - 1 ? 'page' : undefined"
          >{{ item.label }}</span
        >
      </li>
    </ol>
  </nav>
</template>
<style scoped>
.s-crumbs {
  min-width: 0;
  font: 500 var(--s-text-xs) / 1.4 var(--s-font-mono);
  color: var(--s-muted);
}
.s-crumbs__list {
  display: flex;
  align-items: center;
  min-width: 0;
}
.s-crumbs__item {
  display: flex;
  align-items: center;
  min-width: 0;
}
.s-crumbs__item:last-child {
  flex: 0 1 auto;
}
.s-crumbs__sep {
  flex: none;
  margin: 0 var(--s-2);
  color: var(--s-line-strong);
}
.s-crumbs__link {
  min-width: 0;
  padding-block: max(var(--s-1), (var(--s-control-sm) - 1lh) / 2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--s-muted);
  transition: color var(--s-dur-1) var(--s-ease);
}
.s-crumbs__link:hover {
  color: var(--s-stone);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.s-crumbs__here {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--s-ink);
}
.s-crumbs--wrap .s-crumbs__list {
  flex-wrap: wrap;
  row-gap: var(--s-1);
}
.s-crumbs--wrap :is(.s-crumbs__link, .s-crumbs__here) {
  white-space: normal;
  overflow-wrap: anywhere;
  text-overflow: clip;
}
@container s-main (max-width: 34rem) {
  .s-crumbs--wrap .s-crumbs__list {
    gap: 0 var(--s-2);
  }
  .s-crumbs--wrap .s-crumbs__sep {
    margin-left: 0;
  }
}
</style>
