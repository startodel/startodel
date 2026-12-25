<script setup lang="ts">
import { boardMark, boardMarkSize, markHalfGap } from "../../ui-types/board-ports";
import type { IconName } from "../../ui-types/icons";
import type { BoardItem, BoardPoint, BoardShape } from "../../ui-types/board-scene";
const props = defineProps<{
  item: BoardItem;
  shape?: BoardShape;
  mark?: BoardPoint | null;
  quiet?: boolean;
  selected?: boolean;
  active?: boolean;
}>();
defineEmits<{ select: [] }>();
// An authored first line can be a short caption. Selection and step focus
// always show the complete explanation, including subsequent paragraphs.
const caption = computed(() =>
  props.item.size
    ? props.item.content.explanation
    : props.item.content.explanation.split(/\r?\n/, 1)[0],
);
const symbols: Record<string, IconName> = {
  goal: "goal",
  plan: "stage",
  folder: "search",
  pages: "lesson",
  list: "list",
  review: "review",
  assessment: "stage",
  decision: "track",
  outcome: "check",
  repair: "review",
  parallel: "globe",
  conditional: "exercise",
  example: "terminal",
  heading: "comment",
};

// Omit only the stroke across the mark. Leave the paper, shadow and selection
// outline on either side unchanged. SVG units scale independently of the icon.
const copyTop = ref(Infinity);
const mark = computed(() => {
  const shape = props.shape;
  if (
    !shape ||
    props.mark === null ||
    !symbols[shape.role] ||
    shape.caption ||
    shape.role === "heading" ||
    shape.role === "example"
  )
    return;
  const point = props.mark ?? boardMark({ x: 0, y: 0, ...shape });
  // Give the first line priority on dense cards, including stretched SVGs.
  if (!point || point.y + boardMarkSize / 2 >= copyTop.value) return;
  return point;
});
function gap(viewWidth: number, start: number) {
  if (!mark.value) return;
  const scale = viewWidth / props.shape!.width;
  return [(mark.value.x - markHalfGap) * scale - start, 2 * markHalfGap * scale, 10000, 0].join(
    " ",
  );
}

// A manual box can be shorter than its contents. Count only complete lines
// inside the face, in untransformed CSS pixels, also after web fonts load.
const copy = useTemplateRef("copy");
watchPostEffect((cleanup) => {
  const block = copy.value;
  copyTop.value = Infinity;
  const manual = !!props.item.size;
  if (!block) return;
  const card = block.parentElement!;
  const title = block.querySelector("strong")!;
  const captionRow = card.querySelector<HTMLElement>(".s-board-node__caption");
  const extra = block.querySelector<HTMLElement>(".s-board-node__sub, .s-board-node__action");
  function fitLines() {
    const css = getComputedStyle(card);
    const padding = parseFloat(css.paddingTop) + parseFloat(css.paddingBottom);
    const top = captionRow ? captionRow.offsetHeight + parseFloat(css.rowGap) : 0;
    const available = Math.floor(card.clientHeight - padding - top);
    const line = parseFloat(getComputedStyle(title).lineHeight);
    const rows = Math.max(1, Math.floor(available / line));
    title.style.webkitLineClamp = String(rows);
    if (!extra) return;
    const space = available - title.offsetHeight - parseFloat(getComputedStyle(block!).rowGap);
    const lines = Math.floor(space / parseFloat(getComputedStyle(extra).lineHeight));
    extra.style.webkitLineClamp = String(Math.max(1, lines));
    extra.style.display = lines < 1 ? "none" : "";
  }
  function fit() {
    if (manual) fitLines();
    // offsetTop rounds away the clearance on a two-line 192×96 result.
    // Read the fractional inset in card coordinates, independent of zoom.
    const bounds = card.getBoundingClientRect();
    const scale = bounds.width / card.offsetWidth;
    copyTop.value = scale ? (block!.getBoundingClientRect().top - bounds.top) / scale : 0;
  }
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
  observer.observe(card);
  observer.observe(title);
  observer.observe(block);
  if (captionRow) observer.observe(captionRow);
  fit();
  cleanup(() => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    if (!manual) return;
    title.style.webkitLineClamp = "";
    extra?.style.removeProperty("display");
    extra?.style.removeProperty("-webkit-line-clamp");
  });
});
</script>
<template>
  <component
    :is="$slots.editor ? 'div' : 'button'"
    :type="$slots.editor ? undefined : 'button'"
    class="s-board-node"
    :class="[
      'is-' + item.kind,
      shape && 'as-' + shape.role,
      {
        'is-selected': selected,
        'is-active': active,
        'is-quiet': quiet,
        'is-workspace': shape,
        'is-sized': shape && item.size,
        'is-expanded': shape?.expanded,
        'is-long': shape && item.content.label.length > 26,
        'is-dense': shape && item.content.label.length > 40,
      },
    ]"
    :style="[
      mark && { '--mark-x': mark.x + 'px', '--mark-half-gap': markHalfGap + 'px' },
      item.size
        ? {
            '--card-height': item.size.height + 'px',
            '--caption-lines': Math.max(1, Math.floor(item.size.height / 58)),
          }
        : !$slots.editor && shape && { minHeight: shape.height + 'px' },
    ]"
    :aria-pressed="$slots.editor ? undefined : !!selected"
    :title="item.content.label"
    @click="!$slots.editor && $emit('select')"
  >
    <template v-if="shape">
      <!-- Paper silhouettes share the footprint used to attach connections. -->
      <svg
        v-if="shape.role === 'folder'"
        class="s-board-node__face"
        aria-hidden="true"
        preserveAspectRatio="none"
        viewBox="0 0 244 126"
      >
        <path
          class="s-board-node__tab"
          d="M1 22V7Q1 -6 15 -6H77Q84 -6 89 0L102 13H229Q243 13 243 28V104H1Z"
        />
        <rect
          x="1"
          y="12"
          width="242"
          height="114"
          rx="14"
          :stroke-dasharray="$slots.editor ? undefined : gap(244, 15)"
        />
      </svg>
      <svg
        v-else-if="shape.role === 'list'"
        class="s-board-node__face"
        aria-hidden="true"
        preserveAspectRatio="none"
        viewBox="0 0 224 132"
      >
        <path
          :stroke-dasharray="$slots.editor ? undefined : gap(224, 15)"
          d="M15 1H209Q223 1 223 15V118C151 94 77 154 1 119V15Q1 1 15 1Z"
        />
      </svg>
      <svg
        v-else-if="shape.role === 'decision'"
        class="s-board-node__face"
        aria-hidden="true"
        preserveAspectRatio="none"
        viewBox="0 0 206 132"
      >
        <path
          :stroke-dasharray="$slots.editor ? undefined : gap(206, 31)"
          d="M31 1H175Q182 1 185 9L204 59Q207 66 204 73L185 123Q182 131 175 131H31Q24 131 21 123L2 73Q-1 66 2 59L21 9Q24 1 31 1Z"
        />
      </svg>
      <svg
        v-else-if="shape.role === 'example'"
        class="s-board-node__face"
        aria-hidden="true"
        preserveAspectRatio="none"
        viewBox="0 0 264 156"
      >
        <path d="M7 1H257Q263 1 263 7V131L239 155H7Q1 155 1 149V7Q1 1 7 1Z" />
      </svg>
      <slot v-if="$slots.editor" name="editor" />
      <template v-else>
        <span
          v-if="shape.role === 'heading' || shape.role === 'example' || shape.caption"
          class="s-board-node__caption"
        >
          <UiIcon :name="shape.returning ? 'code' : symbols[shape.role]!" :size="18" />
          <span>{{ shape.caption ?? caption }}</span>
        </span>
        <span
          v-else-if="mark"
          class="s-board-node__symbol"
          :style="{ top: mark.y + 'px' }"
          aria-hidden="true"
        >
          <UiIcon :name="symbols[shape.role]!" :size="boardMarkSize" />
        </span>
        <span ref="copy" class="s-board-node__copy">
          <strong>{{ item.content.label }}</strong>
          <span
            v-if="shape.role !== 'heading' && shape.role !== 'example'"
            class="s-board-node__sub"
            >{{ caption }}</span
          >
          <span v-else-if="shape.role === 'example'" class="s-board-node__action"
            >{{ $t("boards.details") }} <UiIcon name="arrow-right"
          /></span>
        </span>
      </template>
    </template>
    <template v-else>
      <UiIcon v-if="item.kind === 'question'" name="help" :size="32" />
      <UiIcon v-else-if="item.kind === 'outcome'" name="check" :size="27" />
      <span class="s-board-node__copy">
        <span class="s-board-node__kind">
          <template v-if="item.content.evidence.kind === 'instruction'"
            ><UiIcon name="lesson" />{{ $t("boardScene.instruction") }}</template
          >
          <template v-else-if="item.content.evidence.kind === 'observation'"
            ><UiIcon name="code" />{{ $t("boardScene.observation") }}</template
          >
          <template v-else><UiIcon name="exercise" />{{ $t("boardScene.editorial") }}</template>
        </span>
        <strong>{{ item.content.label }}</strong>
      </span>
      <span class="s-sr">{{ item.content.explanation }}</span>
    </template>
  </component>
</template>
<style scoped>
.s-board-node {
  --accent: var(--s-stone);
  --paper: var(--s-raised);
  --rule: var(--s-divider);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  position: relative;
  width: 100%;
  height: 100%;
  padding: var(--s-3);
  cursor: grab;
  text-align: center;
  isolation: isolate;
  color: var(--s-ink);
  border-radius: var(--s-radius-md);
  background: none;
  border: 0;
}
.s-board-node:active {
  cursor: grabbing;
}
.s-board-node::before,
.s-board-node::after {
  position: absolute;
  inset: 0;
  border: 1px solid var(--rule);
  border-radius: inherit;
  background: var(--paper);
  box-shadow: var(--s-shadow-contact);
  z-index: -1;
}
.s-board-node:not(.is-note, .is-workspace)::before,
.is-workspace:not(.as-heading, .as-note, .as-list, .as-folder, .as-decision, .as-example)::before {
  content: "";
}
.s-board-node__copy {
  min-width: 0;
  display: grid;
  gap: var(--s-1);
}
.s-board-node__kind {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-1);
  font: 510 var(--s-text-xs)/1.4 var(--s-font-mono);
  color: var(--accent);
}
.s-board-node:not(.is-workspace) strong {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.s-board-node strong {
  overflow-wrap: anywhere;
  font: 615 var(--s-board-title, var(--s-text-xl))/1.24 var(--s-font-read);
  letter-spacing: -0.03em;
  text-wrap: balance;
}
.s-board-node.is-question:not(.is-workspace) {
  --accent: var(--s-on-solid);
  --paper: var(--s-solid);
  --rule: transparent;
  color: var(--accent);
  border-radius: var(--s-radius-pill) var(--s-radius-md) var(--s-radius-md) var(--s-radius-pill);
  padding-inline-start: var(--s-5);
  text-align: start;
}
.is-question .s-board-node__kind {
  justify-content: start;
}
.s-board-node.is-source:not(.is-workspace) {
  --accent: var(--s-blue);
  --paper: color-mix(in srgb, var(--s-blue) 5%, var(--s-raised));
  --rule: color-mix(in srgb, var(--s-blue) 46%, var(--s-raised));
  padding-top: var(--s-6);
}
.s-board-node.is-source:not(.is-workspace)::before {
  top: var(--s-3);
}
.s-board-node.is-source:not(.is-workspace)::after {
  content: "";
  bottom: 50%;
  right: 52%;
  background: color-mix(in srgb, var(--s-blue) 20%, var(--s-raised));
  z-index: -2;
  clip-path: polygon(0 0, 72% 0, 90% 26%, 100% 100%, 0 100%);
}
.s-board-node.is-finding:not(.is-workspace) {
  --accent: var(--s-leaf);
  padding-top: var(--s-5);
  padding-inline-end: var(--s-5);
}
.s-board-node.is-finding:not(.is-workspace)::before {
  top: var(--s-2);
  right: var(--s-2);
  box-shadow:
    var(--s-shadow-contact),
    3px -3px var(--paper),
    4px -4px var(--rule),
    7px -7px var(--paper),
    8px -8px var(--rule);
}
.s-board-node.is-decision:not(.is-workspace) {
  --accent: var(--s-ochre);
  --rule: var(--accent);
  --paper: var(--s-warning);
  padding-inline: var(--s-6);
}
.s-board-node.is-decision:not(.is-workspace)::before,
.s-board-node.is-decision:not(.is-workspace)::after {
  clip-path: polygon(0 50%, 9% 0, 91% 0, 100% 50%, 91% 100%, 9% 100%);
  border: none;
  border-radius: 0;
}
.s-board-node.is-decision:not(.is-workspace)::before {
  background: var(--rule);
}
.s-board-node.is-decision:not(.is-workspace)::after {
  content: "";
  inset: 2px;
}
.s-board-node.is-outcome:not(.is-workspace) {
  --paper: var(--s-success);
  --rule: var(--s-sage);
  --accent: var(--s-sage);
  border-radius: var(--s-radius-pill);
  color: var(--accent);
  padding-inline: var(--s-5);
}
.s-board-node.is-outcome:not(.is-workspace) strong {
  color: var(--s-ink);
}
.s-board-node.is-note:not(.is-workspace) {
  --accent: var(--s-plum);
  border-radius: var(--s-radius-sm);
}
.s-board-node.is-note:not(.is-workspace) strong {
  font-weight: 500;
  font-style: italic;
}
.s-board-node.is-active .s-board-node__kind {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.s-board-node:not(.is-workspace):is(.is-selected, :hover) {
  outline: 2px solid var(--s-copper);
  outline-offset: 3px;
}
.s-board-node:not(.is-workspace):focus-visible {
  outline: 3px solid var(--s-stone);
  outline-offset: 6px;
}

.is-workspace {
  --s-board-title: 24px;
  flex-direction: column;
  gap: 7px;
  height: auto;
  padding: 12px 16px;
  border-radius: 16px;
}
.is-workspace::before {
  border-width: 1.35px;
  box-shadow: var(--s-shadow-lift);
}
.is-quiet:not(:focus-visible, :hover, .is-selected) {
  opacity: 0.6;
}
.is-workspace strong {
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: -0.032em;
}
.is-workspace .s-board-node__copy {
  max-width: 100%;
  grid-template-columns: minmax(0, 1fr);
  gap: 7px;
}
.s-board-node__sub {
  color: var(--s-muted);
  font: 445 16px/1.32 var(--s-font-read);
  letter-spacing: -0.01em;
  overflow: hidden;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.s-board-node__symbol {
  position: absolute;
  left: var(--mark-x);
  transform: translate(-50%, -50%);
  pointer-events: none;
  display: grid;
  place-items: center;
  color: color-mix(in srgb, var(--accent) 80%, var(--paper));
}
.s-board-node__caption,
.s-board-node__action {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--accent);
  font: 560 12px/1.4 var(--s-font-mono);
  letter-spacing: 0.024em;
  max-width: 100%;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.s-board-node__caption span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.s-board-node__caption {
  text-transform: uppercase;
  flex-shrink: 0;
}
.as-heading,
.as-example,
.as-note {
  text-align: left;
  align-items: flex-start;
}
.as-heading {
  --s-board-title: 39px;
  --accent: var(--s-copper);
  justify-content: flex-start;
  border-radius: 0;
  gap: 8px;
  padding: 0;
}
.as-heading .s-board-node__caption {
  font-size: 13px;
  letter-spacing: 0.055em;
}
.as-heading strong {
  font-weight: 640;
  line-height: 1.25;
  letter-spacing: -0.036em;
}
@media (width <= 44rem) {
  .as-heading {
    width: min(100%, 100vw);
    --s-board-title: 28px;
  }
}
.as-note {
  --s-board-title: 23px;
}
.as-note strong {
  font-weight: 550;
  font-style: italic;
  line-height: 1.35;
  letter-spacing: -0.026em;
}
.as-goal,
.as-outcome,
.as-repair,
.as-parallel {
  border-radius: var(--s-radius-pill);
  padding: 10px 24px;
  --preview-inset: 8px;
}
.is-expanded:is(.as-goal, .as-outcome, .as-repair, .as-parallel) {
  padding-bottom: 16px;
  --preview-inset: 26px;
}
:is(.as-goal, .as-outcome, .as-repair, .as-parallel) .s-board-node__sub {
  margin-inline: var(--preview-inset);
}
.as-parallel .s-board-node__caption {
  max-width: calc(100% - 48px);
}
.as-goal {
  --paper: var(--s-selected);
  --accent: var(--s-copper);
}
.as-outcome {
  --paper: var(--s-success);
  --accent: var(--s-sage);
}
.as-goal::before,
.as-outcome::before {
  border: 2px solid var(--accent);
}
.as-folder,
.as-conditional {
  --accent: var(--s-blue);
}
.as-folder {
  padding-top: 22px;
}
.s-board-node__face {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  overflow: visible;
  fill: var(--paper);
  stroke: var(--rule);
  stroke-width: 1.5;
  filter: drop-shadow(0 5px 5px color-mix(in srgb, var(--s-ink) 7%, transparent));
}
.s-board-node__tab {
  fill: color-mix(in srgb, var(--s-blue) 19%, var(--s-raised));
  stroke: color-mix(in srgb, var(--s-blue) 35%, var(--s-raised));
}
.as-pages::before {
  box-shadow:
    var(--s-shadow-lift),
    5px -5px var(--paper),
    6px -6px var(--rule),
    11px -11px var(--paper),
    12px -12px var(--rule);
}
.as-conditional::before {
  border: 1.65px dashed var(--accent);
  background: color-mix(in srgb, var(--accent) 5%, var(--s-raised));
  box-shadow: var(--s-shadow-contact);
}
.as-parallel {
  --accent: var(--s-plum);
}
.as-parallel::before {
  border-color: color-mix(in srgb, var(--accent) 68%, var(--s-raised));
  background: color-mix(in srgb, var(--accent) 6%, var(--s-raised));
  box-shadow: var(--s-shadow-contact);
}
.as-list,
.as-review,
.as-assessment,
.as-repair {
  --s-board-title: 22px;
}
.as-list {
  padding-bottom: 30px;
}
.as-review,
.as-assessment {
  --accent: var(--s-leaf);
}
.as-decision {
  --paper: var(--s-selected);
  --rule: var(--s-stone);
  padding-inline: 11.5%;
}
.as-repair {
  --accent: var(--s-oxide);
  --paper: var(--s-error);
  --rule: var(--accent);
  gap: 5px;
}
.as-repair strong {
  color: var(--accent);
}
.as-repair .s-board-node__copy {
  gap: 5px;
}
.as-repair::before {
  box-shadow: none;
}
.as-example {
  --accent: var(--s-ochre);
  --paper: var(--s-warning);
  --s-board-title: 21px;
  padding: 16px 21px;
  gap: 9px;
  border-radius: 6px;
}
.as-example .s-board-node__face {
  stroke: none;
  filter: none;
}
.as-example::after {
  content: "";
  inset: auto 0 0 auto;
  width: 25px;
  height: 25px;
  border: 0;
  box-shadow: none;
  background: color-mix(in srgb, var(--s-gold) 25%, var(--s-warning));
  clip-path: polygon(0 0, 100% 0, 0 100%);
  border-radius: 5px 0 0;
}
.as-example strong {
  font-weight: 560;
  line-height: 1.3;
  letter-spacing: -0.023em;
}
.s-board-node__action {
  font-weight: 510;
  letter-spacing: normal;
}
/* Keep the title intact. For long copy, give it the second preview line
   and let the measured silhouette grow if the text still needs more room. */
.is-workspace.is-long:not(.as-heading) {
  --s-board-title: 20px;
  gap: 5px;
}
.is-workspace.is-dense:not(.as-heading) {
  --s-board-title: 17px;
  gap: 3px;
}
.is-workspace.is-dense:is(.as-parallel, .as-conditional, .as-note, .as-list) {
  padding-top: 9px;
}
.as-heading.is-dense {
  --s-board-title: 24px;
}
.is-dense:not(.as-heading) strong {
  line-height: 1.15;
}
.is-dense .s-board-node__sub {
  -webkit-line-clamp: 1;
}
.is-long .s-board-node__copy {
  gap: 5px;
}

/* Highlight the existing paper edge, including the cut and curved faces. */
.is-workspace:hover {
  --highlight: var(--s-stone);
  --weight: 2px;
}
.is-workspace.is-selected {
  --highlight: var(--s-copper);
  --weight: 3px;
}
.is-workspace:focus-visible {
  --highlight: var(--s-stone);
  --weight: 4px;
  outline: none;
}
.is-workspace:is(:hover, .is-selected, :focus-visible)::before {
  border: var(--weight) solid var(--highlight);
}
.is-workspace:is(:hover, .is-selected, :focus-visible) .s-board-node__face {
  stroke: var(--highlight);
  stroke-width: var(--weight);
}
.is-workspace:is(.as-heading, .as-note):is(:hover, .is-selected, :focus-visible) {
  outline: var(--weight) solid var(--highlight);
  outline-offset: 3px;
}
/* Only explicitly sized cards use their extra lines. The natural footprint
   and its caption rules remain in force for every existing document. */
.is-workspace.is-sized {
  width: 100%;
  height: var(--card-height);
  --s-board-title: clamp(17px, calc(0.16 * var(--card-height)), 24px);
  padding: 8px 14px;
}
.is-sized.as-decision {
  --shape-inset: 13%;
  padding-inline: var(--shape-inset);
}
.is-sized.as-folder {
  padding-top: calc(0.1 * var(--card-height) + 6px);
}
.is-sized.as-list {
  padding-bottom: calc(0.14 * var(--card-height));
}
.is-sized:is(.as-goal, .as-outcome, .as-parallel, .as-repair) {
  --shape-inset: 14%;
  padding-inline: var(--shape-inset);
  --curve-inset: min(12%, calc(0.12 * var(--card-height)));
  padding-block: var(--curve-inset);
}
.is-sized.is-dense:is(.as-goal, .as-repair, .as-outcome) {
  /* Split the old 9px top inset and curved footer evenly. Keep the same
     number of complete lines for manual cards at a clamp threshold. */
  padding-block: calc((9px + var(--curve-inset)) / 2);
}
.is-sized.as-example {
  padding: 12px 20px;
}
/* For CSS faces, interrupt just the top rule. The intact paper and its
   shadow sit behind it. On a stack the outer sheet stays continuous. */
.is-workspace:not(.as-folder, .as-list, .as-decision):has(> .s-board-node__symbol) {
  &::before {
    --left: calc(var(--mark-x) - var(--mark-half-gap));
    --right: calc(var(--mark-x) + var(--mark-half-gap));
    clip-path: polygon(
      -16px -16px,
      var(--left) -16px,
      var(--left) 16px,
      var(--right) 16px,
      var(--right) -16px,
      calc(100% + 16px) -16px,
      calc(100% + 16px) 100%,
      -16px 100%
    );
    box-shadow: none;
  }
  &::after {
    content: "";
    border: none;
    box-shadow: var(--s-shadow-lift);
    z-index: -2;
  }
  &.as-repair::after {
    box-shadow: none;
  }
  &.as-pages::before {
    box-shadow:
      5px -5px var(--paper),
      6px -6px var(--rule);
  }
  &.as-pages::after {
    box-shadow:
      var(--s-shadow-lift),
      11px -11px var(--paper),
      12px -12px var(--rule);
  }
}

/* Centre the copy independently of the mark. Only silhouettes with a
   tab or a wavy footer need unequal top and bottom insets. */
.is-workspace:is(.as-goal, .as-outcome, .as-repair) {
  --preview-inset: 0px;
  &.is-expanded {
    padding-inline: 34px;
    padding-block: 21px;
    --preview-inset: 16px;
  }
  &.is-dense.is-expanded {
    padding-block: 30px;
    /* Narrow only the first line where it meets the same curve as the
       preview. Keep the middle lines at full width. */
    .s-board-node__copy {
      display: block;
    }
    strong {
      display: block;
      text-wrap: wrap;
      margin-bottom: 5px;
    }
    .s-board-node__copy::before,
    strong::before {
      content: "";
      float: left;
      width: var(--preview-inset);
      height: 19px;
    }
    strong::before {
      float: right;
    }
  }
}
.is-workspace.is-expanded.as-folder {
  padding-top: 28px;
}
.is-workspace.is-expanded.as-list {
  padding-bottom: 40px;
}
.is-workspace.is-dense.is-expanded.as-decision {
  padding-block: 13px;
}
.is-sized .s-board-node__copy {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.is-sized .s-board-node__copy strong,
.is-sized .s-board-node__copy .s-board-node__sub {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  white-space: pre-line;
  overflow: hidden;
  text-overflow: ellipsis;
}
.is-sized .s-board-node__copy strong {
  flex-shrink: 0;
}
.is-sized .s-board-node__caption {
  max-height: none;
}
.is-sized .s-board-node__caption > span {
  display: -webkit-box;
  -webkit-line-clamp: var(--caption-lines);
  white-space: pre-line;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.is-sized .s-board-node__caption > svg {
  flex: none;
}
</style>
