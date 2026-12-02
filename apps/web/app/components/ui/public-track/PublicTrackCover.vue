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
  forkFailed?: boolean;
}>();
const { t, locale } = useI18n();
const countArgs = useCountArgs();
const studyTime = useStudyTime();
const actions = useTemplateRef<HTMLElement>("actions");
defineExpose({ actions });
const languageName = computed(() =>
  new Intl.DisplayNames(locale.value, { type: "language" }).of(props.contentLanguage),
);
const time = computed(() => studyTime(props.effort.minutes));
const terms = computed(() => {
  const { role, forked } = props.viewer;
  if (role === "owner") return { facts: [languageName.value], text: t("public.cover.owner") };
  if (forked) return { facts: [languageName.value], text: t("public.cover.forked") };
  return {
    facts: [t("public.cover.free"), languageName.value],
    text: role === "guest" ? t("public.cover.guest") : t("public.cover.learner"),
  };
});
// One line for someone who has not seen the page: it is free, and how much there is to study.
const shareLine = computed(() =>
  props.topics.length
    ? t("public.shareText", {
        facts: [
          t("count.topics", countArgs(props.topics.length)),
          t("count.lessons", countArgs(props.lessonCount)),
          props.effort.minutes ? time.value.text : undefined,
        ]
          .filter(Boolean)
          .join(", "),
      })
    : undefined,
);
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
        live
      />
    </dl>
    <div ref="actions" class="s-cluster s-public-cover__actions">
      <slot />
      <UiShare :url="publicUrl" :title="title" :text="shareLine" size="lg" />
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
      v-if="forkFailed"
      class="s-public-cover__wide"
      tone="danger"
      :title="$t('public.forkError')"
    />
    <template v-if="outcomes.length || destination.length" #aside>
      <UiCard
        variant="live"
        padding="lg"
        as="section"
        :tag="outcomes.length ? $t('public.cover.outcomes') : $t('public.cover.leadsTo')"
      >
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
  text-decoration: none;
}
.s-public-cover__login:hover {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.s-public-cover__readouts {
  display: grid;
  grid-template-columns: repeat(2, max-content);
  gap: var(--s-4) var(--s-8);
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
  color: var(--s-ink-3);
  font-size: var(--s-text-sm);
}
.s-public-cover__terms {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-1) var(--s-4);
}
.s-public-cover__facts {
  display: flex;
  gap: var(--s-2);
  color: var(--s-ink-2);
  font-weight: 600;
  white-space: nowrap;
}
.s-cover .s-public-cover__wide {
  justify-self: stretch;
}
</style>
