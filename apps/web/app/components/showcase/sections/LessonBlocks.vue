<script setup lang="ts">
import { useLessonBlockSamples } from "../lesson-block-samples";
const sample = useLessonBlockSamples();
const diff = computed(() => sample.value.diff);
const diagram = computed(() => sample.value.diagram);
const refactorView = ref<"split" | "unified">("split");
const listenerView = ref<"split" | "unified">("split");
const queryView = ref<"split" | "unified">("unified");
const proseView = ref<"split" | "unified">("split");
const narrowSplit = ref<"split" | "unified">("split");
const narrowUnified = ref<"split" | "unified">("unified");
</script>
<template>
  <ShowcaseSection id="comparisons-and-diagrams" title="Comparisons and diagrams">
    <ShowcaseSpecimen
      id="specimen-diff-split"
      label="Diff · before and after"
      note="Long code lines scroll inside each pane. Expand to compare at full viewport width"
      layout="stack"
      style="container: s-main / inline-size"
    >
      <UiLessonBlock :index="1" :block="{ type: 'comparison' }">
        <UiLessonComparison
          v-model:view="refactorView"
          language="typescript"
          v-bind="diff.refactor"
        />
      </UiLessonBlock>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-diff-verdict"
      label="Diff · bad and good"
      note="A cross and a check name the sides"
      layout="stack"
    >
      <UiLessonComparison
        v-model:view="listenerView"
        mode="bad-good"
        language="typescript"
        v-bind="diff.listener"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-diff-unified"
      label="Diff · unified, in the Block frame"
      note="Removed lines first, then added ones"
      layout="stack"
      style="container: s-main / inline-size"
    >
      <UiLessonBlock :index="4" :block="{ type: 'comparison' }">
        <UiLessonComparison v-model:view="queryView" language="sql" v-bind="diff.query" />
      </UiLessonBlock>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-text-pair"
      label="Comparison · parallel evidence"
      note="Two passages are equally weighted, with no additions or removals"
      layout="stack"
    >
      <UiLessonComparison language="text" v-bind="diff.pair" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-diff-prose"
      label="Diff · prose"
      note="An explicit revision compares lines in the reading voice"
      layout="stack"
    >
      <UiLessonComparison v-model:view="proseView" mode="before-after" v-bind="diff.prose" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-diff-narrow"
      label="Diff · narrow container"
      note="The split view stacks its sides"
      layout="row"
    >
      <div style="flex: 1 1 18rem; align-self: flex-start; min-width: 0; max-width: 23rem">
        <UiLessonComparison
          v-model:view="narrowSplit"
          language="typescript"
          :before="diff.refactor.before"
          :after="diff.refactor.after"
        />
      </div>
      <div style="flex: 1 1 18rem; align-self: flex-start; min-width: 0; max-width: 23rem">
        <UiLessonComparison
          v-model:view="narrowUnified"
          mode="bad-good"
          language="typescript"
          :before="diff.listener.before"
          :after="diff.listener.after"
        />
      </div>
    </ShowcaseSpecimen>

    <ShowcaseSpecimen
      id="specimen-diagram-lifecycle"
      label="Diagram · lifecycle, in the Block frame"
      note="A Mermaid state diagram with a caption and larger view"
      layout="stack"
      style="container: s-main / inline-size"
    >
      <UiLessonBlock :index="2" :block="{ type: 'diagram' }">
        <UiMermaidDiagram
          :title="diagram.lifecycle.title"
          :caption="diagram.lifecycle.description"
          :source="diagram.lifecycle.source"
        />
      </UiLessonBlock>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-diagram-flow"
      label="Diagram · architecture flow"
      note="Follow two requests to the same data layer"
      layout="stack"
    >
      <UiMermaidDiagram
        :title="diagram.flow.title"
        :caption="diagram.flow.description"
        :source="diagram.flow.source"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-diagram-states"
      label="Diagram · loading and failed"
      note="The caption describes the relationships if the drawing fails"
      layout="grid"
    >
      <UiLessonDiagram
        state="loading"
        :title="diagram.loading.title"
        :description="diagram.loading.description"
      />
      <UiLessonDiagram
        state="failed"
        :title="diagram.failed.title"
        :description="diagram.failed.description"
      />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
