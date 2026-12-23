<script setup lang="ts">
import {
  Handle,
  Panel,
  Position,
  VueFlow,
  type VueFlowStore,
  type NodeDragEvent,
} from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
import {
  boardFootprint,
  boardRoutes,
  type BoardItem,
  type BoardLink,
  displayContent,
  type BoardPoint,
} from "../../ui-types/board-scene";

const props = defineProps<{
  label: string;
  nodes: readonly BoardItem[];
  edges: readonly BoardLink[];
  selected?: string;
  activePath?: readonly string[];
  readonly?: boolean;
  clean?: boolean;
  initialViewport?: BoardPoint & { zoom: number };
}>();
const emit = defineEmits<{
  viewport: [view: BoardPoint & { zoom: number }];
  select: [id: string];
  move: [id: string, position: BoardPoint];
}>();
const store = shallowRef<VueFlowStore>();
const { width, height } = boardFootprint;
const nodes = computed(() =>
  props.nodes.map((item) => ({
    id: "item-" + item.id,
    type: "item",
    position: { x: item.position.x, y: item.position.y },
    data: {
      id: item.id,
      kind: item.kind,
      position: { x: item.position.x, y: item.position.y },
      content: displayContent(item.content),
    },
    style: { width: width + "px", height: height + "px" },
  })),
);
const edges = computed(() =>
  props.edges.map((link) => ({
    id: "link-" + link.id,
    type: "link",
    source: "item-" + link.from,
    target: "item-" + link.to,
    data: {
      id: link.id,
      kind: link.kind,
      from: link.from,
      to: link.to,
      content: displayContent(link.content),
    },
  })),
);
const path = computed(() => new Set(props.activePath));
const activeNodes = computed(
  () => new Set(props.edges.filter((e) => path.value.has(e.id)).flatMap((e) => [e.from, e.to])),
);
// Read the live drag positions. Never write a viewport or transient position into the document.
const positions = computed(
  () =>
    new Map(
      store.value?.nodes.value.map((n) => [
        n.data.id as string,
        { x: n.position.x, y: n.position.y },
      ]),
    ),
);
const routes = computed(() => boardRoutes(props.edges, positions.value));
function release({ node }: NodeDragEvent) {
  if (!props.readonly)
    emit("move", node.data.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) });
}
function nudge(event: KeyboardEvent, item: BoardItem) {
  if (props.readonly || !event.shiftKey) return;
  const step: Record<string, number[]> = {
    ArrowUp: [0, -8],
    ArrowDown: [0, 8],
    ArrowRight: [8, 0],
    ArrowLeft: [-8, 0],
  };
  const delta = step[event.key];
  if (!delta) return;
  event.preventDefault();
  event.stopPropagation();
  emit("move", item.id, { x: item.position.x + delta[0]!, y: item.position.y + delta[1]! });
}
function focusItem(event: FocusEvent, position: BoardPoint) {
  if (!(event.target instanceof Element) || !event.target.matches(":focus-visible")) return;
  const flow = store.value;
  if (!flow) return;
  const { x, y, zoom } = flow.viewport.value;
  const size = flow.dimensions.value;
  const left = x + position.x * zoom,
    top = y + position.y * zoom;
  if (
    left < 8 ||
    top < 8 ||
    left + width * zoom > size.width - 8 ||
    top + height * zoom > size.height - 64
  )
    void flow.setCenter(position.x + width / 2, position.y + height / 2, { zoom, duration: 0 });
}
function fit(initial = false) {
  const flow = store.value;
  const points = nodes.value.map((n) => n.position);
  if (!flow || !points.length) return;
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const w = Math.max(...xs) - left + width,
    h = Math.max(...ys) - top + height;
  const room = flow.dimensions.value,
    usable = room.height - (props.clean ? 0 : 56);
  const zoom = Math.max(
    initial ? 0.85 : 0.15,
    Math.min(1, (room.width - 48) / w, (usable - 48) / h),
  );
  const start = points[0]!;
  void flow.setViewport(
    {
      x: w * zoom > room.width ? 24 - start.x * zoom : (room.width - w * zoom) / 2 - left * zoom,
      y: h * zoom > usable ? 24 - start.y * zoom : (usable - h * zoom) / 2 - top * zoom,
      zoom,
    },
    { duration: 0 },
  );
}
const populated = computed(() => !!props.nodes.length);
let placed = false;
watch(
  [store, populated],
  ([flow, hasItems]) => {
    if (!flow || !hasItems || placed) return;
    placed = true;
    if (props.initialViewport) void flow.setViewport(props.initialViewport, { duration: 0 });
    else fit(true);
  },
  { flush: "post" },
);
const zoom = computed(() => Math.round((store.value?.viewport.value.zoom ?? 1) * 100));
</script>
<template>
  <VueFlow
    class="s-board-scene s-grid"
    :aria-label="label"
    :nodes="nodes"
    :edges="edges"
    :nodes-draggable="!readonly"
    :nodes-connectable="false"
    :nodes-focusable="false"
    :edges-focusable="false"
    :elements-selectable="false"
    :delete-key-code="null"
    :node-drag-threshold="4"
    :zoom-on-double-click="false"
    :min-zoom="0.15"
    :max-zoom="3"
    @pane-ready="store = $event"
    @viewport-change="placed && emit('viewport', $event)"
    @node-drag-stop="release"
  >
    <template #node-item="{ data }">
      <Handle type="target" :position="Position.Left" />
      <UiBoardNode
        :item="data"
        :active="activeNodes.has(data.id)"
        :selected="selected === data.id"
        @select="emit('select', data.id)"
        @keydown="nudge($event, data)"
        @focus="focusItem($event, data.position)"
      />
      <Handle type="source" :position="Position.Right" />
    </template>
    <template #edge-link="{ data }">
      <UiBoardEdge
        v-if="routes.has(data.id)"
        :edge="data"
        :route="routes.get(data.id)!"
        :active="path.has(data.id)"
        :selected="selected === data.id"
        @select="emit('select', data.id)"
      />
    </template>
    <Panel v-if="!clean" position="bottom-left">
      <UiZoomControls
        :zoom="zoom"
        :fit-label="$t('board.fit')"
        @zoom-out="store?.zoomOut({ duration: 0 })"
        @zoom-in="store?.zoomIn({ duration: 0 })"
        @fit="fit()"
      />
    </Panel>
  </VueFlow>
</template>
<style>
.s-root .s-board-scene {
  --s-board-title: var(--s-text-xl);
  width: 100%;
  height: 100%;
  min-height: 25rem;
  background-color: var(--s-surface);
  background-image: radial-gradient(
    color-mix(in srgb, var(--s-grid) 58%, transparent) 1px,
    transparent 1.2px
  );
  background-size: var(--s-6) var(--s-6);
  border-radius: var(--s-radius-lg);
}
.s-root .s-board-scene .vue-flow__handle {
  opacity: 0;
  pointer-events: none;
}
.s-root .s-board-scene .vue-flow__edge {
  pointer-events: none;
}
</style>
