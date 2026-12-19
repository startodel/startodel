<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { ReviewRow } from "../../ui-types/review";

const props = defineProps<{
  item: ReviewRow;
  featured?: boolean;
  overdueDate?: string;
  practiceTo: LinkTarget;
  topicTo: LinkTarget;
}>();
const { t, n } = useI18n();
const formatInterval = useReviewInterval();
const interval = computed(() => formatInterval(props.item.box));
const quizLabel = computed(() => (props.featured ? t("review.startQuiz") : t("block.quiz")));
const hint = computed(() => {
  if (props.item.hasQuiz && props.item.level === 1)
    return { label: t("review.levelTwo"), text: t("review.levelTwoHint") };
  if (!props.item.hasQuiz && !props.item.practiceTotal && props.item.reason)
    return { label: t("review.note"), text: props.item.reason };
});
const score = computed(() => {
  const { practiceCorrect, practiceTotal } = props.item;
  if (practiceCorrect == null || !practiceTotal) return;
  return t("review.lastQuiz", { correct: n(practiceCorrect), total: n(practiceTotal) });
});
</script>

<template>
  <article class="s-review-entry" :class="{ 'is-featured': featured, 'is-overdue': overdueDate }">
    <div class="s-review-entry__body">
      <p v-if="featured" class="s-review-entry__kicker s-eyebrow">
        {{ $t("review.next") }}
        <span v-if="overdueDate" class="s-review-entry__date">
          <UiIcon name="clock" :size="14" />{{
            $t("review.featuredDeadline", { date: overdueDate })
          }}
        </span>
        <span v-else>{{ $t("ui.today") }}</span>
      </p>
      <div class="s-review-entry__title">
        <UiMasteryRing v-if="!featured" size="sm" :level="item.level" />
        <component :is="featured ? 'h2' : 'h3'">{{ item.title }}</component>
      </div>
      <div class="s-review-entry__meta">
        <span v-if="!featured && overdueDate" class="s-review-entry__date">{{ overdueDate }}</span>
        <UiMasteryRing v-if="featured" size="sm" :level="item.level" named />
        <UiVerdict v-if="item.lastResult && (featured || !score)" :verdict="item.lastResult" />
        <span v-if="score">{{ score }}</span>
        <span v-if="!item.lastResult && !score">{{ $t("review.first") }}</span>
        <span v-if="featured">{{ $t("review.boxFull", { interval }) }}</span>
      </div>
    </div>
    <span v-if="!featured" class="s-review-entry__interval" :title="$t('review.boxLabel')">
      <UiIcon name="box" :size="14" /><span class="s-sr">{{ $t("review.boxLabel") }}</span
      >{{ interval }}
    </span>
    <div class="s-review-entry__actions">
      <UiButton
        v-if="item.hasQuiz"
        :variant="featured ? 'primary' : 'secondary'"
        :size="featured ? 'md' : 'sm'"
        :icon="featured ? 'quiz' : undefined"
        :to="practiceTo"
        :label="$t('review.startQuiz') + ' · ' + item.title"
        >{{ quizLabel }}</UiButton
      >
      <UiModal v-else :title="$t('review.ask')">
        <template #trigger>
          <UiButton
            :variant="featured ? 'primary' : 'secondary'"
            :size="featured ? 'md' : 'sm'"
            :icon="featured ? 'terminal' : undefined"
            :label="$t('dashboard.withAgent') + ' · ' + item.title"
            >{{ $t("dashboard.withAgent") }}</UiButton
          >
        </template>
        <UiAgentPrompt
          compact
          :label="item.title"
          :text="$t('review.prompt', { title: item.title, id: item.topicId })"
          tool="record_review_result"
        />
      </UiModal>
      <UiButton
        :size="featured ? 'md' : 'sm'"
        variant="ghost"
        :to="topicTo"
        :label="$t('topic.lessons') + ' · ' + item.title"
        >{{ $t("progress.lessons") }}</UiButton
      >
    </div>
    <details v-if="hint" class="s-review-entry__hint">
      <summary>{{ hint.label }}<UiIcon name="chevron-down" :size="14" /></summary>
      <p>{{ hint.text }}</p>
    </details>
  </article>
</template>

<style scoped>
.s-review-entry {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0 var(--s-8);
  padding: var(--s-3) var(--s-2);
  overflow-wrap: anywhere;
}
.s-review-entry + .s-review-entry {
  border-top: 1px solid var(--s-line);
}
.s-review-entry.is-featured {
  grid-template-columns: minmax(0, 1fr) auto;
  padding: var(--s-6);
  border: 1px solid var(--s-divider);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  box-shadow: var(--s-shadow-contact);
}
.s-review-entry__body {
  display: grid;
  gap: var(--s-1);
  min-width: 0;
}
.is-featured .s-review-entry__body {
  gap: var(--s-3);
}
.s-review-entry__kicker,
.s-review-entry__title,
.s-review-entry__date,
.s-review-entry__interval,
.s-review-entry__meta,
.s-review-entry__actions,
.s-review-entry__hint summary {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-review-entry__kicker {
  flex-wrap: wrap;
  color: var(--s-stone);
}
.s-review-entry__kicker span {
  margin-left: var(--s-2);
}
.s-review-entry__title {
  gap: var(--s-3);
  align-items: flex-start;
  font: 560 var(--s-text-lg)/1.4 var(--s-font-read);
  letter-spacing: -0.012em;
}
.s-review-entry__title .s-mastery {
  flex: none;
}
.is-featured .s-review-entry__title {
  font: 585 clamp(var(--s-text-xl), 3cqi, var(--s-text-3xl))/1.23 var(--s-font-read);
  letter-spacing: -0.02em;
}
.s-review-entry__meta,
.s-review-entry__interval {
  font: 470 var(--s-text-xs)/1.5 var(--s-font-mono);
  color: var(--s-muted);
}
.s-review-entry__meta {
  flex-wrap: wrap;
  margin-left: calc(1.625rem + var(--s-3));
  gap: var(--s-2) var(--s-4);
}
.is-featured .s-review-entry__meta {
  margin: 0;
  font: 450 var(--s-text-md)/1.5 var(--s-font-read);
}
.s-review-entry__date {
  color: var(--s-ochre);
  gap: var(--s-1);
}
.s-review-entry__interval {
  min-width: 5rem;
}
.s-review-entry__actions {
  flex-wrap: wrap;
}
.s-review-entry__actions .s-button:first-child {
  min-width: 7rem;
}
.s-review-entry__hint {
  grid-column: 1/-1;
  margin-left: calc(1.625rem + var(--s-3));
  color: var(--s-muted);
  max-width: var(--s-read-measure);
}
.is-featured .s-review-entry__hint {
  margin: var(--s-2) 0 0;
}
.s-review-entry__hint summary {
  list-style: none;
  cursor: pointer;
  width: fit-content;
  min-height: var(--s-control-sm);
  color: var(--s-stone);
  font-size: var(--s-text-sm);
}
.s-review-entry__hint[open] .s-icon {
  rotate: 180deg;
}
@container s-main (width < 48rem) {
  .s-review-entry {
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--s-3);
  }
  .s-review-entry__interval {
    display: none;
  }
  .s-review-entry.is-featured {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-4);
    padding: var(--s-4);
  }
  .is-featured .s-review-entry__actions .s-button:first-child {
    flex: 1;
  }
}
@container s-main (width < 36rem) {
  .s-review-entry:not(.is-featured) {
    grid-template-columns: minmax(0, 1fr) 6rem;
    gap: 0 var(--s-2);
    padding-inline: 0;
    align-items: start;
  }
  .s-review-entry__kicker {
    justify-content: space-between;
    letter-spacing: normal;
  }
  .s-review-entry__kicker span,
  .is-featured .s-review-entry__hint {
    margin: 0;
  }
  .s-review-entry__title {
    font-size: var(--s-text-md);
    line-height: 1.6;
  }
  .s-review-entry__meta {
    gap: var(--s-1) var(--s-3);
    font: 450 var(--s-text-sm)/1.5 var(--s-font-read);
  }
  .is-featured .s-review-entry__meta {
    font-size: var(--s-text-sm);
  }
  .s-review-entry:not(.is-featured) .s-review-entry__actions {
    display: grid;
    gap: 0;
    grid-row: 1 / span 2;
    grid-column: 2;
  }
  .s-review-entry:not(.is-featured) .s-button {
    min-width: 0;
    padding-inline: var(--s-1);
  }
  .s-review-entry:not(.is-featured) .s-review-entry__hint {
    grid-column: 1;
    grid-row: 2;
  }
}
</style>
