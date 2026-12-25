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
import { boardCaptions, captionMetrics, type BoardCaption } from "../../ui-types/board-captions";
import { boardMark } from "../../ui-types/board-ports";
import { boardFitScale, boardWorkspacePadding } from "@startodel/core";
import {
  resizeCard,
  resizeHandles,
  type BoardResize,
  type ResizeHandle,
} from "../../ui-types/board-resize";
import {
  boardFootprint,
  boardExpandedFootprint,
  boardShapes,
  boardRoutes,
  boardBounds,
  type BoardItem,
  type BoardCameraRequest,
  type BoardLink,
  type BoardRoute,
  displayContent,
  type BoardPoint,
} from "../../ui-types/board-scene";

const props = defineProps<{
  label: string;
  nodes: readonly BoardItem[];
  edges: readonly BoardLink[];
  selected?: string;
  editing?: string;
  activePath?: readonly string[];
  readonly?: boolean;
  fitOverview?: boolean;
  cameraRequest?: BoardCameraRequest;
  stepping?: boolean;
  workspace?: boolean;
  initialViewport?: BoardPoint & { zoom: number };
}>();
const emit = defineEmits<{
  viewport: [view: BoardPoint & { zoom: number }];
  select: [id: string];
  paneClick: [screen: BoardPoint, world: BoardPoint];
  edit: [id: string];
  dragStart: [];
  resize: [result?: BoardResize];
  move: [id: string, position: BoardPoint];
}>();
const store = shallowRef<VueFlowStore>();
function ready(flow: VueFlowStore) {
  // zoomOnDoubleClick filters mouse events only. D3 otherwise consumes
  // a quick second tap at the same position after the picker was dismissed.
  if (props.workspace) flow.d3Zoom.value?.tapDistance(0);
  store.value = flow;
}
// Pointer previews live in world coordinates. They never enter the saved view or an edit draft.
const preview = shallowRef<BoardResize>();
const cards = computed(() => {
  const box = preview.value;
  return box
    ? props.nodes.map((item) => (item.id === box.id ? { ...item, ...box } : item))
    : props.nodes;
});
const shapes = computed(() =>
  props.workspace ? boardShapes(cards.value, props.edges) : undefined,
);
// Vue Flow measures the wrapped height in world units. Use the same box for
// routes and framing, with the reserved footprint until the first measurement.
function sizeOf(id: string) {
  if (props.editing === id) return boardExpandedFootprint;
  const shape = shapes.value?.get(id);
  if (!shape) return boardFootprint;
  if (shape.manual) return shape;
  const measured = store.value?.findNode("item-" + id)?.dimensions;
  return { width: shape.width, height: measured?.height || shape.height };
}
// Use the live transform, including pans on a still-empty Board.
function screenPoint(screen: BoardPoint) {
  return store.value?.screenToFlowCoordinate(screen);
}
defineExpose({ sizeOf, screenPoint });

// Releasing a cancelled resize over empty canvas also produces a pane
// click. Accept only presses that began on the pane and never moved it.
let panePressed = false;
function beginPane(event: PointerEvent) {
  panePressed =
    event.isPrimary && event.target instanceof Element && event.target.matches(".vue-flow__pane");
}
function paneClick(event: MouseEvent) {
  if (!panePressed || props.editing || event.button !== 0) return;
  panePressed = false;
  const screen = { x: event.clientX, y: event.clientY };
  const world = screenPoint(screen);
  if (world) emit("paneClick", screen, world);
}
const nodes = computed(() =>
  cards.value.map((item) => ({
    id: "item-" + item.id,
    type: "item",
    zIndex: props.editing === item.id ? 10 : 0,
    position: { x: item.position.x, y: item.position.y },
    data: {
      id: item.id,
      kind: item.kind,
      size: item.size,
      position: { x: item.position.x, y: item.position.y },
      content: displayContent(item.content),
    },
    style: {
      width:
        (props.editing === item.id
          ? boardExpandedFootprint
          : (shapes.value?.get(item.id) ?? boardFootprint)
        ).width + "px",
      height:
        props.editing === item.id
          ? boardExpandedFootprint.height + "px"
          : props.workspace
            ? item.size
              ? item.size.height + "px"
              : "auto"
            : boardFootprint.height + "px",
    },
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
        const box = props.workspace ? sizeOf(id) : undefined;
        return [
          id,
          { x: n.position.x, y: n.position.y, ...box, role: shapes.value?.get(id)?.role },
        ] as const;
      }),
    ),
);
const routes = computed<Map<string, BoardRoute>>((previous) =>
  boardRoutes(props.edges, positions.value, previous),
);

// Use the same 13px mono face as BoardEdge. One detached context measures
// unique labels, and a completed font load invalidates fallback widths.
const metrics = shallowRef<ReturnType<typeof captionMetrics>>();
watchEffect(
  (cleanup) => {
    const scene = store.value?.vueFlowRef.value;
    if (!props.workspace || !scene) return;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    const font = getComputedStyle(scene).getPropertyValue("--s-board-caption-font");
    const refresh = () => {
      context.font = font;
      metrics.value = captionMetrics((text) => context.measureText(text).width);
    };
    refresh();
    document.fonts.addEventListener("loadingdone", refresh);
    document.fonts.addEventListener("loadingerror", refresh);
    cleanup(() => {
      metrics.value = undefined;
      document.fonts.removeEventListener("loadingdone", refresh);
      document.fonts.removeEventListener("loadingerror", refresh);
    });
  },
  { flush: "sync" },
);
const captions = computed<Map<string, BoardCaption>>((previous) =>
  metrics.value
    ? boardCaptions(props.edges, positions.value, routes.value, metrics.value, previous)
    : new Map(),
);

const marks = computed<Map<string, BoardPoint | null>>((previous) => {
  const result = new Map<string, BoardPoint | null>();
  if (props.workspace) {
    for (const [id, box] of positions.value) {
      const mark = boardMark(box, routes.value, captions.value);
      const old = previous?.get(id);
      result.set(id, mark && old && old.x === mark.x && old.y === mark.y ? old : mark);
    }
  }
  return result;
});

let gesture:
  | {
      start: BoardResize;
      handle: ResizeHandle;
      pointerId: number;
      target: Element;
      x: number;
      y: number;
      zoom: number;
    }
  | undefined;
function beginResize(event: PointerEvent, item: BoardItem, handle: ResizeHandle) {
  if (gesture || props.readonly || !event.isPrimary || event.button !== 0 || !store.value) return;
  const target = event.currentTarget as Element;
  target.setPointerCapture(event.pointerId);
  const { width, height } = sizeOf(item.id);
  gesture = {
    start: { id: item.id, size: { width, height }, position: item.position },
    handle,
    target,
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    zoom: store.value.viewport.value.zoom,
  };
  emit("dragStart");
  window.addEventListener("blur", cancelResize);
  window.addEventListener("keydown", cancelKey, true);
}
function stretch(event: PointerEvent) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const { start, handle, x, y, zoom } = gesture;
  const next = resizeCard(start, handle, {
    x: (event.clientX - x) / zoom,
    y: (event.clientY - y) / zoom,
  });
  preview.value =
    next.size.width !== start.size.width || next.size.height !== start.size.height
      ? next
      : undefined;
}
function finishResize(event: PointerEvent) {
  if (event.pointerId !== gesture?.pointerId) return;
  stretch(event);
  endResize(preview.value);
}
function cancelKey(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  cancelResize();
}
function cancelResize() {
  endResize();
}
function endResize(result?: BoardResize) {
  if (!gesture) return;
  const { target, pointerId } = gesture;
  gesture = undefined;
  window.removeEventListener("blur", cancelResize);
  window.removeEventListener("keydown", cancelKey, true);
  if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
  preview.value = undefined;
  emit("resize", result);
}
watch([() => props.selected, () => props.readonly, () => props.stepping], cancelResize);
onBeforeUnmount(cancelResize);
function release({ node }: NodeDragEvent) {
  if (props.readonly) return;
  // A card held at the viewport edge can pan the map during its drag.
  if (store.value) emit("viewport", store.value.getViewport());
  emit("move", node.data.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) });
}
function nudge(event: KeyboardEvent, item: BoardItem) {
  if (props.readonly) return;
  if (event.key === "F2") {
    event.preventDefault();
    emit("edit", item.id);
    return;
  }
  if (!event.shiftKey || event.altKey) return;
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
// Vue Flow emits viewport-change-end only for direct gestures. For
// programmatic transitions remember the destination, never a tween frame.
function setCamera(
  flow: VueFlowStore,
  target: BoardPoint & { zoom: number },
  motion: { duration: number; interpolate?: "linear" },
) {
  emit("viewport", target);
  void flow.setViewport(target, motion);
}
function changeZoom(direction: "zoomIn" | "zoomOut") {
  const flow = store.value;
  if (!flow) return;
  void flow[direction]({ duration: 0 });
  emit("viewport", flow.getViewport());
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
  ) {
    void flow.setCenter(position.x + width / 2, position.y + height / 2, { zoom, duration: 0 });
    emit("viewport", flow.getViewport());
  }
}
function fit(initial = false) {
  const flow = store.value;
  const items = props.nodes;
  if (!flow || !items.length) return;
  const {
    x: left,
    y: top,
    width: w,
    height: h,
  } = boardBounds(
    [
      ...items.map((n) => ({ ...n.position, ...sizeOf(n.id) })),
      ...(initial ? [] : captions.value.values()),
    ],
    initial ? [] : routes.value.values(),
  );
  const room = flow.dimensions.value;
  const small = room.width < 700;
  const { pad, clear: inset } = props.workspace
    ? boardWorkspacePadding(room.width)
    : { pad: 24, clear: 24 };
  const clear = props.fitOverview ? 64 : inset;
  const usable = room.height - (props.workspace ? 0 : 56);
  const zoom = Math.max(
    initial ? (props.workspace ? (small ? 0.8 : 0.6) : 0.85) : 0,
    boardFitScale({ width: room.width, height: usable }, { width: w, height: h }, { pad, clear }),
  );
  const start = items[0]!.position;
  // Leave the outside turn and the offsets of stacked pages inside the view.
  const margin = props.workspace && props.edges.length && !small ? 14 * zoom : 0;
  setCamera(
    flow,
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
// A step frames its target in the space beside or above the explanation.
// The caller can also reveal an inspected target or restore the overview.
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
      if (request.restore) setCamera(flow, request.restore, motion);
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
    const availableWidth = room.width - request.left - request.right - 32;
    const availableHeight = room.height - topInset - request.bottom;
    // Use the room left by the actual explanation. Keep nearby links in
    // view even when a large screen could zoom much further into one card.
    const limit = Math.min(1.7, Math.max(1.24, availableWidth / 320));
    const zoom = Math.max(0.15, Math.min(limit, availableWidth / width, availableHeight / height));
    setCamera(
      flow,
      {
        x: (room.width + request.left - request.right) / 2 - (left + width / 2) * zoom,
        y: topInset + availableHeight / 2 - (top + height / 2) * zoom,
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
    else fit(!props.fitOverview);
  },
  { flush: "post" },
);
// Reveal just the editor at reading scale. Keep the saved overview and all world positions intact.
watch(
  [store, () => props.editing],
  ([flow, id], _before, cleanup) => {
    if (!flow || !id) return;
    const item = props.nodes.find((n) => n.id === id);
    if (!item) return;
    const { x, y } = item.position;
    const viewport = window.visualViewport;
    function reveal() {
      if (!flow || !id) return;
      const room = flow.dimensions.value;
      const { width, height } = sizeOf(id);
      const top = (viewport?.offsetTop ?? 0) + (room.width <= 784 ? 110 : 84);
      const bottom =
        (viewport?.offsetTop ?? 0) + Math.min(room.height, viewport?.height ?? room.height) - 74;
      const camera = flow.getViewport();
      const zoom = Math.max(1, Math.min(1.2, camera.zoom, (room.width - 32) / width));
      const dx = camera.x + x * camera.zoom;
      const dy = camera.y + y * camera.zoom;
      const margin = Math.max(16, (250 - width) / 2);
      const left =
        dx < margin || dx + width * zoom > room.width - margin
          ? (room.width - width * zoom) / 2
          : dx;
      const ample = bottom - top >= (height + 80) * zoom;
      const start = ample ? top : (viewport?.offsetTop ?? 0) + 56;
      const end = ample ? bottom : bottom + 64;
      const up =
        dy < start || dy + (height + 74) * zoom > end
          ? Math.max(start, (start + end - (height + 74) * zoom) / 2)
          : dy;
      setCamera(flow, { x: left - x * zoom, y: up - y * zoom, zoom }, { duration: 0 });
    }
    reveal();
    viewport?.addEventListener("resize", reveal);
    cleanup(() => viewport?.removeEventListener("resize", reveal));
  },
  { flush: "post" },
);
const zoom = computed(() => Math.round((store.value?.viewport.value.zoom ?? 1) * 100));
</script>
<template>
  <VueFlow
    class="s-board-scene s-grid"
    :class="{ 'is-stepping': stepping, 'is-readonly': readonly }"
    :aria-label="label"
    :nodes="nodes"
    :edges="edges"
    :nodes-draggable="!readonly"
    :pan-on-drag="!editing"
    :zoom-on-scroll="!editing"
    :zoom-on-pinch="!editing"
    :nodes-connectable="false"
    :nodes-focusable="false"
    :edges-focusable="false"
    :elements-selectable="false"
    :delete-key-code="null"
    :node-drag-threshold="4"
    :zoom-on-double-click="false"
    :min-zoom="0.15"
    :max-zoom="3"
    @pane-ready="ready"
    @pointerdown.capture="beginPane"
    @pointercancel="panePressed = false"
    @viewport-change="panePressed = false"
    @pane-click="paneClick"
    @viewport-change-end="placed && emit('viewport', $event)"
    @node-drag-start="emit('dragStart')"
    @node-drag-stop="release"
  >
    <template #node-item="{ data }">
      <Handle type="target" :position="Position.Left" />
      <UiBoardNode
        :item="data"
        :data-card-id="data.id"
        :shape="shapes?.get(data.id)"
        :mark="!readonly && !stepping && selected === data.id ? null : marks.get(data.id)"
        :quiet="workspace && (stepping || path.size > 0) && !activeNodes.has(data.id)"
        :active="activeNodes.has(data.id)"
        :selected="editing ? editing === data.id : selected === data.id"
        :class="{ 'is-editing': editing === data.id }"
        :aria-keyshortcuts="!readonly && workspace ? 'F2' : undefined"
        @dblclick="!readonly && emit('edit', data.id)"
        @select="emit('select', data.id)"
        @keydown="nudge($event, data)"
        @focus="focusItem($event, data)"
      >
        <template v-if="editing === data.id" #editor><slot name="editor" /></template>
      </UiBoardNode>
      <Handle type="source" :position="Position.Right" />
      <div
        v-if="workspace && !readonly && !stepping && selected === data.id"
        class="s-board-resize nodrag nopan nowheel"
        :style="{ '--grip-scale': 100 / zoom }"
        aria-hidden="true"
      >
        <span
          v-for="handle in resizeHandles"
          :key="handle"
          :data-handle="handle"
          :class="{ 'is-corner': handle.length === 2 }"
          :title="$t('boards.resizeHint')"
          :style="{ cursor: handle + '-resize' }"
          @pointerdown.stop.prevent="beginResize($event, data, handle)"
          @pointermove="stretch"
          @pointerup.stop="finishResize"
          @pointercancel="cancelResize"
          @lostpointercapture="cancelResize"
          @click.stop
        />
      </div>
    </template>
    <template #edge-link="{ data }">
      <UiBoardEdge
        v-if="routes.has(data.id)"
        :edge="data"
        :workspace="workspace"
        :caption="captions.get(data.id)"
        :destination="shapes?.get(data.to)?.role"
        :target="data.kind === 'parallel' ? positions.get(data.to) : undefined"
        :quiet="workspace && (stepping || path.size > 0) && !path.has(data.id)"
        :route="routes.get(data.id)!"
        :active="path.has(data.id)"
        :selected="selected === data.id"
        @select="emit('select', data.id)"
      />
    </template>
    <Panel v-if="!editing" position="bottom-left">
      <UiZoomControls
        :zoom="zoom"
        :fit-label="$t('board.fit')"
        @zoom-out="changeZoom('zoomOut')"
        @zoom-in="changeZoom('zoomIn')"
        @fit="fit()"
      />
    </Panel>
  </VueFlow>
</template>
<style>
.s-root .s-board-scene {
  --s-board-title: var(--s-text-xl);
  --s-board-caption-font: 500 13px var(--s-font-mono);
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
/* Vue Flow disables hit testing on non-draggable, non-selectable wrappers.
   Only the native card button needs pointer input for inspection. */
.s-root .s-board-scene.is-readonly .s-board-node {
  pointer-events: auto;
  cursor: pointer;
}
.s-root .s-board-scene .s-board-node.is-editing {
  height: 100%;
  pointer-events: auto;
  cursor: text;
}
/* Folded, tabbed and rounded cards keep the text insets of their paper shape. */
.s-root .s-board-scene .s-board-node.is-editing:is(.as-note, .as-heading) {
  padding: 2px 6px;
  background: var(--s-raised);
  border-radius: var(--s-radius-md);
}
.s-root .s-board-scene .vue-flow__handle {
  opacity: 0;
  pointer-events: none;
}
.s-root .s-board-scene .vue-flow__edge {
  pointer-events: none;
}
/* The transparent edges are draggable along their length. Only the four
   corner grips add ink. Keep pointer targets usable as the camera zooms. */
.s-root .s-board-scene .vue-flow__node:has(.s-board-resize) {
  z-index: 1 !important;
}
.s-root .s-board-resize {
  --hit: calc(20px * var(--grip-scale));
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.s-root .s-board-resize > span {
  position: absolute;
  display: grid;
  place-items: center;
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  width: min(var(--hit), 44%);
  height: min(var(--hit), 56%);
  transform: translate(-50%, -50%);
}
.s-root .s-board-resize > [data-handle^="s"] {
  top: 100%;
}
.s-root .s-board-resize > [data-handle^="n"] {
  top: 0;
}
.s-root .s-board-resize > [data-handle$="e"] {
  left: 100%;
}
.s-root .s-board-resize > [data-handle$="w"] {
  left: 0;
}
.s-root .s-board-resize > :is([data-handle="n"], [data-handle="s"]) {
  width: 100%;
  left: 50%;
}
.s-root .s-board-resize > :is([data-handle="e"], [data-handle="w"]) {
  height: 100%;
  top: 50%;
}
.s-root .s-board-resize > .is-corner::after {
  content: "";
  width: 9px;
  height: 9px;
  border-radius: 3px;
  background: var(--s-raised);
  border: 2px solid var(--s-copper);
  transform: scale(var(--grip-scale));
}
@media (pointer: coarse), (width <= 26rem) {
  .s-root .s-board-resize {
    --hit: calc(44px * var(--grip-scale));
  }
}
/* Let distant content fade before it crosses the floating controls. */
.s-root .s-board-scene.is-stepping .vue-flow__viewport {
  mask-image: linear-gradient(transparent 62px, black 86px);
}
.s-root .s-board-scene.is-stepping .is-quiet:not(.is-selected, :hover, :focus-visible) {
  opacity: 0.47;
}
@media (prefers-reduced-motion: no-preference) {
  .s-root .s-board-scene.is-stepping :is(.s-board-node, .s-board-edge) {
    transition: opacity 180ms var(--s-ease);
  }
}
</style>
