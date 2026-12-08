<script setup lang="ts">
import { NuxtLinkLocale } from "#components";
import type { PublicAuthor, TrackSources } from "@startodel/core";
import type { LinkTarget } from "../../../ui-types/nav";
import { type PublicLanguageLink } from "../../../../shared/public-language";

defineProps<{
  overview?: string;
  author: PublicAuthor;
  profileTo?: string;
  publicUrl: string;
  sources: TrackSources;
  /** Where the Owner changes the visibility. Only the Owner gets it. */
  visibilityTo?: LinkTarget;
  languages: PublicLanguageLink[];
  readingLanguage?: string;
  contentLanguage: string;
}>();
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
