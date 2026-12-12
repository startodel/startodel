<script setup lang="ts">
import type { LessonEffort, PublicAuthor } from "@startodel/core";
import type { BoardEdge } from "../../../ui-types/board";
import type { TranslationNotice } from "../../../ui-types/reading";
import type { PublicTrackTopic, PublicTrackViewer } from "../../../ui-types/track";
import { finalTopics } from "../../../utils/public-track";

/**
 * The first screen of a Public Track: whose it is, what it teaches, how much there is to study,
 * the action in the default slot with the share control beside it, and a plate with what the
 * learner can do at the end. The plate lists the outcomes the author wrote. Without them it
 * shows where the Track Graph ends.
 */
const props = defineProps<{
  title: string;
  slug: string;
  lead?: string;
  audience?: string | null;
  outcomes: string[];
  author: PublicAuthor;
  profileTo?: string;
  publicUrl: string;
  topics: PublicTrackTopic[];
  edges: BoardEdge[];
  lessonCount: number;
  effort: LessonEffort;
  viewer: PublicTrackViewer;
  contentLanguage: string;
  translation?: TranslationNotice;
  startFailed?: boolean;
  shareText?: string;
}>();
const { t, locale } = useI18n();
const studyTime = useStudyTime();
const actions = useTemplateRef<HTMLElement>("actions");
defineExpose({ actions });
const languageName = computed(() =>
  new Intl.DisplayNames(locale.value, { type: "language" }).of(props.contentLanguage),
);
const time = computed(() => studyTime(props.effort.minutes));
const terms = computed(() => {
  const { role, started } = props.viewer;
  if (role === "owner") return { facts: [languageName.value], text: t("public.cover.owner") };
  if (started) return { facts: [languageName.value], text: t("public.cover.started") };
  return {
    facts: [t("public.cover.free"), languageName.value],
    text:
      props.viewer.signInTo && role === "guest"
        ? t("public.cover.guest")
        : t("public.cover.learner"),
  };
});
const finish = computed(() => finalTopics(props.topics, props.edges).slice(0, 3));
const destination = computed(() =>
  finish.value.map((topic) => ({
    title: topic.title,
    text: finish.value.length === 1 ? topic.summary : undefined,
  })),
);
</script>
<template>
  <UiCover :title="title" :lead="lead" :lang="contentLanguage">
    <template #kicker>
      <p class="s-public-cover__owner">
        <UiAvatar :name="author.name || author.login" :src="author.avatarUrl" :size="24" />
        <NuxtLinkLocale v-if="profileTo" class="s-public-cover__login" :to="profileTo"
          >@{{ author.login }}</NuxtLinkLocale
        >
        <span v-else>@{{ author.login }}</span>
        <span :title="slug">/ {{ slug }}</span>
      </p>
    </template>
    <div v-if="audience" class="s-stack s-public-cover__audience" style="--s-gap: var(--s-1)">
      <span class="s-eyebrow">{{ $t("public.cover.audience") }}</span>
      <p :lang="contentLanguage">{{ audience }}</p>
    </div>
    <dl v-if="topics.length" class="s-public-cover__readouts">
      <UiStat :label="$t('track.topics')" :value="$n(topics.length)" />
      <UiStat :label="$t('public.cover.lessons')" :value="$n(lessonCount)" />
      <UiStat
        v-if="effort.questions"
        :label="$t('public.cover.questions')"
        :value="$n(effort.questions)"
      />
      <UiStat
        v-if="effort.minutes"
        :label="$t('public.cover.time')"
        :value="time.value"
        :unit="time.unit"
      />
    </dl>
    <div ref="actions" class="s-cluster s-public-cover__actions">
      <slot />
      <UiShare :url="publicUrl" :title="title" :text="shareText" size="lg" />
    </div>
    <p class="s-public-cover__terms">
      <span class="s-public-cover__facts">
        <template v-for="(fact, i) in terms.facts" :key="i">
          <span v-if="i" aria-hidden="true">·</span><span>{{ fact }}</span>
        </template>
      </span>
      <span>{{ terms.text }}</span>
    </p>
    <UiTranslationBanner v-if="translation" class="s-public-cover__wide" v-bind="translation" />
    <UiNotice
      v-if="startFailed"
      class="s-public-cover__wide"
      tone="danger"
      :title="$t('public.startError')"
    />
    <template v-if="outcomes.length || destination.length" #aside>
      <UiCard variant="raised" padding="md" as="section">
        <h2 class="s-eyebrow s-public-cover__outcomes">
          {{ outcomes.length ? $t("public.cover.outcomes") : $t("public.cover.leadsTo") }}
        </h2>
        <UiChecklist
          :items="outcomes.length ? outcomes.map((title) => ({ title })) : destination"
          :label="outcomes.length ? $t('public.cover.outcomes') : $t('public.cover.leadsTo')"
          :lang="contentLanguage"
        />
      </UiCard>
    </template>
  </UiCover>
</template>
<style scoped>
.s-public-cover__owner {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  min-width: 0;
}
.s-public-cover__owner > :nth-child(2) {
  flex: none;
  max-width: 55%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.s-public-cover__owner > :last-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.s-public-cover__login {
  color: var(--s-ink);
  line-height: var(--s-control-sm);
  text-decoration: none;
}
.s-public-cover__login:hover {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.s-public-cover__audience {
  max-width: 54ch;
  overflow-wrap: anywhere;
}
.s-public-cover__outcomes {
  padding-bottom: var(--s-4);
  margin-bottom: var(--s-4);
  border-bottom: 1px solid var(--s-line);
}
.s-public-cover__readouts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-4) var(--s-6);
  width: 100%;
  margin: 0;
}
@container s-main (min-width: 34rem) {
  .s-public-cover__readouts {
    display: flex;
    flex-wrap: wrap;
  }
}
.s-public-cover__actions {
  gap: var(--s-2);
}
.s-public-cover__terms {
  color: var(--s-muted);
  font-size: var(--s-text-sm);
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-1) var(--s-4);
}
.s-public-cover__facts {
  display: flex;
  gap: var(--s-2);
  color: var(--s-muted);
  font-weight: 600;
  white-space: nowrap;
}
.s-cover .s-public-cover__wide {
  justify-self: stretch;
}
@container s-main (max-width: 34rem) {
  .s-public-cover__actions {
    display: grid;
    width: 100%;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10.25rem), 1fr));
  }
}
</style>
