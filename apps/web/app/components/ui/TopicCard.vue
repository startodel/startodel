<script setup lang="ts">
import type { VerifiedPracticeProgress } from "@startodel/core";
import type { LinkTarget } from "../../ui-types/nav";
import type { TopicState } from "../../ui-types/board";
/** A Topic outside the board: in a list, a grid, or as the header of its detail panel. */
defineProps<{
  title: string;
  page?: boolean;
  inline?: boolean;
  tag?: string;
  /** The Topic Slug. */
  slug?: string;
  summary?: string | null;
  level: number;
  state?: TopicState;
  /** Lessons read and Lessons in total. */
  lessons?: { read: number; total: number };
  practice?: VerifiedPracticeProgress;
  /** When the next review is due, in words. */
  due?: string | null;
  /** Designators of the Topics that must be complete first. */
  after?: string[];
  to?: LinkTarget;
  /** Language of the title and summary. */
  lang?: string;
}>();
const { topicWord } = useStateWords();
</script>
<template>
  <article
    class="s-topic"
    :class="[state && 'is-' + state, { 's-topic--link': to, 's-topic--inline': inline }]"
  >
    <p v-if="tag || state || after?.length" class="s-topic__meta">
      <span v-if="tag" class="s-topic__tag">{{ tag }}</span>
      <span v-if="state" class="s-topic__state"
        ><UiIcon v-if="state === 'blocked'" name="lock" :size="11" />{{ topicWord(state) }}</span
      >
      <span v-if="after?.length" class="s-topic__after">{{
        $t("board.after", { topics: after.join(", ") })
      }}</span>
    </p>
    <UiPageHeader v-if="page" :kicker="$t('progress.topic')" :title="title" :lang="lang" />
    <h3 v-else-if="!inline" class="s-topic__title" :lang="lang">
      <NuxtLinkLocale v-if="to" class="s-topic__link" :to="to">{{ title }}</NuxtLinkLocale>
      <template v-else>{{ title }}</template>
    </h3>
    <p v-if="slug" class="s-topic__slug">{{ slug }}</p>
    <p v-if="summary" class="s-topic__summary" :lang="lang">{{ summary }}</p>
    <div v-if="$slots.default" :lang="lang"><slot /></div>
    <div class="s-topic__foot">
      <div class="s-cluster" style="--s-gap: var(--s-1)">
        <UiMasteryRing :level="level" named />
        <UiPopover align="start" :title="$t('mastery.requirements')">
          <template #trigger>
            <UiButton
              class="s-topic__help"
              variant="ghost"
              size="sm"
              icon="help"
              :label="$t('mastery.requirements')"
            />
          </template>
          <p>{{ $t(`mastery.evidence${level}`) }}</p>
        </UiPopover>
      </div>
      <span v-if="lessons" class="s-topic__fact"
        ><UiIcon name="lesson" :size="12" />{{ $t("topic.lessonsRead", lessons) }}</span
      >
      <span v-if="practice?.total" class="s-topic__fact">
        <UiIcon :name="practice.status === 'verified' ? 'check' : 'exercise'" :size="12" />
        {{
          $t("topic.verifiedPractice", {
            completed: $n(practice.completed),
            total: $n(practice.total),
          })
        }}
      </span>
      <span v-if="due" class="s-topic__fact"><UiIcon name="review" :size="12" />{{ due }}</span>
    </div>
    <p v-if="level >= 2 && practice?.total && practice.completed < practice.total" class="s-label">
      {{ $t("topic.practiceIncomplete") }}
    </p>
  </article>
</template>
<style scoped>
.s-topic {
  display: grid;
  gap: var(--s-3);
  min-width: 0;
  padding: var(--s-5);
  overflow-wrap: anywhere;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  color: var(--s-ink);
  text-decoration: none;
}
.s-topic.s-topic--inline {
  padding: 0;
  border: 0;
}
.s-topic--inline .s-topic__foot {
  border: 0;
  padding-top: 0;
  margin-top: 0;
}
.s-topic--link {
  position: relative;
  transition:
    border-color var(--s-dur-1) var(--s-ease),
    box-shadow var(--s-dur-1) var(--s-ease);
}
.s-topic--link:hover {
  border-color: transparent;
  box-shadow: var(--s-shadow-lift);
}
.s-topic.is-ready {
  border-color: var(--s-deep);
}
.s-topic.is-blocked {
  border-style: dashed;
  border-color: var(--s-line-strong);
}
.s-topic__meta,
.s-topic__slug,
.s-topic__fact {
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  color: var(--s-muted);
}
.s-topic__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-1) var(--s-3);
}
.s-topic__state {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.is-ready .s-topic__state {
  color: var(--s-stone);
}
.s-topic__after {
  text-transform: none;
}
.s-topic__title {
  font-size: var(--s-text-xl);
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
}
.s-topic__summary {
  font: 400 var(--s-text-lg) / 1.5 var(--s-font-read);
  text-wrap: pretty;
}
.is-blocked .s-topic__title {
  color: var(--s-muted);
}
.s-topic__slug {
  letter-spacing: 0;
  overflow-wrap: anywhere;
}
.s-topic__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2) var(--s-4);
  margin-top: var(--s-1);
  padding-top: var(--s-3);
  border-top: 1px solid var(--s-line);
}
.s-topic__fact {
  display: inline-flex;
  align-items: center;
  gap: 0.3125rem;
  letter-spacing: 0.02em;
}
.s-topic__link {
  color: inherit;
  text-decoration: none;
}
.s-topic__link::after {
  content: "";
  position: absolute;
  inset: 0;
}
.s-topic--link .s-topic__help {
  position: relative;
}
</style>
