<script setup lang="ts">
import type { PublicAuthor, TrackSources } from "@startodel/core";
import type { BoardEdge } from "../../ui-types/board";
import type { LinkTarget } from "../../ui-types/nav";
import type {
  LessonPeek,
  PublicFork,
  PublicTrackTopic,
  PublicTrackViewer,
  TopicProgress,
} from "../../ui-types/track";
import type { TranslationNotice } from "../../ui-types/reading";
import type { PublicLanguageLink } from "../../../shared/public-language";
import { totalEffort } from "../../utils/public-track";

/**
 * A Public Track as anyone reads it. It is a story page: a cover that says what the Track
 * teaches and what it takes, then numbered chapters for the route, a Lesson, the programme and
 * the start, and a colophon with the author, the Track Sources and the Public Forks. One action
 * runs through it, in the cover, at the bottom edge and in the last chapter.
 * The cover and the last chapter also share the page, beside that action. The chapter about a
 * Lesson drops out when the Track has no Lesson to show.
 */
const props = withDefaults(
  defineProps<{
    title: string;
    slug: string;
    description: ReturnType<typeof splitTrackDescription>;
    author: PublicAuthor;
    profileTo?: string;
    publicUrl: string;
    topics: PublicTrackTopic[];
    edges: BoardEdge[];
    progress?: TopicProgress[];
    sources: TrackSources;
    /** The opening of the first Lesson, as a sample of how Lessons work. */
    peek?: LessonPeek | null;
    /** The Track this one was forked from. It links to the source while the source is public. */
    forkedFrom?: { login: string; slug: string; to?: LinkTarget } | null;
    /** Who reads the page: the Owner, a signed-in learner or a guest. */
    viewer: "owner" | "learner" | "guest";
    forking?: boolean;
    forkFailed?: boolean;
    isFork?: boolean;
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
const { t } = useI18n();
const countArgs = useCountArgs();
const studyTime = useStudyTime();
const reader = computed<PublicTrackViewer>(() => ({
  role: props.viewer,
  isFork: props.isFork || !!props.forkedFrom,
  workspaceTo: props.workspaceTo,
  signInTo: props.signInTo,
  forked: props.forked,
  forking: props.forking,
}));
const lessonCount = computed(() =>
  props.topics.reduce((sum, topic) => sum + topic.lessons.length, 0),
);
const effort = computed(() => totalEffort(props.topics.map((topic) => topic.effort)));
const chapters = computed(() =>
  (["route", "lesson", "programme", "start"] as const).filter(
    (id) =>
      (id !== "route" || props.topics.length) && (id !== "lesson" || props.peek?.blocks.length),
  ),
);
const at = (id: (typeof chapters.value)[number]) => chapters.value.indexOf(id) + 1;
const selected = ref<string>();
const cover = useTemplateRef("cover");
const start = useTemplateRef("start");
const between = useScrolledBetween(
  () => cover.value?.actions,
  () => start.value?.actions,
);
const reach = computed(() =>
  [
    props.viewer === "owner" || props.forked ? undefined : t("public.cover.free"),
    t("count.topics", countArgs(props.topics.length)),
    effort.value.minutes ? studyTime(effort.value.minutes).text : undefined,
  ]
    .filter(Boolean)
    .join(" · "),
);
// One line for someone who has not seen the page: it is free, and how much there is to study.
const shareLine = computed(() =>
  props.topics.length
    ? t("public.shareText", {
        facts: [
          t("count.topics", countArgs(props.topics.length)),
          t("count.lessons", countArgs(lessonCount.value)),
          effort.value.minutes ? studyTime(effort.value.minutes).text : undefined,
        ]
          .filter(Boolean)
          .join(", "),
      })
    : undefined,
);
</script>
<template>
  <article>
    <UiPublicTrackCover
      ref="cover"
      :title="title"
      :slug="slug"
      :lead="description.lead"
      :outcomes="description.outcomes"
      :author="author"
      :profile-to="profileTo"
      :public-url="publicUrl"
      :topics="topics"
      :edges="edges"
      :lesson-count="lessonCount"
      :effort="effort"
      :viewer="reader"
      :content-language="contentLanguage"
      :translation="translation"
      :fork-failed="forkFailed"
      :share-text="shareLine"
    >
      <UiPublicTrackAction :viewer="reader" size="lg" @fork="$emit('fork')" />
    </UiPublicTrackCover>
    <UiPublicTrackRoute
      v-if="topics.length"
      v-model:selected="selected"
      :index="at('route')"
      :topics="topics"
      :edges="edges"
    />
    <UiPublicTrackLesson
      v-if="peek?.blocks.length"
      :index="at('lesson')"
      :peek="peek"
      :lesson-count="lessonCount"
      :effort="effort"
    />
    <UiPublicTrackProgramme
      :index="at('programme')"
      :topics="topics"
      :progress="progress"
      :selected="selected"
    />
    <UiPublicTrackStart
      ref="start"
      :index="at('start')"
      :title="title"
      :viewer="reader"
      :topics="topics"
      :lesson-count="lessonCount"
      :progress="progress"
    >
      <UiPublicTrackAction :viewer="reader" size="lg" @fork="$emit('fork')" />
      <UiShare :url="publicUrl" :title="title" :text="shareLine" size="lg" />
    </UiPublicTrackStart>
    <UiPublicTrackColophon
      :overview="description.overview"
      :author="author"
      :profile-to="profileTo"
      :public-url="publicUrl"
      :sources="sources"
      :forked-from="forkedFrom"
      :forks="forks"
      :visibility-to="viewer === 'owner' ? visibilityTo : undefined"
      :languages="languages"
      :reading-language="readingLanguage"
      :content-language="contentLanguage"
    />
    <UiStickyAction
      v-if="viewer !== 'owner'"
      :open="between"
      :label="title"
      :title="title"
      :text="reach"
    >
      <UiPublicTrackAction :viewer="reader" @fork="$emit('fork')" />
    </UiStickyAction>
  </article>
</template>
