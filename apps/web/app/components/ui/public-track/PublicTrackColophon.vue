<script setup lang="ts">
import { NuxtLinkLocale } from "#components";
import type { PublicAuthor, TrackSources } from "@startodel/core";
import type { LinkTarget } from "../../../ui-types/nav";
import type { PublicFork } from "../../../ui-types/track";
import {
  publicReadingLocale,
  publicContentLink,
  type PublicLanguageLink,
} from "../../../../shared/public-language";

/**
 * What stands behind a Public Track, after its story: the longer description, the author, the
 * Track Sources, Forked From, the Visible Languages and the Public Forks. Links that leave the
 * site live here, below the action.
 */
const props = defineProps<{
  overview?: string;
  author: PublicAuthor;
  profileTo?: string;
  publicUrl: string;
  sources: TrackSources;
  forkedFrom?: { login: string; slug: string; to?: LinkTarget } | null;
  forks: PublicFork[];
  /** Where the Owner changes the visibility. Only the Owner gets it. */
  visibilityTo?: LinkTarget;
  languages: PublicLanguageLink[];
  readingLanguage?: string;
  contentLanguage: string;
}>();
const perPage = 4;
const page = ref(1);
const { language, options, filtered } = useTrackLanguageFilter(() => props.forks);
watch(language, () => {
  page.value = 1;
});
const visibleForks = computed(() =>
  filtered.value.slice((page.value - 1) * perPage, page.value * perPage),
);
function forkLink(fork: PublicFork) {
  if (!fork.visibleLanguages?.length) return { to: fork.to };
  const chosen = language.value === "*" ? fork.language : language.value;
  const locale = publicReadingLocale(fork.visibleLanguages, chosen);
  return locale ? publicContentLink(fork.to, locale) : undefined;
}
</script>
<template>
  <footer class="s-page s-stack public__colophon">
    <section v-if="overview" class="s-stack">
      <UiSectionHeading :title="$t('public.about')" />
      <UiProse :markdown="overview" :lang="contentLanguage" />
    </section>
    <div class="s-columns public__footer">
      <section class="s-stack">
        <UiSectionHeading :title="$t('public.author')" />
        <component :is="profileTo ? NuxtLinkLocale : 'div'" :to="profileTo" class="public__author">
          <UiAvatar :name="author.name || author.login" :src="author.avatarUrl" :size="44" />
          <span class="public__identity">
            <strong v-if="author.name">{{ author.name }}</strong>
            <span class="s-muted">@{{ author.login }}</span>
          </span>
          <UiIcon v-if="profileTo" name="arrow-right" :size="16" />
        </component>
        <UiForkedFrom v-if="forkedFrom" v-bind="forkedFrom" />
        <div v-if="visibilityTo">
          <UiButton variant="ghost" size="sm" icon="lock" :to="visibilityTo">{{
            $t("public.visibility")
          }}</UiButton>
        </div>
        <UiLanguageSwitcher
          v-if="languages.length > 1"
          variant="inline"
          :languages="languages"
          :current="readingLanguage"
        />
        <UiReportLink :public-url="publicUrl" />
      </section>
      <UiTrackSources :sources="sources" />
      <section id="forks" class="s-stack">
        <UiTrackFilterHeading
          v-model="language"
          :options="options"
          :title="$t('public.forks')"
          :count="filtered.length"
        />
        <UiTrackCard
          v-for="f in visibleForks"
          :key="f.login + '/' + f.slug"
          :title="f.title"
          v-bind="forkLink(f)"
          :owner="{ login: f.login, name: f.name, to: f.profileTo }"
          :updated="f.updated"
        />
        <UiEmptyState v-if="!forks.length" :title="$t('public.noForks')" icon="fork" compact />
        <UiPagination
          v-if="filtered.length > perPage"
          v-model:page="page"
          :total="filtered.length"
          :per-page="perPage"
          :label="$t('public.forks')"
        />
      </section>
    </div>
  </footer>
</template>
<style scoped>
.public__colophon {
  --s-gap: var(--s-12);
  padding-block: clamp(var(--s-12), 6cqi, var(--s-20));
  overflow-wrap: anywhere;
}
.public__footer {
  --s-gap: var(--s-8);
}
.public__footer :deep(.s-lang) {
  justify-self: start;
}
.public__author {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  width: fit-content;
  color: var(--s-ink);
  text-decoration: none;
}
a.public__author:hover strong {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.public__identity {
  display: grid;
}
</style>
