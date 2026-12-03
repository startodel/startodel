<script setup lang="ts">
import { fitView, zoomAt, type Point } from "../../utils/pan-zoom";

defineProps<{ label: string }>();
const viewport = useTemplateRef("viewport");
const content = useTemplateRef("content");
const view = ref({ x: 0, y: 0, scale: 1 });
let fitScale = 1;
const pointers = shallowReactive(new Map<number, Point>());

function fit() {
  const frame = viewport.value!;
  const drawing = content.value!;
  if (!frame.clientWidth || !frame.clientHeight || !drawing.offsetWidth || !drawing.offsetHeight)
    return;
  view.value = fitView(
    { width: frame.clientWidth, height: frame.clientHeight },
    { width: drawing.offsetWidth, height: drawing.offsetHeight },
  );
  fitScale = view.value.scale;
}

onMounted(() => {
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(viewport.value!);
  observer.observe(content.value!);
  onBeforeUnmount(() => observer.disconnect());
});

function localPoint(event: MouseEvent): Point {
  const rect = viewport.value!.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function zoom(
  factor: number,
  anchor = { x: viewport.value!.clientWidth / 2, y: viewport.value!.clientHeight / 2 },
) {
  view.value = zoomAt(view.value, view.value.scale * factor, fitScale, anchor);
}

function wheel(event: WheelEvent) {
  const unit =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? viewport.value!.clientHeight
        : 1;
  zoom(Math.exp(-event.deltaY * unit * 0.002), localPoint(event));
}

function startDrag(event: PointerEvent) {
  if (event.button !== 0 || pointers.size >= 2) return;
  viewport.value!.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, localPoint(event));
}

// A single pointer translates the drawing. Two pointers also scale it about their midpoint.
function gesture() {
  const [a, b] = pointers.values();
  if (!b) return { center: a!, span: 0 };
  return {
    center: { x: (a!.x + b.x) / 2, y: (a!.y + b.y) / 2 },
    span: Math.hypot(a!.x - b.x, a!.y - b.y),
  };
}

function drag(event: PointerEvent) {
  if (!pointers.has(event.pointerId)) return;
  const before = gesture();
  pointers.set(event.pointerId, localPoint(event));
  const after = gesture();
  const factor = before.span && after.span ? after.span / before.span : 1;
  view.value = zoomAt(view.value, view.value.scale * factor, fitScale, before.center, after.center);
}
</script>
<template>
  <div class="s-pan-zoom">
    <div
      ref="viewport"
      class="s-pan-zoom__viewport"
      :class="{ 'is-dragging': pointers.size > 0 }"
      role="img"
      :aria-label="label"
      tabindex="0"
      @wheel.prevent="wheel"
      @pointerdown="startDrag"
      @pointermove="drag"
      @lostpointercapture="pointers.delete($event.pointerId)"
      @keydown.left.exact.prevent="view.x += 40"
      @keydown.right.exact.prevent="view.x -= 40"
      @keydown.up.exact.prevent="view.y += 40"
      @keydown.down.exact.prevent="view.y -= 40"
    >
      <div
        ref="content"
        class="s-pan-zoom__content"
        :style="{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }"
      >
        <slot />
      </div>
    </div>
    <UiZoomControls
      :zoom="Math.round(view.scale * 100)"
      @zoom-out="zoom(1 / 1.25)"
      @zoom-in="zoom(1.25)"
      @fit="fit"
    />
  </div>
</template>
<style scoped>
.s-pan-zoom {
  display: grid;
  grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
  gap: var(--s-2);
}
.s-pan-zoom__viewport {
  position: relative;
  overflow: clip;
  touch-action: none;
  user-select: none;
  cursor: grab;
}
.s-pan-zoom__viewport.is-dragging {
  cursor: grabbing;
}
.s-pan-zoom__content {
  position: absolute;
  top: 0;
  left: 0;
  width: max-content;
  transform-origin: top left;
  pointer-events: none;
}
</style>
