<script setup lang="ts">
import type { BoardVisual } from "@startodel/core";
import type { BoardItem, BoardLink } from "../../../ui-types/board-scene";

const measures: BoardVisual[] = [
  {
    type: "measure",
    variant: "fact",
    label: "Battery life",
    value: 60,
    unit: "days",
    context: "One reading per hour.",
  },
  {
    type: "measure",
    variant: "pair",
    items: [
      { label: "Speedup", value: 4, unit: "×", context: "12 seconds to 3 seconds." },
      { label: "File size", value: -75, unit: "%", context: "8 MB to 2 MB." },
    ],
  },
  {
    type: "measure",
    variant: "bars",
    unit: "ms",
    items: [
      { label: "Network", value: 44 },
      { label: "Server", value: 38 },
      { label: "Browser", value: 18 },
    ],
  },
];

const scales: BoardVisual[] = [
  {
    type: "measure",
    variant: "share",
    total: 100,
    unit: "min",
    items: [
      { label: "Writing", value: 60 },
      { label: "Research", value: 25 },
      { label: "Break", value: 15 },
    ],
  },
  {
    type: "measure",
    variant: "range",
    min: 14,
    max: 34,
    band: { min: 18, max: 30 },
    marker: 22,
    unit: "°C",
  },
];
const accents: BoardVisual[] = [
  {
    type: "accent",
    variant: "callout",
    intent: "takeaway",
    text: "A correct answer can be a lucky guess.",
  },
  {
    type: "accent",
    variant: "checklist",
    items: [
      { label: "Facts checked", status: "met" },
      { label: "Copy proofread", status: "met" },
      { label: "Illustration ready", status: "unmet" },
      { label: "Caption reviewed", status: "unknown" },
    ],
  },
];
const comparisons: BoardVisual[] = [
  {
    type: "compare",
    variant: "before-after",
    before: "Send a copy with each edit.",
    after: "Share one link to the latest draft.",
  },
  {
    type: "compare",
    variant: "options",
    items: [
      { label: "Array", text: "Keep items in order." },
      { label: "Map", text: "Look up a value by key." },
      { label: "Set", text: "Keep unique values." },
    ],
  },
  {
    type: "compare",
    variant: "tradeoff",
    benefit: "A local cache can save a request.",
    limitation: "Its copy can go stale.",
  },
];
const grids: BoardVisual[] = [
  {
    type: "tabular",
    variant: "matrix",
    heading: "Need",
    columns: ["Courier", "Locker"],
    rows: [
      { label: "Home delivery", cells: [{ text: "Yes", tone: "positive" }, { text: "No" }] },
      { label: "Pick up later", cells: [{ text: "No" }, { text: "Within 24 h", tone: "caution" }] },
    ],
  },
  {
    type: "tabular",
    variant: "table",
    heading: "File",
    columns: [
      { label: "Original", unit: "MB" },
      { label: "Archive", unit: "MB" },
    ],
    rows: [
      { label: "Map", values: [8, 2] },
      { label: "Photo", values: [6, 5.5] },
      { label: "Notes", values: [2, 0.25] },
    ],
  },
  {
    type: "tabular",
    variant: "key-value",
    items: [
      { label: "Status", text: "200 OK" },
      { label: "Content type", text: "application/json" },
      { label: "Body", text: '{"ok":true}' },
    ],
  },
];

const sequences: BoardVisual[] = [
  {
    type: "sequence",
    variant: "steps",
    items: [
      { label: "Draft", text: "Write the text." },
      { label: "Review", text: "Check the facts." },
      { label: "Publish", text: "Share the link." },
    ],
  },
  {
    type: "sequence",
    variant: "timeline",
    spacing: "ordinal",
    events: [
      { at: "10:00", label: "Doors open" },
      { at: "12:00", label: "Guided tour" },
      { at: "18:00", label: "Closing time" },
    ],
  },
];
const relations: BoardVisual[] = [
  {
    type: "relation",
    variant: "decision",
    question: "Is it in stock?",
    branches: [
      { label: "Yes", text: "Reserve the item." },
      { label: "No", text: "Offer a restock alert." },
    ],
  },
  {
    type: "relation",
    variant: "pipeline",
    input: "8 MB photo",
    change: "Compress",
    output: "2 MB file",
  },
  {
    type: "relation",
    variant: "group",
    category: "Drawing kit",
    members: ["Paper", "Brush", "Paint"],
  },
  { type: "relation", variant: "hierarchy", parent: "Project", children: ["Documents", "Media"] },
];

const screens = [
  {
    screen: "board-list",
    component: "UiBoardList",
    note: "Create a Board or open a private draft.",
  },
  {
    screen: "board-workspace",
    component: "UiBoardWorkspace",
    note: "Follow connections and move cards on a Board.",
  },
];
const nodes = ref<BoardItem[]>([
  {
    id: "goal",
    position: { x: 24, y: 24 },
    kind: "question",
    content: {
      label: "Explain a request",
      explanation: "Which behavior should the learner be able to explain?",
      evidence: { kind: "editorial" },
    },
  },
  {
    id: "commit",
    position: { x: 316, y: 24 },
    kind: "source",
    content: {
      label: "Pin a revision",
      explanation: "Read the handler and its test at the same revision.",
      evidence: { kind: "instruction" },
    },
  },
  {
    id: "trace",
    position: { x: 608, y: 24 },
    kind: "finding",
    content: {
      label: "Follow a request",
      explanation: "The handler checks the session before reading a Lesson.",
      evidence: { kind: "observation" },
    },
  },
  {
    id: "test",
    position: { x: 608, y: 188 },
    kind: "decision",
    content: {
      label: "Check the test",
      explanation: "What happens when another Owner requests the Lesson?",
      evidence: { kind: "instruction" },
    },
  },
  {
    id: "plan",
    position: { x: 316, y: 188 },
    kind: "step",
    content: {
      label: "Plan the Lessons",
      explanation: "Pair each objective with a worked example.",
      evidence: { kind: "instruction" },
    },
  },
]);
const edges = ref<BoardLink[]>([
  {
    id: "scope",
    from: "goal",
    to: "commit",
    kind: "sequence",
    content: {
      label: "Scope the search",
      explanation: "The task determines which version to read.",
      evidence: { kind: "editorial" },
    },
  },
  {
    id: "release",
    from: "goal",
    to: "commit",
    kind: "conditional",
    content: {
      label: "Check a release",
      explanation: "If the question names a release, follow its tag to the commit.",
      evidence: { kind: "instruction" },
    },
  },
  {
    id: "update",
    from: "commit",
    to: "goal",
    kind: "repair",
    content: {
      label: "Correct the question",
      explanation: "If this revision predates the handler, ask which version the learner saw.",
      evidence: { kind: "editorial" },
    },
  },
  {
    id: "read",
    from: "commit",
    to: "trace",
    kind: "sequence",
    content: {
      label: "Read the pinned code",
      explanation: "Follow the actual request through the handler.",
      evidence: { kind: "instruction" },
    },
  },
  {
    id: "verify",
    from: "trace",
    to: "test",
    kind: "sequence",
    content: {
      label: "Verify the boundary",
      explanation: "The test covers a second Owner.",
      evidence: { kind: "observation" },
    },
  },
  {
    id: "revise",
    from: "test",
    to: "plan",
    kind: "repair",
    content: {
      label: "Revise the plan",
      explanation: "Include the case that exposed the gap.",
      evidence: { kind: "editorial" },
    },
  },
  {
    id: "outline",
    from: "commit",
    to: "plan",
    kind: "parallel",
    content: {
      label: "Draft in parallel",
      explanation: "The outline can develop as the trace is checked.",
      evidence: { kind: "editorial" },
    },
  },
]);
const selected = ref("goal");
const detail = computed(
  () => [...nodes.value, ...edges.value].find((entry) => entry.id === selected.value)?.content,
);
function move(id: string, position: BoardItem["position"]) {
  const node = nodes.value.find((item) => item.id === id);
  if (node) node.position = position;
}
const added = ref(false);
function add() {
  added.value = true;
  nodes.value.push({
    id: "result",
    position: { x: 316, y: 352 },
    kind: "outcome",
    content: {
      label: "Explain access",
      explanation: "The learner can now explain why access is denied.",
      evidence: { kind: "editorial" },
    },
  });
  edges.value.push({
    id: "finish",
    from: "plan",
    to: "result",
    kind: "sequence",
    content: {
      label: "Check the explanation",
      explanation: "Ask the learner to justify the result.",
      evidence: { kind: "editorial" },
    },
  });
  nodes.value.push({
    id: "note",
    position: { x: 24, y: 188 },
    kind: "note",
    content: {
      label: "Try another Owner",
      explanation: "Which part of the explanation changes?",
      evidence: { kind: "editorial" },
    },
  });
  edges.value.push({
    id: "question",
    from: "plan",
    to: "note",
    kind: "conditional",
    content: {
      label: "Try a variation",
      explanation: "A second case is useful for the discussion.",
      evidence: { kind: "editorial" },
    },
  });
}
</script>
<template>
  <ShowcaseSection id="board-scene" :screens="screens" title="Board canvas" :index="17">
    <template #lead
      >Follow an explanation across sources, a decision and a return path. Select a shape or a line
      to read its explanation. Drag a shape or focus it and press Shift with an arrow key.</template
    >
    <ShowcaseSpecimen
      id="specimen-board-scene"
      label="UiBoardCanvas · UiBoardNode · UiBoardEdge"
      note="The active path stays in place when a branch arrives."
      layout="stack"
    >
      <div>
        <UiButton icon="plus" :disabled="added" @click="add">Add branch</UiButton>
      </div>
      <UiBoardCanvas
        label="From a request to a Lesson"
        :nodes="nodes"
        :edges="edges"
        :selected="selected"
        :active-path="['scope', 'read', 'verify']"
        @move="move"
        @select="selected = $event"
      />
      <UiNotice
        v-if="detail"
        :title="detail.label"
        :icon="
          detail.evidence.kind === 'instruction'
            ? 'lesson'
            : detail.evidence.kind === 'observation'
              ? 'code'
              : 'exercise'
        "
        >{{ detail.explanation }}</UiNotice
      >
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-board-measures"
      label="UiBoardVisual · fact, pair and ranked bars"
      note="Illustrative data. The longest stage is a place to investigate, with no guarantee of savings."
      layout="stack"
    >
      <UiBoardDetails
        v-for="example in measures"
        :key="example.variant"
        focused
        :blocks="[example]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-board-scales"
      label="UiBoardScale · share and range"
      note="Two examples. A writing session split by activity and a sensor reading on a temperature scale."
      layout="stack"
    >
      <UiBoardDetails
        v-for="example in scales"
        :key="example.variant"
        focused
        :blocks="[example]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-board-accents"
      label="UiBoardVisual · callout and checklist"
      note="A teaching takeaway and an editorial status snapshot."
      layout="stack"
    >
      <UiBoardDetails
        v-for="example in accents"
        :key="example.variant"
        focused
        :blocks="[example]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-board-compare"
      label="UiBoardVisual · change, options and tradeoff"
      note="Follow one revision, choose a data structure or weigh a cache against its cost."
      layout="stack"
    >
      <UiBoardDetails
        v-for="example in comparisons"
        :key="example.variant"
        focused
        :blocks="[example]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-board-tabular"
      label="UiBoardVisual · matrix, table and key/value"
      note="Illustrative delivery rules, file sizes and one HTTP response."
      layout="stack"
    >
      <UiBoardDetails v-for="example in grids" :key="example.variant" focused :blocks="[example]" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-board-sequence"
      label="UiBoardVisual · steps and timeline"
      note="A publishing sequence and an example schedule. The timeline shows event order only."
      layout="stack"
    >
      <UiBoardDetails
        v-for="example in sequences"
        :key="example.variant"
        focused
        :blocks="[example]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-board-relation"
      label="UiBoardVisual · decision, pipeline, group and hierarchy"
      note="A stock check, one illustrative compression result, a set of peers and a folder tree."
      layout="stack"
    >
      <UiBoardDetails
        v-for="example in relations"
        :key="example.variant"
        focused
        :blocks="[example]"
      />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
