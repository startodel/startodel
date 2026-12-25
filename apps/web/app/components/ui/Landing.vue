<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { FeaturedTrack } from "../../composables/useFeaturedTrack";

withDefaults(
  defineProps<{
    track?: FeaturedTrack | null;
    stars?: number | null;
    error?: boolean;
    signInTo?: LinkTarget;
  }>(),
  { signInTo: "/signin" },
);
defineEmits<{ signIn: [] }>();
const { subjects, subject, selected, topics, edges, sample, answer, level } = useLandingSample();
function respond(choice?: number) {
  answer.value = choice;
  selected.value = "topic";
}
</script>
<template>
  <div class="landing">
    <UiLandingProducts :error="error" :sample="sample" />
    <UiLandingHero
      v-model:subject="subject"
      v-model:selected="selected"
      :subjects="subjects"
      :topics="topics"
      :edges="edges"
    >
      <UiLandingActions :sign-in-to="signInTo" @sign-in="$emit('signIn')" />
    </UiLandingHero>
    <UiLandingStep
      id="lesson"
      :index="1"
      :kicker="$t('home.lesson.kicker')"
      :title="$t('home.lesson.title')"
      :lead="$t('home.lesson.text')"
    >
      <UiLandingLesson :sample="sample" />
    </UiLandingStep>
    <UiLandingStep
      id="practice"
      :index="2"
      :kicker="$t('home.practice.kicker')"
      :title="$t('home.practice.title')"
      :lead="$t('home.practice.text')"
    >
      <UiLandingPractice :sample="sample" :answer="answer" :level="level" @respond="respond" />
    </UiLandingStep>
    <UiLandingStep
      id="reviews"
      :index="3"
      :kicker="$t('home.reviews.kicker')"
      :title="$t('home.reviews.title')"
      :lead="$t('home.reviews.text')"
    >
      <UiLandingReviews :topic="sample.topic" :level="level" />
    </UiLandingStep>
    <UiChapter id="start" :index="4" ground="bg" continuation>
      <UiLandingActions
        final
        :track="track"
        :stars="stars"
        :sign-in-to="signInTo"
        @sign-in="$emit('signIn')"
      />
    </UiChapter>
  </div>
</template>
