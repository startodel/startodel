<script setup lang="ts">
import type { TrackLanguage, TrackNextAction, VerifiedPracticeProgress } from "@startodel/core";
import { topicStates, type BoardEdge, type BoardTopic } from "../../ui-types/board";
import type { MenuItem } from "./Menu.vue";
import type { ProgrammeLesson, LinkTarget } from "../../ui-types/nav";
import type { ReadingChoice, TranslationNotice } from "../../ui-types/reading";
import type { TopicDetails } from "../../ui-types/topic";
import type { TrackSummary, TrackPageLinks } from "../../ui-types/track";
/** The Track screen of its Owner: the heading with the Track's facts and actions, the Track
 * board, the selected Topic and the Track Sources. Dialogs go in the default slot.
 */
const props = defineProps<{
  /** The Track. Absent while it loads. */
  track?: TrackSummary;
  practice?: VerifiedPracticeProgress;
  links?: TrackPageLinks;
  loadFailed?: boolean;
  topics: BoardTopic[];
  programme?: ProgrammeLesson[];
  edges: BoardEdge[];
  /** The selected Topic, once it has loaded. */
  details?: TopicDetails | null;
  topicFailed?: boolean;
  nextAction?: TrackNextAction;
  publicLink?: { to: LinkTarget; url: string; title?: string; locale?: "en" | "ru" };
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
const emit = defineEmits<{ retry: []; retryTopic: []; visibility: []; leave: [] }>();
const selected = defineModel<string>("selected");
const { t } = useI18n();
const countArgs = useCountArgs();
const animate = useBoardMotion();
useStudyOutline(
  () =>
    props.track &&
    props.programme && {
      slug: props.track.slug,
      title: props.track.title,
      current: selected.value,
      topics: props.topics,
      edges: props.edges,
      programme: props.programme,
      lessonTo: props.lessonTo,
      topicTo: props.topicTo,
    },
);
const states = computed(() => topicStates(props.topics, props.edges));
const completed = computed(
  () => [...states.value.values()].filter((state) => state === "complete").length,
);
const { copy } = useCopy();
const { push: notify } = useToast();
const actions = computed(() => {
  if (props.track?.enrolled)
    return [{ id: "leave", label: t("track.leave"), icon: "arrow-left" as const }];
  const items: MenuItem[] = [
    {
      id: "visibility",
      label: t("visibility.title"),
      icon: "globe",
    },
  ];
  if (props.publicLink) {
    items.push({
      id: "open",
      label: t("visibility.open"),
      icon: "link",
      to: props.publicLink.to,
      locale: props.publicLink.locale,
    });
    items.push({ id: "copy", label: t("visibility.copy"), icon: "copy" });
  }
  return items;
});
async function selectAction(id: string) {
  if (id === "leave") emit("leave");
  else if (id === "visibility") emit("visibility");
  else if (id === "copy" && props.publicLink) {
    const url = props.publicLink.url;
    if (await copy(url)) notify({ tone: "success", title: t("share.linkCopied"), timeout: 3000 });
    else notify({ tone: "danger", title: t("share.copyFailed"), text: url, timeout: 0 });
  }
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
      <div>
        <UiPageHeader
          :title="track.title"
          :description="splitTrackDescription(track.description).lead || undefined"
          :lang="lang"
        >
          <template #meta>
            <UiReadingLanguage v-if="reading" v-bind="reading" />
            <UiTrackLanguageEditor
              v-if="!track.enrolled"
              :language="track.language"
              :save="saveLanguage"
            />
            <UiBadge tone="stone" pad>{{
              $t("board.completedOf", { ...countArgs(completed), total: $n(topics.length) })
            }}</UiBadge>
            <UiBadge
              v-if="practice?.total"
              :icon="practice.status === 'verified' ? 'check' : 'exercise'"
              >{{
                $t("topic.verifiedPractice", {
                  completed: $n(practice.completed),
                  total: $n(practice.total),
                })
              }}</UiBadge
            >
            <UiTrackAccess :access="track.visibility" />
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
            <UiBadge v-else-if="nextAction?.kind === 'finished'" icon="check" tone="sage">{{
              $t("dashboard.completed")
            }}</UiBadge>
            <UiShare
              v-if="publicLink"
              :url="publicLink.url"
              :title="publicLink.title ?? track.title"
            />
            <UiMenu :items="actions" @select="selectAction">
              <UiButton icon="more" :label="$t('track.actions')" />
            </UiMenu>
          </template>
        </UiPageHeader>
        <UiTrackNavigation v-if="links" :links="links" page="track" />
      </div>
      <UiNotice
        v-if="nextAction?.kind === 'awaiting_author'"
        :title="$t('track.awaitingAuthor')"
        tone="info"
      >
        {{ $t("track.awaitingExplanation") }}
      </UiNotice>
      <UiTranslationBanner v-if="translation" v-bind="translation" />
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
      <slot name="summary" />
    </template>
  </div>
</template>
