<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { PracticeResult } from "../../ui-types/review";
import type { TranslationNotice } from "../../ui-types/reading";
/** The Practice Quiz of one Topic: the way back, the heading, the result and the questions.
 * The Quiz itself goes in the default slot, so the caller decides what it may show.
 */
withDefaults(
  defineProps<{
    /** The Topic's title. Absent until the Quiz has loaded. */
    title?: string;
    /** The number of questions. Absent until the Quiz has loaded. */
    questionCount?: number;
    /** The Topic's ReviewItem, when it has one. */
    item?: { box: number; level: number };
    loading?: boolean;
    loadFailed?: boolean;
    /** What the submitted Quiz changed. */
    outcome?: PracticeResult;
    /** ReviewItems in each Review Box, 0 to 4. */
    boxes?: number[];
    /** Why the submission failed, in words. */
    failure?: string;
    /** The Quiz changed after it loaded and has to load again. */
    stale?: boolean;
    backTo?: LinkTarget;
    /** Language of the Topic title. */
    lang?: string;
    /** The Quiz fell back to the original or a Translation is stale. */
    translation?: TranslationNotice;
  }>(),
  { backTo: "/reviews" },
);
defineEmits<{ reload: [] }>();
const countArgs = useCountArgs();
const formatInterval = useReviewInterval();
</script>
<template>
  <div class="practice">
    <div>
      <UiButton :to="backTo" variant="secondary" icon="arrow-left">{{
        $t("nav.reviews")
      }}</UiButton>
    </div>
    <UiPageHeader
      :title="title ?? $t('review.practice')"
      :description="
        questionCount && item?.level === 1 && !outcome ? $t('review.levelTwoHint') : undefined
      "
      :kicker="$t('review.practice')"
      :lang="title ? lang : undefined"
    >
      <template v-if="questionCount !== undefined" #meta>
        <UiBadge icon="quiz">{{ $t("count.questions", countArgs(questionCount)) }}</UiBadge>
        <UiBadge v-if="item" icon="box">{{
          $t("review.boxFull", { interval: formatInterval(item.box) })
        }}</UiBadge>
        <UiMastery v-if="item" :level="item.level" show="full" />
      </template>
    </UiPageHeader>
    <UiTranslationBanner v-if="translation" v-bind="translation" />
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('common.error')"
      ><template #actions
        ><UiButton @click="$emit('reload')">{{ $t("common.retry") }}</UiButton></template
      ></UiNotice
    >
    <UiSkeletonList v-else-if="loading" variant="cards" />
    <template v-else>
      <UiPracticeOutcome
        v-if="outcome"
        :verdict="outcome.verdict"
        :correct="outcome.correct"
        :total="outcome.total"
        :box="outcome.box"
        :due-at="outcome.dueAt"
        :mastery="outcome.mastery"
        :boxes="boxes"
      />
      <slot />
      <UiNotice v-if="failure" tone="danger" :title="failure">
        <template v-if="stale" #actions
          ><UiButton @click="$emit('reload')">{{ $t("review.reload") }}</UiButton></template
        >
      </UiNotice>
    </template>
  </div>
</template>
<style scoped>
.practice {
  display: grid;
  gap: var(--s-8);
  max-width: 48rem;
  margin: 0 auto;
}
</style>
