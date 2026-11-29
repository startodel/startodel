<script setup lang="ts">
import { sampleTrack } from "../sample";
import { sampleDescriptionLong, sampleDescriptionShort, sampleDocument } from "../sample-specimens";
const indexTag = useIndexTag();
const { title: trackTitle, sources: trackSources } = sampleTrack;
</script>
<template>
  <ShowcaseSection id="surfaces" title="Surfaces" :index="4">
    <template #lead
      >Cards are plates on the board. A live card carries a copper edge and marks the one thing to
      do next.</template
    >
    <ShowcaseSpecimen id="specimen-card-variants" label="Card · variants" layout="grid">
      <UiCard
        ><strong>Default</strong>
        <p class="s-muted">A plate on the board.</p></UiCard
      >
      <UiCard variant="raised"
        ><strong>Raised</strong>
        <p class="s-muted">Lifts above its neighbours.</p></UiCard
      >
      <UiCard variant="sunken"
        ><strong>Sunken</strong>
        <p class="s-muted">A well for read-only content.</p></UiCard
      >
      <UiCard variant="outline"
        ><strong>Outline</strong>
        <p class="s-muted">A slot not filled yet.</p></UiCard
      >
      <UiCard variant="live" tag="Next up"
        ><strong>Live</strong>
        <p class="s-muted">The one thing to do next.</p></UiCard
      >
      <UiCard :tag="indexTag('topic', 3)" :to="{ hash: '#surfaces' }"
        ><strong>Link card</strong>
        <p class="s-muted">The whole plate is the target.</p></UiCard
      >
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-card-header-footer"
      label="Card · header and footer"
      layout="grid"
    >
      <UiCard padding="md">
        <template #header
          ><span class="s-label">{{ indexTag("lesson", 2) }} · Lesson</span
          ><span class="push" /><UiBadge tone="verdigris" icon="check">read</UiBadge></template
        >
        <p class="card-title">How narrowing follows control flow</p>
        <p class="s-muted">7 blocks · 12 min</p>
        <template #footer
          ><UiMastery :level="2" show="full" /><span class="push" /><UiButton
            size="sm"
            icon-right="arrow-right"
            >Open</UiButton
          ></template
        >
      </UiCard>
      <UiCard padding="none">
        <template #header><span class="s-label">Padding none</span></template>
        <UiProgress :value="40" label="Edge to edge" size="sm" />
        <p class="pad s-muted">For lists, tables and media.</p>
      </UiCard>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-section-heading"
      label="Section heading"
      note="A trace that ends in a pad"
      layout="stack"
    >
      <UiSectionHeading title="Lessons" :count="4" />
      <UiSectionHeading title="Prerequisites" :level="3"
        ><UiButton size="sm" variant="ghost" icon="plus">Add</UiButton></UiSectionHeading
      >
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-page-header-system"
      label="Page header · system voice"
      layout="block"
    >
      <UiPageHeader
        title="Reviews"
        kicker="4 due today"
        description="Topics come back on a schedule. A correct answer moves a Topic to a longer interval."
      >
        <template #actions
          ><UiButton variant="primary" icon="play">Start practice</UiButton></template
        >
      </UiPageHeader>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-focus-header"
      label="Focus header"
      note="The head of a page with one job: sign-in, onboarding, consent"
      layout="block"
    >
      <UiFocusHeader
        kicker="Step 2 of 2"
        title="Connect your AI agent"
        lead="Your agent can be Claude, ChatGPT or another AI assistant. It builds the Track and Lessons around your goals."
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-page-header-content"
      label="Page header · content voice"
      note="Titles written for the learner use the reading face"
      layout="block"
    >
      <UiPageHeader
        title="How narrowing follows control flow"
        :kicker="indexTag('topic', 3) + ' · ' + indexTag('lesson', 2) + ' · Lesson'"
        voice="content"
      >
        <template #meta
          ><UiMastery :level="2" show="full" /><UiBadge icon="clock">12 min</UiBadge></template
        >
        <template #actions><UiButton icon="track">Open track</UiButton></template>
      </UiPageHeader>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-page-header-clamped"
      label="Page header · clamped description"
      note="A description written by the learner or an agent is cut at three lines"
      layout="block"
    >
      <UiPageHeader
        :title="trackTitle"
        kicker="Track · 12 Topics"
        voice="content"
        :description="sampleDescriptionLong"
        clamp-description
      >
        <template #actions><UiButton icon="track">Open track</UiButton></template>
      </UiPageHeader>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-clamped-description"
      label="Clamped description"
      note="The control appears only when the text is longer than three lines"
      layout="grid"
    >
      <UiClampedDescription :text="sampleDescriptionShort" />
      <UiClampedDescription :text="sampleDescriptionLong" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-document"
      label="Document"
      note="A formal text. Every second-level heading becomes a numbered section with an anchor"
      layout="block"
    >
      <UiDocument v-bind="sampleDocument">
        <template #tools><UiLanguageSwitcher variant="inline" /></template>
      </UiDocument>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-empty-state" label="Empty state" layout="grid" flush>
      <UiEmptyState title="No tracks yet" icon="track">
        Connect your agent and ask it to build a Track for your goal.
        <template #actions
          ><UiButton variant="primary" icon="plug">Connect an agent</UiButton></template
        >
      </UiEmptyState>
      <UiEmptyState title="Nothing due today" icon="check" compact>
        Your next review is in 3 days.
      </UiEmptyState>
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.push {
  margin-left: auto;
}
.pad {
  padding: var(--s-4);
}
.card-title {
  font: 500 var(--s-text-xl) / 1.25 var(--s-font-read);
  letter-spacing: -0.01em;
}
</style>
