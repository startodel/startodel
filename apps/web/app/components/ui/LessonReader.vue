<script setup lang="ts">
import type { LessonFeedback } from "../../ui-types/comments";
import type { PublicBlock } from "@startodel/core";
import type { PublicLanguageLink } from "../../../shared/public-language";
import type { LinkTarget } from "../../ui-types/nav";
import type { TranslationNotice } from "../../ui-types/reading";
/** A Lesson laid out for reading: the trail, the heading, every Block and the contents list.
 * A Quiz or an Exercise goes through the `quiz` or `exercise` slot, so the caller decides what
 * it may show. Without the slot it is read-only.
 */
const props = defineProps<{
  lessonId: string;
  feedback?: LessonFeedback;
  title: string;
  /** The study time a list already shows for this Lesson. Without it the Blocks are counted. */
  minutes?: number;
  /** The Track and the Topic, as the trail above the heading. */
  crumbs?: { label: string; to?: LinkTarget }[];
  /** The canonical URL included in an abuse report on a Public Track. */
  publicUrl?: string;
  blocks: PublicBlock[];
  /** Reserve the drawing area when a preview knows its diagram height before rendering. */
  diagramStageHeight?: string;
  /** Whether the practice in a Block is done, for the contents list. */
  done?: (blockId: string) => boolean | undefined;
  /** The Lesson is the whole page of the site layout and keeps the page width and padding. */
  page?: boolean;
  /** Visible Languages of the Public Track, each linking to this Lesson. */
  languages?: PublicLanguageLink[];
  /** The Reading Language of this page, marked in the public switcher. */
  readingLanguage?: string;
  /** Prerequisites with unfinished reading. While set, the Blocks stay behind the notice. */
  lock?: {
    topics: { id: string; title: string; to: LinkTarget; lang?: string }[];
    continueTo: LinkTarget;
    continueTitle: string;
    opening?: boolean;
    failed?: boolean;
  };
  /** Language of the Lesson title. */
  lang?: string;
  /** Language of each Block, keyed by Block id. */
  blockLang?: Record<string, string>;
  /** Shown when the Lesson falls back to the original or the Translation is stale. */
  translation?: TranslationNotice;
}>();
defineEmits<{ open: [] }>();
const indexTag = useIndexTag();
const { t } = useI18n();
const anchor = (blockId: string) => "lesson-block-" + blockId;
const outline = computed(() =>
  props.blocks.map((b) => ({
    id: anchor(b.id),
    title: blockOutlineTitle(b, t),
    done: props.done?.(b.id),
  })),
);
</script>
<template>
  <article class="lesson" :class="{ 's-page': page }">
    <slot name="header">
      <div class="lesson__intro">
        <div v-if="crumbs || (languages && languages.length > 1)" class="lesson__trail">
          <UiBreadcrumbs v-if="crumbs" :items="crumbs" />
          <UiLanguageSwitcher
            v-if="languages && languages.length > 1"
            variant="inline"
            :languages="languages"
            :current="readingLanguage"
          />
        </div>
        <UiLessonHeader :title="title" :minutes="minutes ?? lessonMinutes(blocks)" :lang="lang">
          <template v-if="$slots.meta" #default><slot name="meta" /></template>
        </UiLessonHeader>
      </div>
    </slot>
    <UiTranslationBanner v-if="translation" v-bind="translation" />
    <UiNotice v-if="lock" tone="warning" icon="lock" :title="$t('lesson.lockTitle')">
      <div class="s-stack" style="--s-gap: var(--s-3)">
        <p>{{ $t("lesson.lockLead") }}</p>
        <ul class="s-stack" style="--s-gap: var(--s-1)">
          <li v-for="topic in lock.topics" :key="topic.id">
            <NuxtLinkLocale class="s-link" :to="topic.to" :lang="topic.lang">{{
              topic.title
            }}</NuxtLinkLocale>
          </li>
        </ul>
        <p v-if="lock.failed">{{ $t("lesson.lockError") }}</p>
      </div>
      <template #actions>
        <UiButton variant="primary" :to="lock.continueTo">{{
          $t("lesson.lockContinue", { title: lock.continueTitle })
        }}</UiButton>
        <UiButton variant="secondary" :loading="lock.opening" @click="$emit('open')">{{
          $t("lesson.lockOpen")
        }}</UiButton>
      </template>
    </UiNotice>
    <UiLessonLayout v-else-if="blocks.length || $slots.end || publicUrl || feedback">
      <UiEmptyState v-if="!blocks.length" :title="$t('lesson.empty')" icon="lesson" />
      <UiLessonBlock
        v-for="(b, i) in blocks"
        :key="b.id"
        :index="i + 1"
        :block="b"
        :anchor="anchor(b.id)"
        :lang="blockLang?.[b.id]"
      >
        <template v-if="feedback" #feedback>
          <UiBlockComments
            :feedback="feedback"
            :block-id="b.id"
            :block-label="indexTag('block', i + 1)"
          />
        </template>
        <UiProse v-if="b.type === 'theory'" :markdown="b.markdown" />
        <template v-else-if="b.type === 'code'">
          <UiCodeBlock :title="b.title" :code="b.code" :language="b.language" />
          <UiProse v-if="b.explanation" :markdown="b.explanation" size="sm" />
        </template>
        <UiLessonComparison
          v-else-if="b.type === 'comparison'"
          :title="b.title"
          :before="b.before"
          :after="b.after"
          :language="b.language"
          :mode="b.labels"
          :explanation="b.explanation"
        />
        <UiMermaidDiagram
          v-else-if="b.type === 'diagram'"
          :source="b.source"
          :title="b.title"
          :caption="b.caption"
          :stage-height="diagramStageHeight"
        />
        <UiProse v-else-if="b.type === 'callout'" :markdown="b.markdown" size="sm" />
        <template v-else-if="b.type === 'link' || b.type === 'video'">
          <UiResourceLink v-if="b.type === 'link'" :title="b.title" :url="b.url" />
          <UiVideoEmbed v-else :title="b.title" :url="b.url" />
          <UiProse v-if="b.note" :markdown="b.note" size="sm" />
        </template>
        <slot v-else-if="b.type === 'quiz'" name="quiz" :block="b">
          <UiQuiz :name="b.id" :questions="b.questions" read-only />
        </slot>
        <slot v-else-if="b.type === 'exercise'" name="exercise" :block="b">
          <UiExercise
            :lesson-id="lessonId"
            :block-id="b.id"
            :kind="b.kind"
            :prompt="b.prompt"
            :starter-code="b.starterCode"
            :language="b.language"
            :hints="b.hints"
            read-only
          />
        </slot>
      </UiLessonBlock>
      <template v-if="blocks.length" #aside><UiLessonIndex :blocks="outline" /></template>
      <template v-if="$slots.end || feedback || publicUrl" #end>
        <slot name="end" />
        <div v-if="feedback || publicUrl" class="s-cluster lesson__feedback">
          <UiBlockComments v-if="feedback" :feedback="feedback" />
          <UiReportLink v-if="publicUrl" :public-url="publicUrl" />
        </div>
      </template>
    </UiLessonLayout>
    <UiEmptyState v-else :title="$t('lesson.empty')" icon="lesson" />
  </article>
</template>
<style scoped>
.lesson {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-10);
}
.lesson__intro {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-4);
}
.lesson__trail {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--s-2) var(--s-4);
}
.lesson__trail :deep(.s-crumbs) {
  flex: 1 1 16rem;
}
.lesson.s-page {
  padding-block: var(--s-10) var(--s-16);
}
</style>
