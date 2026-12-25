<script setup lang="ts">
import type { LessonRunner } from "../../composables/useLessonRunner";
import type { LessonFeedback } from "../../ui-types/comments";
import { lessonTermOccurrences, type LessonTerms, type PublicBlock } from "@startodel/core";
import type { PublicLanguageLink } from "../../../shared/public-language";
import type { LinkTarget } from "../../ui-types/nav";
import type { TranslationNotice } from "../../ui-types/reading";
/** A Lesson laid out for reading: the trail, the heading, every Block and the contents list.
 * The Quiz slot is interactive only in a signed-in Lesson. Without it, the Quiz is read-only.
 */
const props = defineProps<{
  lessonId: string;
  runner?: LessonRunner;
  loadBoard?: typeof loadLessonBoard;
  study?: StudyOutline;
  mastery?: number;
  feedback?: LessonFeedback;
  /** The workspace footer places the same Lesson Feedback control beside its actions. */
  feedbackInEnd?: boolean;
  title: string;
  /** The study time a list already shows for this Lesson. Without it the Blocks are counted. */
  minutes?: number;
  /** The Track and the Topic, as the trail above the heading. */
  crumbs?: { label: string; to?: LinkTarget }[];
  /** The canonical URL included in an abuse report on a Public Track. */
  publicUrl?: string;
  blocks: PublicBlock[];
  terms?: LessonTerms;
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
  /** Canonical public URL, shown to the right of the title on the cabinet page. */
  share?: { url: string; title: string };
  /** Language of the Lesson title. */
  lang?: string;
  /** Language of each Block, keyed by Block id. */
  blockLang?: Record<string, string>;
  /** Shown when the Lesson falls back to the original or the Translation is stale. */
  translation?: TranslationNotice;
}>();
defineEmits<{ open: [] }>();
const indexTag = useIndexTag();
const { t, locale } = useI18n();
const anchor = (blockId: string) => "lesson-block-" + blockId;
const prefix = useId() + "-term-";
const readingBlocks = computed(() => (props.lock ? [] : props.blocks));
const occurrences = computed(
  () => lessonTermOccurrences(readingBlocks.value, props.terms ?? []).byBlock,
);
function termProse(blockId: string) {
  const tokens = occurrences.value.get(blockId);
  return tokens ? { tokens, prefix } : undefined;
}

const reference = shallowRef<HTMLElement>();
const open = ref(false);
const activeTerm = computed(() =>
  props.terms?.find(({ id }) => id === reference.value?.dataset.termId),
);
watchEffect((onCleanup) => {
  const trigger = reference.value;
  if (!trigger) return;
  trigger.setAttribute("aria-expanded", String(open.value));
  onCleanup(() => trigger.setAttribute("aria-expanded", "false"));
});
function activateTerm(event: Event) {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.matches("a[data-term-id]")) return;
  event.preventDefault();
  reference.value = target;
  open.value = true;
}
watch(
  () => [props.lessonId, props.terms, props.blocks],
  () => {
    open.value = false;
    reference.value = undefined;
  },
);
const outline = computed(() =>
  readingBlocks.value.map((b) => ({
    id: anchor(b.id),
    title: blockOutlineTitle(b, t),
    done: props.done?.(b.id),
  })),
);
const jumps = computed(() =>
  outline.value.map(({ id, title }, i) => ({
    id,
    label: indexTag("block", i + 1) + " · " + title,
  })),
);
let destination: string | undefined;
function focusBlock(event: Event) {
  if (!destination) return;
  const block = document.getElementById(destination);
  destination = undefined;
  if (!block) return;
  event.preventDefault();
  block.focus({ preventScroll: true });
  block.scrollIntoView();
}
useStudyOutline(() => props.study);
</script>
<template>
  <article
    @click="activateTerm"
    @keydown.space="activateTerm"
    class="lesson"
    :class="{ 's-page': page }"
  >
    <slot name="header">
      <div class="lesson__intro">
        <div v-if="crumbs || (languages && languages.length > 1)" class="lesson__trail">
          <UiBreadcrumbs v-if="crumbs" :items="crumbs" wrap />
          <UiLanguageSwitcher
            v-if="languages && languages.length > 1"
            variant="inline"
            :languages="languages"
            :current="readingLanguage"
          />
        </div>
        <UiLessonHeader
          :title="title"
          :minutes="minutes ?? lessonMinutes(blocks)"
          :lang="lang"
          :share="share"
          :mastery="mastery"
        >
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
    <div v-if="outline.length > 3" class="lesson__jump">
      <UiMenu
        :items="jumps"
        align="start"
        @select="destination = $event"
        @close-auto-focus="focusBlock"
      >
        <UiButton variant="ghost" icon="list" icon-right="chevron-down" block>
          {{ t("lesson.blockIndex", { count: $n(outline.length) }) }}
        </UiButton>
      </UiMenu>
    </div>
    <UiLessonLayout
      v-if="terms?.length || (!lock && (blocks.length || $slots.end || publicUrl || feedback))"
    >
      <UiEmptyState v-if="!lock && !blocks.length" :title="$t('lesson.empty')" icon="lesson" />
      <UiLessonBlock
        v-for="(b, i) in readingBlocks"
        :key="b.id"
        :index="i + 1"
        :block="b"
        :anchor="anchor(b.id)"
        :lang="b.type === 'quiz' ? locale : blockLang?.[b.id]"
      >
        <template v-if="feedback" #feedback>
          <UiBlockComments
            :feedback="feedback"
            :block-id="b.id"
            :block-label="indexTag('block', i + 1)"
          />
        </template>
        <UiProse v-if="b.type === 'theory'" :markdown="b.markdown" :term-prose="termProse(b.id)" />
        <UiCodeBlock
          v-else-if="b.type === 'code'"
          :key="lessonId"
          :index="i + 1"
          :block-id="b.id"
          :title="b.title"
          :code="b.code"
          :language="b.language"
          :files="b.files"
          :notes="b.notes"
          :mode="b.mode"
          :prediction="b.prediction"
          :lead="b.explanation"
          :term-prose="termProse(b.id)"
          :entry="b.entry"
          :runnable="b.runnable"
          :runner="runner"
        />
        <UiLessonComparison
          v-else-if="b.type === 'comparison'"
          :title="b.title"
          :before="b.before"
          :after="b.after"
          :language="b.language"
          :mode="b.labels"
          :before-title="b.beforeTitle"
          :after-title="b.afterTitle"
          :explanation="b.explanation"
        >
          <template v-if="b.explanation && occurrences.has(b.id)" #explanation>
            <UiProse :markdown="b.explanation" :term-prose="termProse(b.id)" size="sm" />
          </template>
        </UiLessonComparison>
        <UiLessonBoard
          v-else-if="b.type === 'board' && loadBoard"
          :version-id="b.versionId"
          :title="b.title"
          :load="loadBoard"
        >
          <UiProse
            v-if="occurrences.has(b.id)"
            :markdown="b.caption"
            :term-prose="termProse(b.id)"
            size="sm"
          />
          <p v-else>{{ b.caption }}</p>
        </UiLessonBoard>
        <UiMermaidDiagram
          v-else-if="b.type === 'diagram'"
          :source="b.source"
          :title="b.title"
          :caption="b.caption"
          :stage-height="diagramStageHeight"
        >
          <template v-if="occurrences.has(b.id)" #caption>
            <UiProse :markdown="b.caption" :term-prose="termProse(b.id)" size="sm" />
          </template>
        </UiMermaidDiagram>
        <UiProse
          v-else-if="b.type === 'callout'"
          :markdown="b.markdown"
          :term-prose="termProse(b.id)"
          size="sm"
        />
        <template v-else-if="b.type === 'link' || b.type === 'video'">
          <UiResourceLink v-if="b.type === 'link'" :title="b.title" :url="b.url" />
          <UiVideoEmbed v-else :title="b.title" :url="b.url" />
          <UiProse v-if="b.note" :markdown="b.note" :term-prose="termProse(b.id)" size="sm" />
        </template>
        <slot v-else-if="b.type === 'quiz'" name="quiz" :block="b">
          <UiQuiz :name="b.id" :questions="b.questions" read-only />
        </slot>
      </UiLessonBlock>
      <section v-if="terms?.length" class="lesson__terms" :aria-label="$t('lesson.terms')">
        <UiSectionHeading :title="$t('lesson.terms')" />
        <dl>
          <div v-for="term in terms" :key="term.id" :id="prefix + term.id">
            <dt>{{ term.term }}</dt>
            <dd>{{ term.definition }}</dd>
          </div>
        </dl>
        <UiPopover
          v-if="reference && activeTerm"
          v-model:open="open"
          :reference="reference"
          definition
          :title="activeTerm.term"
        >
          <p>{{ activeTerm.definition }}</p>
        </UiPopover>
      </section>
      <template v-if="readingBlocks.length" #aside><UiLessonIndex :blocks="outline" /></template>
      <template v-if="!lock && ($slots.end || feedback || publicUrl)" #end>
        <UiLessonClarity v-if="feedback" :key="lessonId" :feedback="feedback" />
        <slot name="end" />
        <div v-if="(feedback && !feedbackInEnd) || publicUrl" class="s-cluster lesson__feedback">
          <UiBlockComments v-if="feedback && !feedbackInEnd" :feedback="feedback" />
          <UiReportLink v-if="publicUrl" :public-url="publicUrl" />
        </div>
      </template>
    </UiLessonLayout>
    <UiEmptyState v-else-if="!lock" :title="$t('lesson.empty')" icon="lesson" />
  </article>
</template>
<style scoped>
.lesson {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-6);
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
.lesson__terms {
  display: grid;
  gap: var(--s-4);
  max-width: var(--s-read-measure);
  overflow-wrap: anywhere;
}
.lesson__jump {
  display: none;
}
@container s-main (max-width: 56rem) {
  .lesson {
    --_header: 3rem;
    gap: var(--s-6);
  }
  .lesson.s-page {
    --_header: 3.5rem;
  }
  .lesson__jump {
    display: block;
    position: sticky;
    top: calc(var(--s-sticky-top, 0px) + var(--_header));
    z-index: var(--s-z-nav);
    border-block: 1px solid var(--s-line);
    background: var(--s-bg);
  }
  .lesson__jump + .lesson__layout {
    --s-block-offset: calc(
      var(--s-sticky-top, 0px) + var(--_header) + var(--s-control-md) + var(--s-4)
    );
  }
}
.lesson__terms dl {
  display: grid;
  gap: var(--s-3);
}
.lesson__terms dt {
  font-weight: 600;
}
.lesson__terms dd {
  color: var(--s-muted);
}
.lesson :deep(.s-prose a[data-term-id]) {
  color: inherit;
  text-decoration: underline dotted var(--s-copper);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.2em;
  border-radius: var(--s-radius-xs);
  box-decoration-break: clone;
  cursor: pointer;
}
.lesson :deep(.s-prose a[data-term-id]:is(:hover, [aria-expanded="true"])) {
  background: var(--s-selected);
  text-decoration-color: var(--s-copper);
  text-decoration-style: solid;
}
.lesson :deep(.s-prose a[data-term-id]:focus-visible) {
  outline: 2px solid var(--s-copper);
  outline-offset: 1px;
  background: var(--s-selected);
}
</style>
