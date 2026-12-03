<script setup lang="ts">
import type { TrackLanguage, TrackNextAction } from "@startodel/core";
import { topicStates, type BoardEdge, type BoardTopic } from "../../ui-types/board";
import type { MenuItem } from "./Menu.vue";
import type { LinkTarget } from "../../ui-types/nav";
import type { ReadingChoice, TranslationNotice } from "../../ui-types/reading";
import type { TopicDetails } from "../../ui-types/topic";
import type { TrackSummary } from "../../ui-types/track";
/** The Track screen of its Owner: the heading with the Track's facts and actions, the Track
 * board, the selected Topic and the Track Sources. Dialogs go in the default slot.
 */
const props = defineProps<{
  /** The Track. Absent while it loads. */
  track?: TrackSummary;
  loadFailed?: boolean;
  topics: BoardTopic[];
  edges: BoardEdge[];
  /** The selected Topic, once it has loaded. */
  details?: TopicDetails | null;
  topicFailed?: boolean;
  nextAction?: TrackNextAction;
  /** Where the Public Track is, shown while the Track is public. */
  publicLink?: { to: LinkTarget; url: string; locale?: "en" | "ru" };
  saveLanguage: (language: TrackLanguage) => Promise<void> | void;
  lessonTo?: (lessonId: string) => LinkTarget;
  topicTo?: (topicId: string) => LinkTarget;
  /** Available Languages and the remembered Reading Language. Hidden for one language. */
  reading?: ReadingChoice;
  /** Language of the Track title and description. */
  lang?: string;
  /** The Track text fell back or its Translation is stale. */
  translation?: TranslationNotice;
  /** The selected Topic fell back or its Translation is stale. */
  topicTranslation?: TranslationNotice;
}>();
const emit = defineEmits<{ retry: []; retryTopic: []; visibility: [] }>();
const selected = defineModel<string>("selected");
const { t } = useI18n();
const countArgs = useCountArgs();
const animate = useBoardMotion();
const states = computed(() => topicStates(props.topics, props.edges));
const completed = computed(
  () => [...states.value.values()].filter((state) => state === "complete").length,
);
const mastered = computed(() => props.topics.filter((topic) => topic.level >= 2).length);
const { state: copyState, copy } = useCopy();
const actions = computed(() => {
  const isPublic = props.track?.public;
  const items: MenuItem[] = [
    {
      id: "visibility",
      label: isPublic ? t("visibility.unpublish") : t("visibility.makePublic"),
      icon: isPublic ? "lock" : "globe",
    },
  ];
  if (isPublic && props.publicLink)
    items.push({ id: "copy", label: t("visibility.copy"), icon: "copy" });
  return items;
});
function selectAction(id: string) {
  if (id === "visibility") emit("visibility");
  else if (id === "copy" && props.publicLink) copy(props.publicLink.url);
}
</script>
<template>
  <div class="s-stack" style="--s-gap: var(--s-6)">
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('common.error')">
      <template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiSkeletonList v-else-if="!track" />
    <template v-else>
      <UiPageHeader
        clamp-description
        :title="track.title"
        :description="track.description ?? undefined"
        :lang="lang"
      >
        <template #meta>
          <UiReadingLanguage v-if="reading" v-bind="reading" />
          <UiTrackLanguageEditor :language="track.language" :save="saveLanguage" />
          <UiBadge tone="copper" pad>{{
            $t("track.readTopics", { done: $n(completed), total: $n(topics.length) })
          }}</UiBadge>
          <UiBadge>{{
            $t("track.mastered", { done: $n(mastered), total: $n(topics.length) })
          }}</UiBadge>
          <UiBadge :icon="track.public ? 'globe' : 'lock'">{{
            track.public ? $t("visibility.public") : $t("visibility.private")
          }}</UiBadge>
          <UiBadge icon="fork">{{ $t("count.forks", countArgs(track.forkCount)) }}</UiBadge>
          <UiForkedFrom
            v-if="track.forkedFrom"
            :login="track.forkedFrom.login"
            :slug="track.forkedFrom.slug"
            :to="track.forkedFrom.to"
          />
        </template>
        <template #actions>
          <UiButton
            v-if="nextAction?.kind === 'lesson'"
            variant="primary"
            icon="lesson"
            :to="
              lessonTo?.(nextAction.lessonId) ?? {
                path: '/lessons/' + nextAction.lessonId,
                query: { track: track.slug },
              }
            "
            >{{ nextAction.started ? $t("track.continue") : $t("track.startLearning") }}</UiButton
          >
          <UiBadge v-else-if="nextAction?.kind === 'finished'" icon="check" tone="verdigris">{{
            $t("dashboard.completed")
          }}</UiBadge>
          <UiMenu :items="actions" @select="selectAction">
            <UiButton icon="more" :label="$t('track.actions')" />
          </UiMenu>
        </template>
      </UiPageHeader>
      <UiNotice
        v-if="nextAction?.kind === 'awaiting_author'"
        :title="$t('track.awaitingAuthor')"
        tone="info"
      >
        {{ $t("track.awaitingExplanation") }}
      </UiNotice>
      <UiTranslationBanner v-if="translation" v-bind="translation" />
      <div v-if="track.public && publicLink" class="s-cluster">
        <NuxtLinkLocale :to="publicLink.to" :locale="publicLink.locale" class="s-link">{{
          publicLink.url
        }}</NuxtLinkLocale>
        <span role="status">{{
          copyState === "copied"
            ? $t("common.copied")
            : copyState === "failed"
              ? $t("visibility.manual")
              : ""
        }}</span>
      </div>
      <slot />
      <template v-if="topics.length">
        <UiTrackBoard
          v-model:selected="selected"
          :topics="topics"
          :edges="edges"
          :flow="animate"
          :label="$t('track.graph')"
        />
        <UiEmptyState v-if="!selected" :title="$t('track.details')" icon="track" compact>{{
          $t("track.select")
        }}</UiEmptyState>
        <UiNotice v-else-if="topicFailed" tone="danger" :title="$t('topic.load')"
          ><template #actions
            ><UiButton @click="$emit('retryTopic')">{{ $t("common.retry") }}</UiButton></template
          ></UiNotice
        >
        <UiTopicDetails
          v-else-if="details && details.topic.id === selected"
          :details="details"
          :track="track.slug"
          :board="topics"
          :selected="topics.find((topic) => topic.id === selected)"
          :state="states.get(selected)"
          :lesson-to="lessonTo"
          :topic-to="topicTo"
          :translation="topicTranslation"
          ><template #sources><UiTrackSources :sources="track.sources" /></template
        ></UiTopicDetails>
        <UiSkeletonList v-else />
      </template>
      <UiEmptyState v-else :title="$t('track.empty')" icon="track" />
      <UiTrackSources
        v-if="!details || details.topic.id !== selected || topicFailed"
        :sources="track.sources"
      />
    </template>
  </div>
</template>
