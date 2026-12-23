<script setup lang="ts">
definePageMeta({ middleware: "design" });
useHead({ title: "Design components" });
const sections = [
  { id: "actions", title: "Actions" },
  { id: "forms", title: "Forms" },
  { id: "status", title: "Status" },
  { id: "surfaces", title: "Surfaces" },
  { id: "feedback", title: "Feedback" },
  { id: "navigation", title: "Navigation" },
  { id: "data", title: "Data" },
  { id: "code", title: "Code and copy" },
  { id: "shell", title: "App shell and layouts" },
  { id: "board", title: "Track board" },
  { id: "lesson", title: "Lesson" },
  { id: "comparisons-and-diagrams", title: "Comparisons and diagrams" },
  { id: "grill", title: "Grill and review" },
  { id: "progress", title: "Progress" },
  { id: "analytics", title: "Author Analytics" },
  { id: "account", title: "Account and sign-in" },
  { id: "public", title: "Public pages" },
  { id: "story", title: "Story pages" },
  { id: "board-scene", title: "Board canvas" },
];
</script>
<template>
  <ShowcaseDocs :sections="sections">
    <header class="intro">
      <p class="s-label intro__kicker">Startodel design system · Components</p>
      <h1 class="s-title intro__title">Components</h1>
      <p class="intro__lead">
        Every primitive in every state. Switch the theme in the bar above. Resize the window: parts
        respond to the space they are given, not to the screen.
      </p>
    </header>

    <ShowcaseSectionsActions />
    <ShowcaseSectionsForms />
    <ShowcaseSectionsStatus />
    <ShowcaseSectionsSurfaces />
    <ShowcaseSectionsFeedback />
    <ShowcaseSectionsNavigation />
    <ShowcaseSectionsData />
    <ShowcaseSectionsCode />
    <ShowcaseSectionsShell />
    <ShowcaseSectionsBoard />
    <ShowcaseSectionsLesson />
    <ShowcaseSectionsLessonBlocks />
    <ShowcaseSectionsGrill />
    <ShowcaseSectionsProgress />
    <ShowcaseSectionsAnalytics />
    <ShowcaseSectionsAccount />
    <ShowcaseSectionsPublic />
    <ShowcaseSectionsStory />
    <ShowcaseSectionsBoardScene />
  </ShowcaseDocs>
</template>
<style scoped>
.intro {
  display: grid;
  gap: var(--s-3);
}
.intro__kicker {
  color: var(--s-stone);
}
.intro__title {
  font-size: var(--s-text-4xl);
}
.intro__lead {
  max-width: 64ch;
  font-size: var(--s-text-lg);
  color: var(--s-muted);
}
</style>
