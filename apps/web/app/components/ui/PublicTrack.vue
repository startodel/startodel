<script setup lang="ts">
import { NuxtLinkLocale } from "#components";
import type { PublicAuthor, TrackSources } from "@startodel/core";
import type { BoardEdge } from "../../ui-types/board";
import type { LinkTarget } from "../../ui-types/nav";
import type { PublicFork } from "../../ui-types/track";
import type { TranslationNotice } from "../../ui-types/reading";
import {
  publicReadingLocale,
  publicContentLink,
  type PublicLanguageLink,
} from "../../../shared/public-language";
import type { publicTrackTopics } from "../../utils/public-track";

/** A Public Track as anyone reads it: the heading with the Fork action, the board, the
 * syllabus, the Track Sources, the author and the Public Forks.
 */
const props = withDefaults(
  defineProps<{
    title: string;
    slug: string;
    description: ReturnType<typeof splitTrackDescription>;
    author: PublicAuthor;
    profileTo?: string;
    publicUrl: string;
    topics: ReturnType<typeof publicTrackTopics>;
    edges: BoardEdge[];
    sources: TrackSources;
    /** The Track this one was forked from. It links to the source while the source is public. */
    forkedFrom?: { login: string; slug: string; to?: LinkTarget } | null;
    /** Who reads the page: the Owner, a signed-in learner or a guest. */
    viewer: "owner" | "learner" | "guest";
    forking?: boolean;
    forkFailed?: boolean;
    forks: PublicFork[];
    /** The Owner's own Track page. */
    workspaceTo: LinkTarget;
    /** Where the Owner changes the visibility. */
    visibilityTo: LinkTarget;
    /** Where a guest signs in to create a Fork. */
    signInTo: LinkTarget;
    forked?: LinkTarget;
    contentLanguage: string;
    /** Visible Languages, each linking to this Track in that language. */
    languages?: PublicLanguageLink[];
    /** The Reading Language of this page, marked in the switcher. */
    readingLanguage?: string;
    /** Shown when the Track or a Topic falls back, or when a Translation is stale. */
    translation?: TranslationNotice;
  }>(),
  { languages: () => [] },
);
defineEmits<{ fork: [] }>();
const countArgs = useCountArgs();
const { locale } = useI18n();
const languageName = computed(() =>
  new Intl.DisplayNames(locale.value, { type: "language" }).of(props.contentLanguage),
);
const lessonCount = computed(() =>
  props.topics.reduce((sum, topic) => sum + topic.lessons.length, 0),
);
const selected = ref<string>();
const preview = computed(() => props.topics.find((topic) => topic.id === selected.value));
const { state: copyState, copy } = useCopy();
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
  <article class="s-page public">
    <header class="public__head">
      <p class="public__owner">
        <UiAvatar :name="author.name || author.login" :src="author.avatarUrl" :size="24" />
        <NuxtLinkLocale v-if="profileTo" class="public__login" :to="profileTo"
          >@{{ author.login }}</NuxtLinkLocale
        >
        <span v-else>@{{ author.login }}</span>
        <span>/ {{ slug }}</span>
      </p>
      <h1 class="s-title">{{ title }}</h1>
      <p v-if="description.lead" class="public__lead">{{ description.lead }}</p>
      <p class="public__stats">
        <span>{{ languageName }}</span><span aria-hidden="true">·</span>
        <span>{{ $t("count.topics", countArgs(topics.length)) }}</span
        ><span aria-hidden="true">·</span>
        <span>{{ $t("count.lessons", countArgs(lessonCount)) }}</span>
      </p>
      <div class="s-cluster public__actions">
        <UiButton
          v-if="viewer === 'owner'"
          variant="primary"
          icon-right="arrow-right"
          :to="workspaceTo"
          >{{ $t("public.workspace") }}</UiButton
        >
        <UiForkButton
          v-else
          :busy="forking"
          :forked="forked"
          :sign-in-to="viewer === 'guest' ? signInTo : undefined"
          @fork="$emit('fork')"
        />
        <UiTooltip :text="$t('visibility.copy')">
          <UiButton
            variant="ghost"
            :icon="copyState === 'copied' ? 'check' : 'link'"
            :label="$t('visibility.copy')"
            @click="copy(publicUrl)"
          />
        </UiTooltip>
        <span class="public__copy-status" role="status">{{
          copyState === "copied" ? $t("common.copied") : copyState === "failed" ? publicUrl : ""
        }}</span>
      </div>
      <UiTranslationBanner v-if="translation" v-bind="translation" />
      <UiNotice v-if="forkFailed" tone="danger" :title="$t('public.forkError')" />
    </header>

    <figure v-if="topics.length" class="public__board">
      <UiTrackMap
        v-model:selected="selected"
        class="s-grid"
        :topics="topics"
        :edges="edges"
        :label="$t('track.graph')"
        :flow="false"
        outline
        interactive
      />
      <figcaption class="public__caption">
        <span class="s-label">{{ $t("track.graph") }} · {{ $t("public.inspect") }}</span>
        <div v-if="preview" class="public__preview" aria-live="polite">
          <a :href="'#topic-' + preview.id" class="s-link"
            >{{ preview.tag }} · {{ preview.title }}</a
          >
          <span v-if="preview.summary">{{ preview.summary }}</span>
        </div>
      </figcaption>
    </figure>

    <section v-if="description.overview" class="public__section">
      <UiSectionHeading :title="$t('public.about')" />
      <UiProse :markdown="description.overview" />
    </section>
    <section class="public__section" :aria-label="$t('public.syllabus')">
      <UiSectionHeading :title="$t('public.syllabus')" :count="$n(topics.length)" />
      <ol v-if="topics.length" class="public__syllabus">
        <li
          v-for="topic in topics"
          :id="'topic-' + topic.id"
          :key="topic.id"
          class="public__topic"
          :class="{ 'is-selected': selected === topic.id }"
        >
          <h3 class="public__title">
            <span class="s-label">{{ topic.tag }}</span> {{ topic.title }}
          </h3>
          <p v-if="topic.summary" class="public__summary">{{ topic.summary }}</p>
          <div v-if="topic.prerequisites.length" class="s-cluster public__requires">
            <span class="s-label">{{ $t("topic.prerequisites") }}</span>
            <a
              v-for="prerequisite in topic.prerequisites"
              :key="prerequisite.id"
              class="s-link"
              :href="'#topic-' + prerequisite.id"
              >{{ prerequisite.tag }} · {{ prerequisite.title }}</a
            >
          </div>
          <UiLessonList v-if="topic.lessons.length" :lessons="topic.lessons" />
          <p v-else class="s-muted">{{ $t("topic.empty") }}</p>
        </li>
      </ol>
      <UiEmptyState v-else :title="$t('track.empty')" icon="track" compact />
    </section>

    <UiTrackSources :sources="sources" />
    <footer class="s-columns public__footer">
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
        <div v-if="viewer === 'owner'">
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
        <UiAuthorNotice :login="author.login" :public-url="publicUrl" />
      </section>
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
    </footer>
  </article>
</template>
<style scoped>
.public {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-8);
  padding-block: var(--s-8) var(--s-16);
  overflow-wrap: anywhere;
}
.public__head,
.public__preview {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
}
.public__owner,
.public__author,
.public__title {
  display: flex;
  align-items: center;
  gap: var(--s-3);
}
.public__owner {
  min-width: 0;
  gap: var(--s-2);
  color: var(--s-ink-3);
  font: 500 var(--s-text-sm) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
}
.public__owner > :last-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.public__login,
.public__author {
  color: var(--s-ink);
  text-decoration: none;
}
.public__login:hover,
a.public__author:hover strong {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.public__lead {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--s-text-lg);
  color: var(--s-ink-2);
}
.public__stats,
.public__copy-status {
  color: var(--s-ink-3);
  font-size: var(--s-text-sm);
}
.public__stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-1) var(--s-2);
}
.public__actions {
  padding-top: var(--s-1);
  gap: var(--s-2);
}
.public__footer :deep(.s-lang) {
  justify-self: start;
}
.public__board {
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  background: var(--s-sunken);
  overflow: hidden;
}
.public__caption {
  padding: var(--s-3) var(--s-4);
  border-top: 1px solid var(--s-line);
  background: var(--s-surface);
}
.public__preview {
  gap: var(--s-1);
  margin-top: var(--s-2);
  font-size: var(--s-text-sm);
}
.public__section,
.public__topic {
  display: grid;
  gap: var(--s-4);
  align-content: start;
}
@container s-main (min-width: 52rem) {
  .public__section {
    grid-template-columns: minmax(10rem, 1fr) minmax(0, 3fr);
    align-items: start;
    gap: var(--s-8);
  }
}
.public__topic {
  gap: var(--s-3);
  padding: var(--s-5) var(--s-4);
  border-top: 1px solid var(--s-line);
  scroll-margin-block-start: var(--s-6);
}
.public__topic:is(.is-selected, :target) {
  box-shadow: inset 3px 0 var(--s-copper);
}
.public__title {
  align-items: baseline;
  font-size: var(--s-text-xl);
  line-height: 1.25;
}
.public__title .s-label {
  color: var(--s-copper);
}
.public__summary {
  max-width: var(--s-read-measure);
  color: var(--s-ink-2);
}
.public__footer {
  --s-gap: var(--s-8);
  border-top: 1px solid var(--s-line-strong);
  padding-top: var(--s-6);
}
.public__author {
  width: fit-content;
}
.public__identity {
  display: grid;
}
</style>
