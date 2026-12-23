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
  boardShapes,
  boardRoutes,
  type BoardItem,
  type BoardCameraRequest,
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
  cameraRequest?: BoardCameraRequest;
  stepping?: boolean;
  workspace?: boolean;
  initialViewport?: BoardPoint & { zoom: number };
}>();
const emit = defineEmits<{
  viewport: [view: BoardPoint & { zoom: number }];
  select: [id: string];
  move: [id: string, position: BoardPoint];
}>();
const store = shallowRef<VueFlowStore>();
const shapes = computed(() =>
  props.workspace ? boardShapes(props.nodes, props.edges) : undefined,
);
function sizeOf(id: string) {
  return shapes.value?.get(id) ?? boardFootprint;
}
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
    style: { width: sizeOf(item.id).width + "px", height: sizeOf(item.id).height + "px" },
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
      store.value?.nodes.value.map((n) => {
        const id = n.data.id as string;
        const shape = shapes.value?.get(id);
        const box = shape && {
          width: shape.width,
          height: shape.height,
          radius: shape.stop ? (shape.role === "decision" ? 44 : 30) : undefined,
        };
        return [id, { x: n.position.x, y: n.position.y, ...box }] as const;
      }),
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
function focusItem(event: FocusEvent, { position, id }: BoardItem) {
  const { width, height } = sizeOf(id);
  if (!(event.target instanceof Element) || !event.target.matches(":focus-visible")) return;
  const flow = store.value;
  if (!flow) return;
  const { x, y, zoom } = flow.viewport.value;
  const size = flow.dimensions.value;
  const left = x + position.x * zoom,
    top = y + position.y * zoom;
  if (
    left < 8 ||
    top < (props.workspace ? 86 : 8) ||
    left + width * zoom > size.width - 8 ||
    top + height * zoom > size.height - 64
  )
    void flow.setCenter(position.x + width / 2, position.y + height / 2, { zoom, duration: 0 });
}
function fit(initial = false) {
  const flow = store.value;
  const items = props.nodes;
  if (!flow || !items.length) return;
  const left = Math.min(...items.map((n) => n.position.x));
  const top = Math.min(...items.map((n) => n.position.y));
  const w = Math.max(...items.map((n) => n.position.x + sizeOf(n.id).width)) - left;
  const h = Math.max(...items.map((n) => n.position.y + sizeOf(n.id).height)) - top;
  const room = flow.dimensions.value;
  const small = room.width < 700;
  const pad = props.workspace ? (small ? 16 : 54) : 24;
  const clear = props.workspace ? (small ? 110 : 92) : 24;
  const usable = room.height - (props.workspace ? 0 : 56);
  const zoom = Math.max(
    initial ? (props.workspace ? (small ? 0.8 : 0.6) : 0.85) : 0.15,
    Math.min(1, (room.width - 2 * pad) / w, (usable - 2 * clear) / h),
  );
  const start = items[0]!.position;
  // Leave the outside turn and the offsets of stacked pages inside the view.
  const margin = props.workspace && props.edges.length && !small ? 14 * zoom : 0;
  void flow.setViewport(
    {
      x:
        w * zoom > room.width
          ? pad - start.x * zoom
          : (room.width - w * zoom) / 2 - left * zoom - margin,
      y:
        h * zoom > usable - clear * 2
          ? clear - start.y * zoom
          : (usable - h * zoom) / 2 - top * zoom - margin * 0.75,
      zoom,
    },
    { duration: 0 },
  );
}
// Only explicit step navigation changes the camera. Ordinary selections,
// remounts and document refreshes retain the local viewport.
watch(
  () => props.cameraRequest,
  (request) => {
    const flow = store.value;
    if (!flow || !request) return;
    const motion = {
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 360,
      // Interpolate the transform directly. This bounds zoom between the
      // endpoint scales even when the next step is far across the Board.
      interpolate: "linear" as const,
    };
    if (!("targetId" in request)) {
      if (request.restore) void flow.setViewport(request.restore, motion);
      else fit();
      return;
    }
    const link = props.edges.find((e) => e.id === request.targetId);
    const items = props.nodes.filter((n) =>
      link ? n.id === link.from || n.id === link.to : n.id === request.targetId,
    );
    if (!items.length) return;
    const left = Math.min(...items.map((n) => n.position.x));
    const top = Math.min(...items.map((n) => n.position.y));
    const width = Math.max(...items.map((n) => n.position.x + sizeOf(n.id).width)) - left;
    const height = Math.max(...items.map((n) => n.position.y + sizeOf(n.id).height)) - top;
    const room = flow.dimensions.value;
    const narrow = room.width <= 784;
    const topInset = narrow ? 114 : 90;
    const availableWidth = room.width - (narrow ? 32 : 96);
    const availableHeight = room.height - topInset - request.bottom;
    const zoom = Math.max(0.15, Math.min(1.24, availableWidth / width, availableHeight / height));
    void flow.setViewport(
      {
        x: room.width / 2 - (left + width / 2) * zoom,
        y:
          topInset +
          availableHeight -
          Math.min(20, Math.max(0, availableHeight - height * zoom) / 2) -
          (top + height) * zoom,
        zoom,
      },
      motion,
    );
  },
);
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
    :class="{ 'is-stepping': stepping }"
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
        :shape="shapes?.get(data.id)"
        :quiet="workspace && (stepping || path.size > 0) && !activeNodes.has(data.id)"
        :active="activeNodes.has(data.id)"
        :selected="selected === data.id"
        @select="emit('select', data.id)"
        @keydown="nudge($event, data)"
        @focus="focusItem($event, data)"
      />
      <Handle type="source" :position="Position.Right" />
    </template>
    <template #edge-link="{ data }">
      <UiBoardEdge
        v-if="routes.has(data.id)"
        :edge="data"
        :workspace="workspace"
        :start-stop="shapes?.get(data.from)?.stop"
        :destination="shapes?.get(data.to)?.role"
        :quiet="workspace && (stepping || path.size > 0) && !path.has(data.id)"
        :route="routes.get(data.id)!"
        :active="path.has(data.id)"
        :selected="selected === data.id"
        @select="emit('select', data.id)"
      />
    </template>
    <Panel position="bottom-left">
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
/* Let distant content fade before it crosses the floating controls. */
.s-root .s-board-scene.is-stepping .vue-flow__viewport {
  mask-image: linear-gradient(transparent 62px, black 86px);
}
.s-root .s-board-scene.is-stepping .is-quiet:not(.is-selected, :hover, :focus-visible) {
  opacity: 0.18;
}
@media (prefers-reduced-motion: no-preference) {
  .s-root .s-board-scene.is-stepping :is(.s-board-node, .s-board-edge) {
    transition: opacity 180ms var(--s-ease);
  }
}
</style>
