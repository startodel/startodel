<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { FeaturedTrack } from "../../composables/useFeaturedTrack";

/**
 * The Landing tells one story in numbered chapters: the problem, the answer, how a Track works,
 * the two ways in, a ready Track, the open source and the ask. Every chapter is a UiChapter, so a
 * new one joins the same rhythm. The chapter about the ready Track drops out when there is none.
 */
const props = withDefaults(
  defineProps<{
    track?: FeaturedTrack | null;
    stars?: number | null;
    error?: boolean;
    signInTo?: LinkTarget;
  }>(),
  { signInTo: "/signin" },
);
defineEmits<{ signIn: [] }>();
// The sample Topic is read and has one Quiz. Passing it lasts only for this visit.
const applied = ref(false);
const chapters = computed(() =>
  (["problem", "solution", "track", "paths", "public", "open", "start"] as const).filter(
    (id) => id !== "public" || props.track,
  ),
);
const at = (id: (typeof chapters.value)[number]) => chapters.value.indexOf(id) + 1;
const part = (n: number) => String(at("track")).padStart(2, "0") + "." + n;
</script>
<template>
  <div class="landing">
    <UiLandingHero :applied="applied" :error="error" :entry="$t('home.hero.entry')">
      <UiLandingActions :stars="stars" :sign-in-to="signInTo" @sign-in="$emit('signIn')" />
    </UiLandingHero>
    <UiLandingProblem :index="at('problem')" />
    <UiLandingSolution :index="at('solution')" />
    <UiChapter
      id="track"
      :index="at('track')"
      :kicker="$t('home.track.kicker')"
      :title="$t('home.track.title')"
      :lead="$t('home.track.lead')"
    >
      <UiLandingGraph :tag="part(1)" :applied="applied" />
      <UiLandingLesson :tag="part(2)" />
      <UiLandingPractice :tag="part(3)" :applied="applied" @apply="applied = true" />
      <UiLandingMastery :tag="part(4)" :applied="applied" />
      <UiLandingReviews :tag="part(5)" />
    </UiChapter>
    <UiLandingPaths :index="at('paths')" />
    <UiLandingReady v-if="track" :index="at('public')" :track="track" />
    <UiLandingOpen :index="at('open')" />
    <UiChapter
      id="start"
      ground="copper"
      :index="at('start')"
      :kicker="$t('home.cta.kicker')"
      :title="$t('home.cta.title')"
      :lead="$t('home.cta.lead')"
    >
      <UiLandingActions :stars="stars" :sign-in-to="signInTo" final @sign-in="$emit('signIn')" />
    </UiChapter>
  </div>
</template>
