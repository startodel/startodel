<script setup lang="ts">
import { boardModel, type BoardEdge, type BoardTopic } from "../../ui-types/board";
/**
 * A Track Graph drawn as a still board, rendered on the server. Use it where the board is an
 * illustration or a preview: a landing page, a Public Track, the fallback of UiTrackBoard.
 * In a container narrower than the board it scales down while the titles stay readable and
 * scrolls sideways after that. With a scroll hint it is a keyboard-operable region: arrows
 * nudge the board, Home and End jump to the ends. With `fit` it always scales to the container width.
 */
const props = withDefaults(
  defineProps<{
    topics: BoardTopic[];
    edges: BoardEdge[];
    label: string;
    /** Animate current along live traces. Ignored when the system asks for reduced motion. */
    flow?: boolean;
    /** Parts can be pressed to select a Topic. */
    interactive?: boolean;
    compact?: boolean;
    /** Always scale the whole board to the container width. For decorative boards. */
    fit?: boolean;
    /** Keep labels legible and describe horizontal scrolling when a preview overflows. */
    scrollHint?: string;
    /** Draw the graph alone, with no Mastery and no locks. A Public Track has neither. */
    outline?: boolean;
  }>(),
  { flow: true },
);
const selected = defineModel<string | undefined>("selected");
const board = computed(() =>
  boardModel(props.topics, props.edges, {
    compact: props.compact,
    selected: selected.value,
    outline: props.outline,
  }),
);
const view = useTemplateRef("view");
const sizer = useTemplateRef("sizer");
const hintId = useId();
const overflow = ref(false);
const before = ref(false);
const after = ref(false);
function measure() {
  const el = view.value;
  if (!el || !props.scrollHint) return;
  const end = el.scrollWidth - el.clientWidth;
  overflow.value = end > 1;
  before.value = el.scrollLeft > 1;
  after.value = end - el.scrollLeft > 1;
}
function nudge(direction: -1 | 1) {
  const el = view.value;
  if (!el) return;
  el.scrollLeft += direction * Math.max(80, el.clientWidth * 0.2);
}
onMounted(() => {
  if (!props.scrollHint || !view.value) return;
  const observer = new ResizeObserver(measure);
  observer.observe(view.value);
  // The plane scale uses a container query. That can change the sizer after the
  // view's box has already been observed, so watch the content as well.
  if (sizer.value) observer.observe(sizer.value);
  onBeforeUnmount(() => observer.disconnect());
  measure();
});
watch(() => board.value.width, measure, { flush: "post" });
</script>
<template>
  <div
    class="s-map"
    :class="{ 's-map--fit': fit, 's-map--scroll-hint': scrollHint }"
    :role="scrollHint ? undefined : interactive ? 'group' : 'img'"
    :aria-label="scrollHint ? undefined : label"
    :style="{ '--_w': board.width, '--_h': board.height }"
  >
    <div
      ref="view"
      class="s-map__view"
      :class="{ 'can-scroll-left': before, 'can-scroll-right': after }"
      :role="scrollHint ? 'region' : undefined"
      :aria-label="scrollHint ? label : undefined"
      :aria-describedby="scrollHint && overflow ? hintId : undefined"
      :tabindex="scrollHint && overflow ? 0 : undefined"
      @scroll.passive="measure"
      @keydown.home.self.prevent="view && (view.scrollLeft = 0)"
      @keydown.end.self.prevent="view && (view.scrollLeft = view.scrollWidth)"
      @keydown.left.self.prevent="nudge(-1)"
      @keydown.right.self.prevent="nudge(1)"
    >
      <div ref="sizer" class="s-map__sizer">
        <div
          class="s-map__plane"
          :style="{ width: board.width + 'px', height: board.height + 'px' }"
        >
          <svg
            class="s-map__traces"
            :viewBox="`0 0 ${board.width} ${board.height}`"
            :width="board.width"
            :height="board.height"
            aria-hidden="true"
          >
            <path
              v-for="t in board.traces"
              :key="t.id"
              :d="t.d"
              class="s-trace"
              :class="{ 'is-live': t.live, 'is-lit': t.lit, 'is-faded': t.faded }"
            />
            <template v-if="flow">
              <path
                v-for="t in board.traces.filter((t) => t.live && !t.faded)"
                :key="'flow' + t.id"
                :d="t.d"
                class="s-trace-current"
              />
            </template>
            <template v-for="t in board.traces" :key="'pad' + t.id">
              <circle
                :cx="t.start.x"
                :cy="t.start.y"
                r="3.5"
                class="s-trace-pad"
                :class="{ 'is-live': t.live }"
              />
              <circle
                :cx="t.end.x"
                :cy="t.end.y"
                r="3.5"
                class="s-trace-pad"
                :class="{ 'is-live': t.live }"
              />
            </template>
          </svg>
          <div
            v-for="p in board.parts"
            :key="p.id"
            class="s-map__slot"
            :style="{
              left: p.x + 'px',
              top: p.y + 'px',
              width: board.size.nodeWidth + 'px',
              height: board.size.nodeHeight + 'px',
            }"
            :aria-hidden="interactive || scrollHint ? undefined : true"
          >
            <UiTopicPart
              :topic="p.topic"
              :state="p.state"
              :selected="p.selected"
              :faded="p.faded"
              :compact="compact"
              :readonly="!interactive"
              @select="selected = selected === $event ? undefined : $event"
            />
          </div>
        </div>
      </div>
    </div>
    <p v-if="scrollHint && overflow" :id="hintId" class="s-map__hint">{{ scrollHint }}</p>
  </div>
</template>
<style scoped>
.s-map {
  container: s-map / inline-size;
  min-width: 0;
}
/* The plane keeps its pixel size and is scaled. atan2 turns two lengths into a ratio. */
.s-map__view {
  --_k: clamp(var(--_floor, 0.72), tan(atan2(100cqi, var(--_w) * 1px)), var(--s-map-max-scale, 1));
  overflow: auto hidden;
  scrollbar-width: thin;
  scrollbar-color: var(--s-line-strong) transparent;
}
.s-map--scroll-hint .s-map__view {
  --_floor: 0.9;
}
.s-map__view.can-scroll-left {
  --_left: transparent;
}
.s-map__view.can-scroll-right {
  --_right: transparent;
}
.s-map__view.can-scroll-left,
.s-map__view.can-scroll-right {
  mask-image: linear-gradient(
    to right,
    var(--_left, black),
    black var(--s-6),
    black calc(100% - var(--s-6)),
    var(--_right, black)
  );
}
.s-map__view:focus-visible {
  outline: 2px solid var(--s-focus);
  outline-offset: -2px;
}
.s-map__hint {
  padding: var(--s-2);
  font-size: var(--s-text-sm);
  color: var(--s-ink-2);
}
.s-map--fit .s-map__view {
  --_floor: 0;
  overflow: hidden;
}
.s-map__sizer {
  width: calc(var(--_w) * 1px * var(--_k));
  height: calc(var(--_h) * 1px * var(--_k));
  margin: 0 auto;
}
.s-map__plane {
  position: relative;
  transform-origin: 0 0;
  scale: var(--_k);
}
.s-map__traces {
  position: absolute;
  inset: 0;
  overflow: visible;
}
.s-map__slot {
  position: absolute;
}
</style>
