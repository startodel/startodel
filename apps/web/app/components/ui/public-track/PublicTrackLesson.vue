<script setup lang="ts">
import type { LessonEffort } from "@startodel/core";
import type { LessonPeek } from "../../../ui-types/track";

/**
 * How a Lesson of this Track works, shown on the opening of its first Lesson: a little to read
 * and one question of its Quiz. The facts under it say what the reader's answers lead to.
 */
const props = defineProps<{
  index: number;
  peek: LessonPeek;
  lessonCount: number;
  effort: LessonEffort;
}>();
const indexTag = useIndexTag();
const countArgs = useCountArgs();
const { t, n } = useI18n();
const label = computed(() =>
  [indexTag("lesson", 1), props.peek.minutes && t("lesson.minutes", { n: n(props.peek.minutes) })]
    .filter(Boolean)
    .join(" · "),
);
const average = computed(() =>
  props.lessonCount ? Math.max(1, Math.round(props.effort.minutes / props.lessonCount)) : 0,
);
</script>
<template>
  <UiChapter
    id="lesson"
    :index="index"
    :kicker="$t('public.sample.kicker')"
    :title="$t('public.sample.title')"
    :lead="$t('public.sample.lead')"
  >
    <UiExhibit
      :title="$t('public.sample.first')"
      :text="$t('public.sample.firstText')"
      :label="label"
    >
      <template v-if="peek.to" #note>
        <NuxtLinkLocale class="s-link s-public-lesson__more" :to="peek.to" :locale="peek.locale"
          >{{ $t("public.sample.open") }} <UiIcon name="arrow-right" :size="14"
        /></NuxtLinkLocale>
      </template>
      <UiLessonReader
        :lesson-id="peek.id"
        :title="peek.title"
        :blocks="peek.blocks"
        :lang="peek.lang"
      >
        <template #header>
          <header class="s-public-lesson__head">
            <h3 class="s-heading s-public-lesson__title" :lang="peek.lang">{{ peek.title }}</h3>
          </header>
        </template>
        <template #quiz="{ block }">
          <UiQuiz
            :name="block.id"
            :questions="block.questions"
            :read-only-note="$t('public.sample.practice')"
            read-only
          />
        </template>
      </UiLessonReader>
    </UiExhibit>
    <UiFacts signal="live" :label="$t('public.sample.kicker')">
      <UiFact v-if="average" :title="$t('public.sample.short')" icon="lesson">{{
        $t("public.sample.shortText", { minutes: $t("lesson.minutes", { n: $n(average) }) })
      }}</UiFact>
      <UiFact v-if="effort.questions" :title="$t('public.sample.quiz')" icon="quiz">{{
        $t("public.sample.quizText", {
          questions: $t("count.questions", countArgs(effort.questions)),
        })
      }}</UiFact>
      <UiFact :title="$t('home.solution.mastery')" icon="progress">{{
        $t("home.solution.masteryText")
      }}</UiFact>
      <UiFact :title="$t('home.solution.reviews')" icon="review">{{
        $t("home.solution.reviewsText")
      }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
<style scoped>
.s-public-lesson__head {
  padding-bottom: var(--s-4);
  border-bottom: 1px solid var(--s-line);
}
.s-public-lesson__title {
  font-size: clamp(var(--s-text-2xl), 5cqi, var(--s-text-3xl));
}
.s-public-lesson__more {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
</style>
