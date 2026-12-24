<script setup lang="ts">
import { sampleUser, screenPath } from "../sample";
import type { BoardScene, BoardView, BoardDraft } from "../../../ui-types/board-workspace";
import type { BoardResize } from "../../../ui-types/board-resize";
import type { BoardPoint } from "../../../ui-types/board-scene";
const scene = ref<BoardScene>({
  id: "example",
  name: "How does a request reach a Lesson?",
  revision: 1,
  nodes: [
    {
      id: "request",
      kind: "question",
      position: { x: 0, y: 0 },
      content: {
        label: "Who is asking?",
        explanation: "Follow the Session cookie.",
        evidence: { kind: "editorial" },
      },
    },
    {
      id: "session",
      kind: "source",
      hasNote: true,
      position: { x: 310, y: 0 },
      content: {
        label: "Read the Session",
        explanation: "Bind each query to its Owner.",
        evidence: { kind: "editorial" },
      },
    },
    {
      id: "lesson",
      kind: "outcome",
      position: { x: 310, y: 180 },
      content: {
        label: "Return the Lesson",
        explanation: "Return only the requested content.",
        evidence: { kind: "editorial" },
      },
    },
  ],
  edges: [
    {
      id: "lookup",
      from: "request",
      to: "session",
      kind: "sequence",
      content: {
        label: "Authenticate",
        explanation: "Find the signed-in User.",
        details: [
          { type: "paragraph", text: "The Session identifies the Owner of a private Lesson." },
          {
            type: "list",
            ordered: true,
            items: ["Read the Session.", "Scope the query to its Owner."],
          },
          { type: "code", language: "ts", text: "const data = userData(event)" },
        ],
        evidence: { kind: "editorial" },
      },
    },
    {
      id: "read",
      from: "session",
      to: "lesson",
      kind: "conditional",
      content: {
        label: "Check access",
        explanation: "Only the Owner can open a private Lesson.",
        evidence: { kind: "editorial" },
      },
    },
  ],
  steps: [{ id: "first", targetId: "lookup", label: "Find the User" }],
});
const view = ref<BoardView>({});
const draft = ref<BoardDraft>();
const details = ref(false);
watch([() => view.value.selected, () => view.value.focus?.stepId], () => {
  details.value = false;
});
function save() {
  const d = draft.value;
  if (d?.kind === "rename") scene.value.name = d.name;
  if (d?.kind === "node") {
    const node = scene.value.nodes.find((n) => n.id === d.id);
    const content = { label: d.label, explanation: d.explanation };
    if (node) {
      node.kind = d.role;
      Object.assign(node.content, content);
    } else
      scene.value.nodes.push({
        id: crypto.randomUUID(),
        position: d.position,
        kind: d.role,
        content: { ...content, evidence: { kind: "editorial" } },
      });
  }
  draft.value = undefined;
}
function resize(result?: BoardResize) {
  if (!result) return;
  const node = scene.value.nodes.find((n) => n.id === result.id)!;
  node.position = result.position;
  node.size = result.size;
}
function move(id: string, position: BoardPoint) {
  scene.value.nodes.find((n) => n.id === id)!.position = position;
}
const { push } = useToast();
</script>
<template>
  <UiBoardWorkspace
    v-model:view="view"
    v-model:draft="draft"
    :sample-path="screenPath('board-list')"
    :scene="scene"
    :user="sampleUser"
    :sharing="{
      busy: false,
      links: {
        items: [],
        accepted: false,
        preview: {
          revision: 1,
          review: 'sample',
          snapshot: {
            v: 1,
            name: scene.name,
            nodes: scene.nodes,
            edges: scene.edges,
            steps: scene.steps,
          },
        },
      },
    }"
    @share="(action) => action && push({ title: $t('boards.links'), text: $t('showcase.mock') })"
    :before-switch="async () => true"
    status="saved"
    :details="details ? { presenterNote: 'Try another Owner.' } : undefined"
    @move="move"
    @resize="resize"
    @edit="draft = $event"
    @cancel="draft = undefined"
    @save="save"
    @inspect="details = !details"
    @logout="push({ title: $t('showcase.signedOut'), text: $t('showcase.mock') })"
  />
</template>
