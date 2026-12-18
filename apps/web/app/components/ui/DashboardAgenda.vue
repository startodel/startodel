<script setup lang="ts">
import type { DashboardNext, TrackRow } from "../../ui-types/dashboard";
import type { LinkTarget } from "../../ui-types/nav";
import type { ReviewQueue } from "../../ui-types/review";

const props = defineProps<{
  next: DashboardNext;
  track?: TrackRow;
  topicIds?: string[];
  resumeTo?: LinkTarget;
  reviews?: ReviewQueue;
  practiceTo: (id: string) => LinkTarget;
  reviewsTo: LinkTarget;
  progressTo: LinkTarget;
}>();
const { t, n } = useI18n();
const countArgs = useCountArgs();
const progress = computed(
  () =>
    props.track &&
    t("dashboard.read", {
      ...countArgs(props.track.completed),
      total: n(props.track.total),
    }),
);
const compact = computed(
  () => props.track && props.track.levels.length === props.track.total && props.track.total <= 24,
);
const context = computed(() => {
  const { next, reviews } = props;
  if (next.mode !== "review") return next.why;
  const item = reviews?.due.find((item) => item.topicId === next.topicId);
  if (!item) return;
  if (!item.hasQuiz) return t("review.ask");
  if (item.practiceCorrect != null && item.practiceTotal) {
    return t("dashboard.practice", {
      correct: n(item.practiceCorrect),
      total: n(item.practiceTotal),
    });
  }
  if (item.level === 1) return t("review.levelTwoHint");
  return t("review.practice");
});
const remaining = computed(() => {
  const { next, reviews, topicIds } = props;
  if (next.mode !== "review" || !reviews || next.count <= 1) return [];
  // Dashboard, Progress and Reviews refresh independently. Only name members
  // when they agree with the server's primary Topic and count.
  const members = new Set(topicIds);
  const due = reviews.due.filter((item) => members.has(item.topicId));
  if (due.length !== next.count || !due.some((item) => item.topicId === next.topicId)) return [];
  return due.filter((item) => item.topicId !== next.topicId);
});
</script>

<template>
  <div class="s-agenda" :class="{ 's-agenda--prompt': !next.mode }">
    <UiNextUp
      v-if="!next.mode"
      :title="next.title"
      :kind="next.kind"
      :why="next.why"
      :prompt="next.prompt"
      :prompt-label="next.promptLabel"
      :tool="next.tool"
    >
      <template v-if="next.to || next.reviewTo" #actions>
        <UiButton v-if="next.to" variant="primary" :to="next.to" icon-right="arrow-right">{{
          next.action
        }}</UiButton>
        <UiButton v-if="next.reviewTo" icon="review" :to="next.reviewTo" icon-right="arrow-right">{{
          next.reviewAction
        }}</UiButton>
      </template>
    </UiNextUp>
    <div v-if="track" class="s-agenda__track">
      <span class="s-eyebrow">{{ $t("dashboard.active") }}</span>
      <NuxtLinkLocale :to="track.to" :title="track.title">
        <span class="s-clamp-2">{{ track.title }}</span><UiIcon name="arrow-right" />
      </NuxtLinkLocale>
    </div>
    <section v-if="next.mode" class="s-agenda__step" :aria-label="$t('next.title')">
      <div class="s-agenda__mode">
        <p class="s-eyebrow">
          <UiIcon :name="next.mode === 'review' ? 'review' : 'lesson'" :size="18" />{{ next.kind }}
        </p>
        <p v-if="next.mode === 'review'" class="s-label">
          {{ $t("count.topics", countArgs(next.count)) }}
        </p>
      </div>
      <div>
        <div class="s-agenda__main">
          <div>
            <h2 :class="{ 'is-long': next.title.length > 80 }">{{ next.title }}</h2>
            <p v-if="context" class="s-agenda__context">{{ context }}</p>
          </div>
          <UiButton variant="primary" :to="next.to" icon-right="arrow-right">{{
            next.action
          }}</UiButton>
        </div>
        <ul v-if="remaining.length" class="s-agenda__queue" :aria-label="$t('review.due')">
          <li v-for="item in remaining.slice(0, 3)" :key="item.topicId">
            <NuxtLinkLocale :to="item.hasQuiz ? practiceTo(item.topicId) : reviewsTo">
              <UiIcon :name="item.hasQuiz ? 'quiz' : 'plug'" :size="18" />
              <span>{{ item.title }}</span>
              <span class="s-label">{{
                item.hasQuiz ? $t("review.practice") : $t("dashboard.withAgent")
              }}</span>
              <UiIcon name="arrow-right" />
            </NuxtLinkLocale>
          </li>
        </ul>
        <UiButton
          v-if="remaining.length > 3"
          variant="ghost"
          :to="reviewsTo"
          icon-right="arrow-right"
        >
          {{ $t("dashboard.moreReviews", countArgs(remaining.length - 3)) }}
        </UiButton>
      </div>
    </section>
    <div v-if="track && progress" class="s-agenda__reading">
      <p class="s-eyebrow"><UiIcon name="lesson" :size="18" />{{ $t("dashboard.reading") }}</p>
      <div class="s-agenda__progress">
        <p>{{ progress }}</p>
        <UiProgress
          v-if="track.total"
          :value="track.completed"
          :max="track.total"
          :label="progress"
          :segmented="compact"
        />
        <details v-if="track.levels.length && compact">
          <summary>{{ $t("progress.mastery") }} <UiIcon name="chevron-down" :size="14" /></summary>
          <UiTrackStrip
            cells-only
            :title="track.title"
            :completed="track.completed"
            :levels="track.levels"
          />
        </details>
        <NuxtLinkLocale v-else-if="track.levels.length" :to="progressTo"
          >{{ $t("progress.mastery") }} <UiIcon name="arrow-right"
        /></NuxtLinkLocale>
      </div>
      <UiButton v-if="resumeTo" :to="resumeTo" icon-right="arrow-right">{{
        $t("dashboard.resume")
      }}</UiButton>
    </div>
  </div>
</template>
<style scoped>
.s-agenda {
  --gutter: clamp(10.5rem, 20%, 12rem);
  overflow-wrap: anywhere;
}
.s-agenda--prompt {
  padding-top: var(--s-6);
}
.s-agenda__track,
.s-agenda__step,
.s-agenda__reading {
  display: grid;
  grid-template-columns: var(--gutter) minmax(0, 1fr);
  align-items: center;
}
.s-agenda__track {
  padding-block: var(--s-5) var(--s-2);
}
.s-agenda__track a,
.s-agenda .s-eyebrow {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-agenda__track a {
  justify-self: start;
  min-width: 0;
  max-width: 100%;
  min-height: var(--s-control-md);
  color: var(--s-stone);
  font-size: var(--s-text-lg);
  font-weight: 500;
}
.s-agenda__track a:hover,
.s-agenda__queue a:hover span,
.s-agenda__progress :is(a, summary):hover {
  color: var(--s-copper);
}
.s-agenda__track .s-eyebrow::before {
  content: "";
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--s-copper);
  box-shadow: 0 0 0 3px var(--s-selected);
  margin-inline: var(--s-1);
}
.s-agenda__step {
  align-items: start;
  padding-block: var(--s-3) var(--s-8);
}
.s-agenda__step:has(.s-agenda__queue) {
  padding-bottom: var(--s-4);
}
.s-agenda__step:first-child {
  padding-top: var(--s-8);
}
.s-agenda__mode {
  display: grid;
  gap: var(--s-1);
  padding-top: var(--s-2);
}
.s-agenda__mode .s-eyebrow {
  color: var(--s-copper);
}
.s-agenda__mode .s-label {
  padding-left: 1.625rem;
}
.s-agenda__main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) fit-content(40%);
  align-items: start;
  gap: var(--s-6);
}
.s-agenda__main h2 {
  font-size: clamp(var(--s-text-2xl), 3.4cqi, var(--s-text-3xl));
  font-weight: 550;
  letter-spacing: -0.03em;
  line-height: 1.23;
  text-wrap: pretty;
}
.s-agenda__main h2.is-long {
  font-size: clamp(var(--s-text-xl), 2.6cqi, 1.75rem);
  line-height: 1.3;
}
.s-agenda__context {
  margin-top: var(--s-3);
  color: var(--s-muted);
  text-wrap: pretty;
  line-height: 1.6;
}
.s-agenda__queue {
  list-style: none;
  margin-top: var(--s-6);
}
.s-agenda__queue a {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--s-3);
  min-height: 3.625rem;
  padding-block: var(--s-3);
  border-top: 1px solid var(--s-line);
  color: var(--s-stone);
}
.s-agenda__queue a span:first-of-type {
  font-size: var(--s-text-lg);
  font-weight: 500;
  color: var(--s-ink);
}
.s-agenda__reading {
  padding-block: var(--s-6) var(--s-3);
  border-top: 1px solid var(--s-line);
  grid-template-columns: var(--gutter) minmax(0, 1fr) auto;
  align-items: start;
}
.s-agenda__reading .s-eyebrow {
  padding-top: var(--s-2);
}
.s-agenda__progress {
  padding-right: var(--s-4);
}
.s-agenda__progress p {
  font-size: var(--s-text-xl);
  font-weight: 550;
  letter-spacing: -0.02em;
  line-height: 1.35;
}
.s-agenda__progress .s-progress {
  max-width: 15rem;
  margin-top: var(--s-3);
}
.s-agenda__progress :is(summary, a) {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  min-height: var(--s-control-md);
  color: var(--s-stone);
  gap: var(--s-2);
  font: 500 var(--s-text-xs)/1.5 var(--s-font-mono);
}
.s-agenda__progress summary::-webkit-details-marker {
  display: none;
}
.s-agenda__progress details[open] summary .s-icon {
  rotate: 180deg;
}
.s-agenda__progress .s-trackstrip {
  padding: 0 0 var(--s-3);
}
@container s-main (width > 37rem) {
  .s-agenda__main .s-button,
  .s-agenda__reading .s-button {
    min-width: 12rem;
  }
}
@container s-main (max-width: 49rem) {
  .s-agenda__track,
  .s-agenda__step {
    grid-template-columns: minmax(0, 1fr);
  }
  .s-agenda__track {
    padding-block: var(--s-3) var(--s-1);
  }
  .s-agenda__track .s-eyebrow {
    display: none;
  }
  .s-agenda__track a {
    justify-self: stretch;
  }
  .s-agenda__track .s-icon {
    margin-inline-start: auto;
  }
  .s-agenda__track a::before {
    content: "";
    background: var(--s-copper);
    border-radius: 50%;
    width: 0.5rem;
    height: 0.5rem;
    flex-shrink: 0;
  }
  .s-agenda__step {
    padding-block: var(--s-3) var(--s-6);
    gap: var(--s-3);
  }
  .s-agenda__mode {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    padding: 0;
    gap: var(--s-3);
  }
  .s-agenda__mode .s-label {
    padding-left: var(--s-3);
    border-left: 1px solid var(--s-divider);
  }
  .s-agenda__reading {
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: var(--s-2);
  }
  .s-agenda__reading .s-eyebrow {
    padding: 0;
    grid-column: 1/-1;
  }
}
@container s-main (max-width: 37rem) {
  .s-agenda__track a {
    font-size: var(--s-text-md);
  }
  .s-agenda__main,
  .s-agenda__reading {
    grid-template-columns: minmax(0, 1fr);
  }
  .s-agenda__main {
    gap: var(--s-4);
  }
  .s-agenda__queue {
    margin-top: var(--s-4);
  }
  .s-agenda__queue a {
    grid-template-columns: auto minmax(0, 1fr) auto;
    row-gap: var(--s-1);
    padding-block: var(--s-2);
  }
  .s-agenda__queue .s-label {
    grid-column: 2;
  }
  .s-agenda__queue .s-icon:last-child {
    grid-row: 1/3;
    grid-column: 3;
  }
  .s-agenda__reading {
    padding-block: var(--s-4);
  }
  .s-agenda__progress {
    padding: 0;
    display: grid;
    align-items: center;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0 var(--s-3);
  }
  .s-agenda__progress .s-progress {
    margin: 0;
    min-width: 0;
    max-width: none;
  }
  .s-agenda__progress :is(details, a) {
    grid-column: 1/-1;
  }
  .s-agenda__progress :is(summary, a) {
    display: flex;
    justify-content: space-between;
  }
  .s-agenda__progress p {
    font-size: var(--s-text-lg);
  }
}
</style>
