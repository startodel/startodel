<script setup lang="ts">
import type { TrackExerciseSummary } from "../../ui-types/exercise";
import { studyOrder, type TrackLanguage, type TrackNextAction } from "@startodel/core";
import { topicStates, type BoardEdge, type BoardTopic } from "../../ui-types/board";
import type { MenuItem } from "./Menu.vue";
import type { ProgrammeLesson, LinkTarget } from "../../ui-types/nav";
import type { ReadingChoice, TranslationNotice } from "../../ui-types/reading";
import type { TopicDetails } from "../../ui-types/topic";
import type { TrackSummary, TrackPageLinks } from "../../ui-types/track";
/** The Owner and enrolled learner share the same programme and Lesson destination. */
const props = defineProps<{
  /** The Track. Absent while it loads. */
  track?: TrackSummary;
  links?: TrackPageLinks;
  loadFailed?: boolean;
  topics: BoardTopic[];
  programme?: ProgrammeLesson[];
  exercises?: TrackExerciseSummary[];
  exerciseTo?: (id: string) => LinkTarget;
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
const { t, n } = useI18n();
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
const ordered = computed(() => studyOrder(props.topics, props.edges));
// Browsing another Topic must never retarget the server's next action.
const next = computed(() => {
  const action = props.nextAction;
  if (action?.kind !== "lesson") return;
  const programme = props.programme ?? [];
  const lesson = programme.find((item) => item.id === action.lessonId);
  if (!lesson) return;
  const topic = props.topics.find((item) => item.id === lesson.topicId);
  const siblings = programme.filter((item) => item.topicId === lesson.topicId);
  return { lesson, topic, position: siblings.indexOf(lesson) + 1, total: siblings.length };
});
const progress = computed(() =>
  t("track.readOf", { ...countArgs(completed.value), total: n(props.topics.length) }),
);
const graph = ref(false);
const about = ref(false);
const aboutId = useId();
const { copy } = useCopy();
const { push: notify } = useToast();
const actionsButton = useTemplateRef("actionsButton");
const menuOpen = ref(false);
const languageOpen = ref(false);
const actions = computed(() => {
  if (props.track?.enrolled)
    return [{ id: "leave", label: t("track.leave"), icon: "arrow-left" as const }];
  const language = props.track?.language;
  const items: MenuItem[] = [
    {
      id: "visibility",
      label: t("visibility.title"),
      icon: "globe",
    },
    {
      id: "language",
      label: t("trackLanguage.source"),
      icon: "lesson",
      hint:
        language === "ru"
          ? t("trackLanguage.russian")
          : language === "en"
            ? t("trackLanguage.english")
            : language,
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
  else if (id === "language") languageOpen.value = true;
  else if (id === "visibility") emit("visibility");
  else if (id === "copy" && props.publicLink) {
    const url = props.publicLink.url;
    if (await copy(url)) notify({ tone: "success", title: t("share.linkCopied"), timeout: 3000 });
    else notify({ tone: "danger", title: t("share.copyFailed"), text: url, timeout: 0 });
  }
}
</script>
<template>
  <div class="s-stack s-track-workspace">
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('common.error')">
      <template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiSkeletonList v-else-if="!track" />
    <template v-else>
      <div>
        <UiTrackNavigation :links="links" page="track" :track-title="track.title" :lang="lang">
          <template #tools>
            <div class="s-track-tools">
              <UiButton
                variant="ghost"
                size="sm"
                icon="info"
                :icon-right="about ? 'chevron-up' : 'chevron-down'"
                :aria-controls="aboutId"
                :aria-expanded="about"
                @click="about = !about"
                >{{ $t("track.about") }}</UiButton
              >
              <div class="s-track-tools__actions">
                <UiShare
                  v-if="publicLink"
                  size="sm"
                  align="end"
                  :url="publicLink.url"
                  :title="publicLink.title ?? track.title"
                />
                <UiMenu
                  v-model:open="menuOpen"
                  :items="actions"
                  @select="selectAction"
                  @close-auto-focus="languageOpen && $event.preventDefault()"
                >
                  <UiButton
                    ref="actionsButton"
                    size="sm"
                    icon="more"
                    :label="$t('track.actions')"
                  />
                </UiMenu>
                <UiTrackLanguageEditor
                  v-if="!track.enrolled && actionsButton"
                  v-model:open="languageOpen"
                  :reference="actionsButton.$el"
                  :language="track.language"
                  :save="saveLanguage"
                  @back="menuOpen = true"
                />
              </div>
            </div>
          </template>
        </UiTrackNavigation>
        <div v-show="about" :id="aboutId" class="s-track-about">
          <UiTrackAccess :access="track.visibility" />
          <p v-if="track.description" :lang="lang">
            {{ splitTrackDescription(track.description).lead }}
          </p>
        </div>
      </div>
      <div v-if="reading && reading.languages.length > 1" class="s-track-reading">
        <span class="s-label">{{ $t("reading.label") }}</span>
        <UiReadingLanguage v-bind="reading" />
      </div>
      <UiTranslationBanner v-if="translation" v-bind="translation" />
      <slot />
      <section v-if="topics.length" class="s-next-lesson">
        <div v-if="nextAction?.kind === 'lesson'" class="s-next-lesson__action">
          <div class="s-next-lesson__location">
            <span class="s-eyebrow">{{
              nextAction.started ? $t("track.nextLesson") : $t("track.firstLesson")
            }}</span>
            <span v-if="next" class="s-label">{{
              $t("track.position", { index: $n(next.position), total: $n(next.total) })
            }}</span>
          </div>
          <h2 v-if="next" class="s-subtitle" :lang="next.lesson.lang">{{ next.lesson.title }}</h2>
          <p v-if="next?.topic" class="s-next-lesson__context">
            <span class="s-label">{{ next.topic.tag }}</span> {{ next.topic.title }}
          </p>
          <UiButton
            variant="primary"
            size="lg"
            icon="lesson"
            icon-right="arrow-right"
            :to="
              lessonTo?.(nextAction.lessonId) ?? {
                path: '/lessons/' + nextAction.lessonId,
                query: { track: track.slug },
              }
            "
          >
            {{ nextAction.started ? $t("track.continue") : $t("track.startLearning") }}
          </UiButton>
        </div>
        <UiNotice
          v-else-if="nextAction?.kind === 'awaiting_author'"
          :title="$t('track.awaitingAuthor')"
          tone="info"
        >
          {{ $t("track.awaitingExplanation") }}
        </UiNotice>
        <h2 v-else-if="nextAction?.kind === 'finished'" class="s-subtitle s-cluster">
          <UiIcon name="check" />{{ $t("dashboard.completed") }}
        </h2>
        <div class="s-next-lesson__progress">
          <div class="s-next-lesson__reading">
            <span>{{ progress }}</span>
            <strong class="s-label">{{
              $n(completed / topics.length, { style: "percent" })
            }}</strong>
          </div>
          <UiProgress :value="completed" :max="topics.length" :label="progress" />
          <div class="s-next-lesson__levels">
            <span class="s-label">{{ $t("track.levels") }}</span>
            <UiPopover align="end" :title="$t('track.levels')">
              <template #trigger>
                <UiButton variant="ghost" size="sm" icon="help" :label="$t('track.levels')" />
              </template>
              <div class="s-stack" style="--s-gap: var(--s-2)">
                <p>{{ $t("track.levelsHint") }}</p>
                <UiMasteryRing
                  v-for="level in [0, 1, 2, 3, 4]"
                  :key="level"
                  :level="level"
                  named
                  size="sm"
                />
              </div>
            </UiPopover>
          </div>
          <UiTrackStrip
            cells-only
            :title="track.title"
            :levels="ordered.map((topic) => topic.level)"
            :completed="completed"
          />
        </div>
      </section>
      <slot name="progress" />
      <UiTrackProgramme
        v-if="topics.length"
        v-model:selected="selected"
        v-model:graph="graph"
        :topics="ordered"
        :states="states"
        :current="next?.lesson.topicId"
      >
        <template #graph>
          <UiTrackBoard
            v-model:selected="selected"
            :topics="topics"
            :edges="edges"
            :flow="animate"
            :label="$t('track.graph')"
            graph-only
          />
        </template>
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
          :inline="!graph"
          :next-lesson="next?.lesson.id"
          :track="track.slug"
          :board="topics"
          :selected="topics.find((topic) => topic.id === selected)"
          :state="states.get(selected)"
          :lesson-to="lessonTo"
          :topic-to="topicTo"
          :translation="topicTranslation"
        />
        <UiSkeletonList v-else />
      </UiTrackProgramme>
      <UiEmptyState v-else :title="$t('track.empty')" icon="track" />
      <section v-if="exercises?.length" id="exercises" class="s-track-exercises s-stack">
        <h2 class="s-subtitle">{{ $t("trackProgress.exercises") }}</h2>
        <ol>
          <li v-for="(exercise, index) in exercises" :key="exercise.id">
            <span class="s-label">{{ $n(index + 1, { minimumIntegerDigits: 2 }) }}</span>
            <div class="s-stack">
              <h3 class="s-card-title">
                <template v-if="exercise.locked">{{ exercise.title }}</template>
                <NuxtLinkLocale
                  v-else
                  class="s-link"
                  :to="exerciseTo?.(exercise.id) ?? '/exercises/' + exercise.id"
                  >{{ exercise.title }}</NuxtLinkLocale
                >
              </h3>
              <div v-if="exercise.locked" class="s-cluster">
                <span class="s-label">{{ $t("trackExercise.remaining") }}</span>
                <NuxtLinkLocale
                  v-for="lesson in exercise.remaining"
                  :key="lesson.id"
                  class="s-link"
                  :to="
                    lessonTo?.(lesson.id) ?? {
                      path: '/lessons/' + lesson.id,
                      query: { track: track.slug },
                    }
                  "
                  >{{ lesson.title }}</NuxtLinkLocale
                >
              </div>
            </div>
            <div class="s-cluster">
              <UiBadge v-if="exercise.locked" icon="lock">{{ $t("board.locked") }}</UiBadge>
              <UiBadge v-if="exercise.outcome === 'solved'" icon="check" tone="sage">{{
                $t("exercisePractice.solved")
              }}</UiBadge>
              <UiBadge
                v-else-if="exercise.outcome === 'solved-with-help'"
                icon="eye"
                tone="ochre"
                >{{ $t("trackExercise.helped") }}</UiBadge
              >
              <UiBadge v-else-if="!exercise.locked" icon="exercise" tone="stone">{{
                $t("trackExercise.available")
              }}</UiBadge>
            </div>
          </li>
        </ol>
      </section>
      <UiTrackSources :sources="track.sources" />
      <slot name="summary" />
    </template>
  </div>
</template>
<style scoped>
.s-track-workspace {
  --s-gap: var(--s-6);
  --track-inset: var(--s-8);
  --track-column: clamp(15rem, 32cqi, 20rem);
}
.s-track-reading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2) var(--s-4);
}
.s-track-reading > .s-cluster {
  --s-gap: var(--s-2);
  min-width: 0;
}
.s-track-reading :deep(.s-segmented) {
  max-width: 100%;
  flex-wrap: wrap;
}

.s-track-tools,
.s-track-tools__actions,
.s-track-about {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
}
.s-track-tools__actions {
  margin-inline-start: auto;
}
.s-track-about {
  gap: var(--s-3);
  padding-top: var(--s-4);
  color: var(--s-muted);
  overflow-wrap: anywhere;
}
.s-track-about p {
  max-width: var(--s-read-measure);
}
@container s-main (width > 45rem) {
  .s-track-tools:only-child {
    flex: 1;
    padding-bottom: var(--s-3);
  }
}
@container s-main (max-width:45rem) {
  .s-track-tools {
    width: 100%;
    gap: var(--s-1);
  }
  .s-track-tools > .s-button {
    padding-inline: 0 var(--s-2);
  }
}
.s-next-lesson {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--track-column);
  align-items: center;
  gap: calc(2 * var(--track-inset));
  padding: var(--s-6) var(--track-inset);
  border-radius: var(--s-radius-md);
  background: var(--s-surface);
}
.s-next-lesson__action {
  display: grid;
  justify-items: start;
  gap: var(--s-2);
  overflow-wrap: anywhere;
}
.s-next-lesson__location,
.s-next-lesson__reading,
.s-next-lesson__levels {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--s-2) var(--s-4);
}
.s-next-lesson__location .s-eyebrow {
  color: var(--s-copper);
}
.s-next-lesson__action .s-subtitle {
  font-size: clamp(var(--s-text-xl), 2.6cqi, 1.75rem);
  line-height: 1.25;
}
.s-next-lesson__context {
  color: var(--s-muted);
}
.s-next-lesson__context .s-label {
  margin-right: var(--s-1);
}
.s-next-lesson__action .s-button {
  margin-top: var(--s-3);
}
.s-next-lesson__progress {
  min-width: 0;
  position: relative;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.s-next-lesson__progress::before {
  content: "";
  position: absolute;
  inset-block: 0;
  inset-inline-start: calc(-1 * var(--track-inset));
  border-inline-start: 1px solid var(--s-line);
}
.s-next-lesson__reading {
  justify-content: space-between;
  font-weight: 600;
  margin-bottom: var(--s-3);
}
.s-next-lesson__levels {
  margin-top: var(--s-3);
  justify-content: space-between;
  margin-inline-end: calc((1rem - var(--s-control-sm)) / 2);
}
.s-next-lesson__progress .s-trackstrip {
  padding: 0;
}
.s-next-lesson__progress :deep(.s-trackstrip__cells i) {
  max-width: var(--s-12);
}
@container s-main (max-width: 60rem) {
  .s-track-workspace {
    --track-inset: var(--s-6);
  }
}
@container s-main (max-width: 44rem) {
  .s-track-workspace {
    --track-inset: var(--s-5);
  }
  .s-track-reading {
    justify-content: space-between;
  }
  .s-next-lesson {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-4);
    padding: var(--track-inset);
  }
  .s-next-lesson__progress {
    padding-top: var(--s-4);
    border-top: 1px solid var(--s-line);
  }
  .s-next-lesson__progress::before {
    display: none;
  }
  .s-next-lesson__levels {
    margin-top: var(--s-1);
  }
  .s-next-lesson__action .s-button {
    width: 100%;
    margin-top: var(--s-2);
  }
}
.s-track-exercises {
  --s-gap: var(--s-3);
  container: exercises / inline-size;
}
.s-track-exercises ol {
  list-style: none;
  background: var(--s-raised);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
}
.s-track-exercises li {
  --s-gap: var(--s-2);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: baseline;
  gap: var(--s-3);
  padding: var(--s-4);
  overflow-wrap: anywhere;
}
.s-track-exercises li + li {
  border-top: 1px solid var(--s-line);
}
@container exercises (max-width:36rem) {
  .s-track-exercises li {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .s-track-exercises li > .s-cluster {
    grid-column: 2;
  }
}
</style>
