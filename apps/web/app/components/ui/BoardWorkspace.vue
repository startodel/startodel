<script setup lang="ts">
import type { BoardChangeSummary, BoardSize } from "@startodel/core";
import { fitFocusPaper, focusPageLength, type FocusPage } from "../../ui-types/board-focus-pages";
import type { NavUser } from "../../ui-types/nav";
import { resizeCard, type BoardResize } from "../../ui-types/board-resize";
import { boardShapes, type BoardPoint, type BoardCameraRequest } from "../../ui-types/board-scene";
import {
  cardPosition,
  freeCardPosition,
  draftNode,
  elementDraft,
  type BoardDetails,
  type BoardDraft,
  type BoardElementDraft,
  type BoardScene,
  type BoardShareAction,
  type BoardSharing,
  type BoardStatus,
  type BoardView,
} from "../../ui-types/board-workspace";

const props = defineProps<{
  scene: BoardScene;
  user?: NavUser;
  status: BoardStatus;
  sharing?: BoardSharing;
  history?: BoardChangeSummary[] | "failed";
  waiting?: boolean;
  details?: BoardDetails;
  detailsFailed?: boolean;
  beforeSwitch?: () => Promise<boolean>;
  samplePath?: string;
}>();
const emit = defineEmits<{
  share: [action?: BoardShareAction];
  history: [];
  undo: [revision: number];
  logout: [];
  inspect: [];
  dragStart: [];
  resize: [result?: BoardResize];
  move: [id: string, position: BoardPoint];
  edit: [draft: BoardDraft];
  remove: [];
  cancel: [leave?: boolean];
  save: [];
  retry: [];
  stay: [];
}>();
const draft = defineModel<BoardDraft>("draft");
const view = defineModel<BoardView>("view", { required: true });
const workspace = useTemplateRef("workspace");
const stage = useTemplateRef("stage");
const canvas = useTemplateRef<{
  sizeOf(id: string): BoardSize;
  screenPoint(screen: BoardPoint): BoardPoint | undefined;
}>("canvas");
const title = useTemplateRef("title");
const label = useTemplateRef("label");
const rename = useTemplateRef("rename");
const cameraRequest = shallowRef<BoardCameraRequest>();
const outline = ref(false);
const recent = ref(false);
const sharingOpen = ref(false);
function openLinks() {
  outline.value = false;
  sharingOpen.value = true;
  emit("share");
}
async function closeLinks() {
  sharingOpen.value = false;
  await nextTick();
  workspace.value?.querySelector<HTMLButtonElement>(".s-work__outline")?.focus();
}
const showingHistory = computed(() => outline.value && (recent.value || !props.scene.nodes.length));
watch(outline, (open) => {
  if (!open) recent.value = false;
});
watch([showingHistory, () => props.scene.revision], ([open]) => {
  if (open) emit("history");
});
const { t } = useI18n();
const tools = computed(
  () =>
    [
      { value: "note", icon: "file", label: t("boards.note") },
      { value: "question", icon: "help", label: t("boards.question") },
      { value: "step", icon: "list", label: t("boards.step") },
      { value: "decision", icon: "track", label: t("boards.decision") },
      { value: "source", icon: "search", label: t("boards.source") },
      { value: "finding", icon: "lesson", label: t("boards.finding") },
      { value: "outcome", icon: "goal", label: t("boards.outcome") },
    ] as const,
);
function describeChange(item: Extract<BoardChangeSummary, { kind: "graph" }>) {
  const parts = [];
  if (item.nodes) parts.push(t("boards.addedCards", { count: item.nodes }));
  if (item.edges) parts.push(t("boards.addedEdges", { count: item.edges }));
  if (item.steps) parts.push(t("boards.addedSteps", { count: item.steps }));
  if (item.resizes) parts.push(t("boards.resizes", { count: item.resizes }));
  if (item.moves) parts.push(t("boards.moves", { count: item.moves }));
  if (item.edits) parts.push(t("boards.edits", { count: item.edits }));
  if (item.removals) parts.push(t("boards.removals", { count: item.removals }));
  return parts.join(" · ");
}
function changeLabel(id: string) {
  return (
    [...props.scene.nodes, ...props.scene.edges].find((item) => item.id === id)?.content.label ??
    props.scene.steps.find((step) => step.id === id)?.label
  );
}
function undo(revision: number) {
  outline.value = false;
  emit("undo", revision);
}
const fullscreen = ref(false);
const supported = ref(false);
const fullError = ref(false);
const locked = computed(() => ["saving", "uncertain", "refresh"].includes(props.status));
const selected = computed(() =>
  [...props.scene.nodes, ...props.scene.edges].find((item) => item.id === view.value.selected),
);
const theme = useTheme();
function toggleTheme() {
  const dark =
    theme.value === "auto"
      ? matchMedia("(prefers-color-scheme: dark)").matches
      : theme.value === "dark";
  theme.value = dark ? "light" : "dark";
}
const justSaved = ref(false);
let savedTimer: ReturnType<typeof setTimeout>;
watch(
  () => props.status,
  (now, before) => {
    justSaved.value = before === "saving" && now === "saved";
    clearTimeout(savedTimer);
    if (justSaved.value)
      savedTimer = setTimeout(() => {
        justSaved.value = false;
      }, 1800);
  },
);
const route = ref<BoardScene["edges"][number]["kind"]>();
const routes = computed(() =>
  (["sequence", "conditional", "parallel", "repair"] as const).filter((key) =>
    props.scene.edges.some((e) => e.kind === key),
  ),
);
const step = computed(() => props.scene.steps.findIndex((s) => s.id === view.value.focus?.stepId));
const explanation = useTemplateRef("explanation");
// An inspection is a detour from a saved step. Keep the step ID and the
// pre-step viewport until the Owner explicitly returns to the overview.
const currentStep = computed(() => {
  const active = props.scene.steps[step.value];
  return !view.value.focus?.inspecting && active?.targetId === view.value.selected
    ? active
    : undefined;
});
const west = ref(false);
const focusPages = shallowRef<FocusPage[]>([]);
const focusPart = ref(0);
const compactFocus = ref(false);
const denseFocus = ref(false);
const roomyFocus = ref(false);
const focusPage = computed(() => focusPages.value[focusPart.value]);
let goToLast = false;
let layoutVersion = 0;
let frameAfterLayout = false;
let observer: ResizeObserver | undefined;
async function layoutFocus(preserve = false) {
  const version = ++layoutVersion;
  const offset = preserve
    ? focusPages.value.slice(0, focusPart.value).reduce((n, page) => n + focusPageLength(page), 0)
    : 0;
  focusPages.value = [];
  focusPart.value = 0;
  compactFocus.value = false;
  denseFocus.value = false;
  roomyFocus.value = false;
  await nextTick();
  if (version !== layoutVersion || !currentStep.value || !selected.value || !explanation.value)
    return;
  const content = selected.value.content;
  let fit = fitFocusPaper(explanation.value, content.explanation, content.details ?? []);
  if (fit.needsRoom) {
    roomyFocus.value = true;
    await nextTick();
    if (version !== layoutVersion || !currentStep.value || !explanation.value) return;
    fit = fitFocusPaper(explanation.value, content.explanation, content.details ?? []);
  }
  compactFocus.value = fit.compact;
  denseFocus.value = !!fit.dense;
  focusPages.value = fit.pages;
  if (goToLast) focusPart.value = Math.max(0, fit.pages.length - 1);
  else if (offset > 0) {
    let end = 0;
    for (const [index, page] of fit.pages.entries()) {
      focusPart.value = index;
      end += focusPageLength(page);
      if (end > offset) break;
    }
  }
  goToLast = false;
  if (frameAfterLayout) {
    frameAfterLayout = false;
    void frameStep();
  }
}
watch(
  () => currentStep.value && [currentStep.value.id, JSON.stringify(selected.value?.content)],
  (next, previous) => {
    if (!next) {
      ++layoutVersion;
      focusPages.value = [];
      focusPart.value = 0;
      compactFocus.value = false;
      denseFocus.value = false;
      roomyFocus.value = false;
      goToLast = false;
      frameAfterLayout = false;
    } else if (next[0] !== previous?.[0] || next[1] !== previous?.[1])
      void layoutFocus(next[0] === previous?.[0]);
  },
  { flush: "post" },
);
const sheet = useTemplateRef("sheet");
// The wrapper has a layout box only when the inspector docks below the map.
const bottomSheet = () => sheet.value?.getClientRects()[0];
const manual = computed(() => !!selected.value && !currentStep.value && !draft.value);
async function placeInspector() {
  const paper = explanation.value;
  const room = stage.value?.getBoundingClientRect();
  const anchor = stage.value?.querySelector(".s-board-scene .is-selected");
  if (!room || !paper || !anchor) return;
  const box = anchor.getBoundingClientRect();
  west.value = box.left + box.width / 2 > room.left + room.width / 2;
  await nextTick();
  const camera = view.value.viewport;
  if (!camera || !manual.value || paper !== explanation.value) return;
  // Keep a visible target on the opposite side. A link inside the inspector
  // can take the reader to a card outside the current viewport.
  const bounds = paper.getBoundingClientRect();
  const dock = bottomSheet();
  const left = !dock && west.value ? bounds.right + 16 : room.left + 12;
  const right = !dock && !west.value ? bounds.left - 16 : room.right - 12;
  const top = room.top + (room.width <= 784 ? 106 : 80);
  // Use the same reserved area as the scrollable sheet even before
  // opening a disclosure or receiving the authenticated details.
  const bottom = dock ? dock.top - 12 : room.bottom - 76;
  const shift = (lo: number, hi: number, start: number, end: number) =>
    end - start > hi - lo
      ? (lo + hi - start - end) / 2
      : Math.max(lo - start, Math.min(0, hi - end));
  const dx = shift(left, right, box.left, box.right);
  const dy = shift(top, bottom, box.top, box.bottom);
  if (dx || dy)
    cameraRequest.value = { restore: { x: camera.x + dx, y: camera.y + dy, zoom: camera.zoom } };
}
// Follow only an explicit connection between consecutive targets. An edge
// step always frames its own two endpoints, including reverse and repair edges.
const connection = computed(() => {
  const id = currentStep.value?.targetId;
  if (!id) return;
  const edge = props.scene.edges.find((e) => e.id === id);
  if (edge) return { edge, frameBoth: true };
  // Repeated steps on one target share the same frame and related edge.
  for (const direction of [-1, 1]) {
    let index = step.value + direction;
    while (props.scene.steps[index]?.targetId === id) index += direction;
    const other = props.scene.steps[index]?.targetId;
    const adjacent = props.scene.edges.find(
      (e) =>
        (e.from === id && (e.id === other || e.to === other)) ||
        (e.to === id && (e.id === other || e.from === other)),
    );
    // A neighbouring connection step shares this frame so both endpoints
    // stay reachable. Two card steps each centre their own card.
    if (adjacent) return { edge: adjacent, frameBoth: adjacent.id === other };
  }
});
const activePath = computed(() => {
  if (currentStep.value) return connection.value ? [connection.value.edge.id] : [];
  const target = selected.value;
  return props.scene.edges
    .filter((edge) =>
      target
        ? edge.id === target.id || edge.from === target.id || edge.to === target.id
        : edge.kind === route.value,
    )
    .map((edge) => edge.id);
});
async function frameStep() {
  const target = currentStep.value;
  await nextTick();
  if (
    !target ||
    target.targetId !== currentStep.value?.targetId ||
    !stage.value ||
    !explanation.value
  )
    return;
  const stageBox = stage.value.getBoundingClientRect();
  const card = explanation.value.getBoundingClientRect();
  const dock = bottomSheet();
  const overlay = card.width >= stageBox.width * 0.8;
  cameraRequest.value = {
    targetId: connection.value?.frameBoth ? connection.value.edge.id : target.targetId,
    // Centre a card and its explanation as a pair, with equal outer margins.
    left: dock || overlay || connection.value?.frameBoth ? 0 : stageBox.right - card.right,
    right: dock || overlay ? 0 : stageBox.right - card.left,
    bottom: dock && !roomyFocus.value ? stageBox.bottom - card.top + 20 : 88,
  };
}
function focusStep(index: number, last = false) {
  const next = props.scene.steps[index];
  if (!next || draft.value || locked.value) return;
  const sameTarget = currentStep.value?.targetId === next.targetId;
  if (currentStep.value?.id === next.id) {
    focusPart.value = last ? Math.max(0, focusPages.value.length - 1) : 0;
    return;
  }
  goToLast = last;
  frameAfterLayout = !sameTarget;
  const overview = view.value.focus ? view.value.focus.overview : view.value.viewport;
  view.value.focus = { stepId: next.id, overview: overview && { ...overview } };
  view.value.selected = next.targetId;
  outline.value = false;
}
function advance(delta: number) {
  const count = props.scene.steps.length;
  if (currentStep.value && focusPages.value.length > 1) {
    const next = focusPart.value + delta;
    if (next >= 0 && next < focusPages.value.length) {
      focusPart.value = next;
      return;
    }
  }
  focusStep(
    step.value < 0 && delta < 0 ? count - 1 : (step.value + count + delta) % count,
    delta < 0,
  );
}
function overview() {
  if (view.value.focus) {
    view.value.viewport = view.value.focus.overview;
    cameraRequest.value = { restore: view.value.viewport };
  }
  view.value.focus = undefined;
  view.value.selected = undefined;
}
const confirming = ref(false);
const confirmation = useTemplateRef("confirmation");
watch(
  confirming,
  (open) => {
    if (open) confirmation.value?.focus();
    else label.value?.focus();
  },
  { flush: "post" },
);
const editing = computed(() => (draft.value?.kind !== "rename" ? draft.value : undefined));
const card = computed(() => (editing.value?.kind === "node" ? editing.value : undefined));
// Revealing a draft is temporary. On completion a newly added card gets its own
// inspection, while cancelling or editing in a step returns to the previous view.
let beforeCard: Pick<BoardView, "selected" | "viewport">;
watch(card, (current, previous) => {
  if (current) {
    const { selected, viewport } = view.value;
    beforeCard = { selected, viewport: viewport && { ...viewport } };
  } else if (previous) {
    if (!previous.id && view.value.selected && view.value.selected !== beforeCard.selected)
      void nextTick(placeInspector);
    else if (beforeCard.viewport) cameraRequest.value = { restore: beforeCard.viewport };
  }
});
const editor = computed(() => card.value && draftNode(card.value));
const canvasNodes = computed(() => {
  const item = editor.value;
  if (!item) return props.scene.nodes;
  return [...props.scene.nodes.filter((n) => n.id !== item.id), item];
});
const conflict = computed(() => editing.value && props.status === "conflict");
const compose = useTemplateRef("compose");
watch(
  conflict,
  (stale) => {
    // Save can be below the fold. Reveal the warning and draft without moving the canvas.
    if (stale && compose.value) compose.value.scrollTop = 0;
  },
  { flush: "post" },
);
const cards = computed(() =>
  props.scene.nodes.map((n) => ({ value: n.id, label: n.content.label })),
);
const edges = computed(() =>
  props.scene.edges.map((e) => ({
    value: e.id,
    label: e.content.label + " · " + changeLabel(e.from) + " → " + changeLabel(e.to),
  })),
);
const orders = computed(() =>
  Array.from({ length: props.scene.steps.length + (editing.value?.id ? 0 : 1) }, (_, i) => ({
    label: String(i + 1),
    value: String(i),
  })),
);
const dependency = computed(() => {
  const id = editing.value?.id;
  if (!id) return;
  return (
    props.scene.edges.find((e) => e.from === id || e.to === id)?.content.label ??
    props.scene.steps.find((s) => s.targetId === id)?.label
  );
});
function editElement(kind: BoardElementDraft["kind"], id?: string) {
  if (!props.user || locked.value || draft.value) return;
  const next = elementDraft(props.scene, kind, id);
  if (!next) return;
  outline.value = false;
  emit("edit", next);
}
const rows = computed(() =>
  props.scene.nodes.flatMap((n) => [
    { kind: "node" as const, id: n.id, label: n.content.label, text: n.content.label },
    ...props.scene.edges
      .filter((e) => e.from === n.id)
      .map((e) => ({
        kind: "edge" as const,
        id: e.id,
        label: e.content.label,
        text: e.content.label + " · " + changeLabel(e.to),
      })),
  ]),
);
const valid = computed(() => {
  const d = draft.value;
  if (!d || conflict.value || confirming.value) return false;
  if (d.kind === "rename") return !!d.name.trim();
  if (!d.label.trim()) return false;
  if (d.kind === "step") return !!changeLabel(d.targetId) && Number(d.order) < orders.value.length;
  if (d.kind === "edge" && (!changeLabel(d.from) || !changeLabel(d.to) || d.from === d.to))
    return false;
  return !!d.explanation.trim();
});
const noRoom = ref(false);
const adding = ref(false);
const placing = ref(false);
const anchor = shallowRef<{ world: BoardPoint; getBoundingClientRect: () => DOMRect }>();
const addItems = computed(() => {
  const items = tools.value.map(({ value, label, icon }) => ({ id: value, label, icon }));
  return anchor.value
    ? items
    : [
        ...items,
        {
          id: "place",
          label: t("boards.choosePosition"),
          icon: "crosshair" as const,
          separated: true,
        },
      ];
});
function togglePicker(open: boolean) {
  adding.value = open && !!props.user && !locked.value && !draft.value;
  if (open) placing.value = false;
  anchor.value = undefined;
}
function cancelPlacement() {
  placing.value = false;
  workspace.value?.querySelector<HTMLButtonElement>(".s-work__add")?.focus({ preventScroll: true });
}
// A pointer that dismisses a menu or blurs a draft must not also close the
// explanation. Check before focusout, then act only on a real Vue Flow pane click.
let dismissing = false;
function beginPointer(event: PointerEvent) {
  dismissing =
    !!draft.value ||
    adding.value ||
    outline.value ||
    sharingOpen.value ||
    !!workspace.value?.querySelector('[aria-haspopup][aria-expanded="true"]');
  if (
    placing.value &&
    event.target instanceof Element &&
    !event.target.matches(".vue-flow__pane") &&
    !event.target.closest(".s-work__place")
  )
    placing.value = false;
}
function paneClick(screen: BoardPoint, world: BoardPoint) {
  if (dismissing || draft.value || adding.value || outline.value || sharingOpen.value) return;
  if (!placing.value) return overview();
  placing.value = false;
  anchor.value = { world, getBoundingClientRect: () => new DOMRect(screen.x, screen.y, 0, 0) };
  adding.value = true;
}
function chooseTool(id: string) {
  const room = stage.value?.getBoundingClientRect();
  if (!room || !props.user || locked.value || draft.value) return;
  adding.value = false;
  if (id === "place") {
    placing.value = true;
    return;
  }
  const role = tools.value.find((tool) => tool.value === id)?.value;
  const centre =
    anchor.value?.world ??
    canvas.value?.screenPoint({
      x: room.left + room.width / 2,
      y: room.top + room.height / 2,
    });
  if (!role || !centre) return;
  const position = cardPosition(
    props.scene.nodes,
    centre,
    props.scene.edges,
    role,
    canvas.value?.sizeOf,
  );
  noRoom.value = !position;
  if (position) emit("edit", { kind: "node", role, label: "", explanation: "", position });
}
// The editor has its own fixed size. Lay out the finished card once at save
// time so wrapped titles and native silhouettes use their actual footprint.
const measure = useTemplateRef("measure");
const preview = computed(() => {
  const d = card.value;
  if (props.status !== "saving" || !d || d.id) return;
  const item = draftNode(d);
  item.content.label = d.label.trim();
  item.content.explanation = d.explanation.trim();
  return { item, shape: boardShapes([item], []).get(item.id)! };
});
function newCardPosition() {
  const target = measure.value;
  const root = stage.value;
  const next = preview.value;
  if (!root || !target?.offsetHeight || !next) return;
  // offset dimensions are world units, independent of camera zoom. Read the
  // current DOM directly, before Vue Flow's next ResizeObserver callback.
  const cards = new Map(
    Array.from(
      root.querySelectorAll<HTMLElement>("[data-card-id]"),
      (el) => [el.dataset.cardId, el] as const,
    ),
  );
  const shapes = boardShapes(props.scene.nodes, props.scene.edges);
  const occupied = [];
  for (const { id, position } of props.scene.nodes) {
    const el = cards.get(id);
    if (!el?.offsetHeight) return;
    // A phone can narrow a heading inside its full-width routing box.
    const width = Math.max(el.offsetWidth, shapes.get(id)!.width);
    occupied.push({ ...position, width, height: el.offsetHeight });
  }
  return freeCardPosition(
    next.item.position,
    { width: next.shape.width, height: target.offsetHeight },
    occupied,
  );
}
defineExpose({ newCardPosition });
function save() {
  if (valid.value && !locked.value) emit("save");
}
function key(event: KeyboardEvent) {
  if (event.isComposing || locked.value) return;
  if (event.key === "Escape") {
    if (confirming.value) confirming.value = false;
    else emit("cancel");
  }
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    save();
  }
}
function select(id?: string) {
  outline.value = false;
  if (draft.value) return;
  if (!id) return overview();
  if (view.value.focus) view.value.focus.inspecting = true;
  view.value.selected = id;
  void nextTick(() => {
    explanation.value?.focus({ preventScroll: true });
    void placeInspector();
  });
}
watch(
  () => draft.value?.kind,
  (kind, old) => {
    noRoom.value = false;
    confirming.value = false;
    if (kind) label.value?.focus();
    else if (old === "rename") rename.value?.focus();
    else if (old && old !== "node")
      workspace.value
        ?.querySelector<HTMLButtonElement>(".s-work__outline")
        ?.focus({ preventScroll: true });
  },
  { flush: "post" },
);
watch(title, (input) => input?.focus(), { flush: "post" });
function resizeKey(event: KeyboardEvent) {
  if (
    !props.user ||
    locked.value ||
    !manual.value ||
    adding.value ||
    placing.value ||
    !event.altKey ||
    !event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.isComposing ||
    event.defaultPrevented ||
    !(event.target instanceof Element) ||
    !event.target.matches(".s-board-node.is-selected, .s-work__detail")
  )
    return;
  const item = selected.value;
  if (!item || !("position" in item)) return;
  const x = event.key === "ArrowRight" ? 8 : event.key === "ArrowLeft" ? -8 : 0;
  const y = event.key === "ArrowDown" ? 8 : event.key === "ArrowUp" ? -8 : 0;
  if (!x && !y) return;
  event.preventDefault();
  event.stopPropagation();
  const { id, position } = item;
  const size = canvas.value?.sizeOf(id);
  if (!size) return;
  const result = resizeCard({ id, position, size }, "se", { x, y });
  if (result.size.width !== size.width || result.size.height !== size.height)
    emit("resize", result);
}
function navigateSteps(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.shiftKey ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    draft.value ||
    props.waiting ||
    locked.value ||
    sharingOpen.value ||
    adding.value ||
    outline.value
  )
    return;
  const target = event.target;
  if (
    target instanceof Element &&
    (target.closest("input,textarea,select,[contenteditable],[role=dialog],[role=menu]") ||
      (target !== document.body && !workspace.value?.contains(target)))
  )
    return;
  if (placing.value) {
    if (event.key === "Escape") cancelPlacement();
    return;
  }
  if (event.key === "Escape" && (view.value.focus || selected.value)) return overview();
  if (!props.scene.steps.length || (event.key !== "ArrowLeft" && event.key !== "ArrowRight"))
    return;
  event.preventDefault();
  advance(event.key === "ArrowLeft" ? -1 : 1);
}
function syncFull() {
  fullscreen.value = !!document.fullscreenElement;
}
async function toggleFull() {
  try {
    fullError.value = false;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await workspace.value?.closest<HTMLElement>(".s-root")?.requestFullscreen();
  } catch {
    fullError.value = true;
  }
}
onMounted(() => {
  supported.value = !!document.fullscreenEnabled;
  syncFull();
  document.addEventListener("fullscreenchange", syncFull);
  document.addEventListener("keydown", navigateSteps);
  if (stage.value) {
    let width = stage.value.clientWidth,
      height = stage.value.clientHeight;
    observer = new ResizeObserver(() => {
      if (!stage.value) return;
      const w = stage.value.clientWidth,
        h = stage.value.clientHeight;
      if (w === width && h === height) return;
      width = w;
      height = h;
      if (currentStep.value) {
        frameAfterLayout = true;
        void layoutFocus(true);
      }
    });
    observer.observe(stage.value);
  }
  void document.fonts.ready.then(() => {
    if (currentStep.value) {
      frameAfterLayout = true;
      void layoutFocus(true);
    }
  });
});
onBeforeUnmount(() => {
  clearTimeout(savedTimer);
  observer?.disconnect();
  ++layoutVersion;
  document.removeEventListener("fullscreenchange", syncFull);
  document.removeEventListener("keydown", navigateSteps);
});
</script>
<template>
  <!-- Vue Flow gives nodes their own pointer events. An outside tap on the
       portalled Add menu should only dismiss it, even directly over a node. -->
  <main
    ref="workspace"
    :inert="adding"
    @keydown.capture="resizeKey"
    @pointerdown.capture="beginPointer"
    class="s-work"
  >
    <div class="s-work__bar">
      <NuxtLinkLocale
        class="s-work__brand"
        :to="user ? (samplePath ?? '/app') : '/'"
        :aria-label="user ? $t('nav.productHub') : $t('brand')"
        :title="user ? $t('nav.productHub') : $t('brand')"
      >
        <img class="s-work__light" src="/brand/logo.svg" alt="" width="135" height="23" />
        <img class="s-work__dark" src="/brand/logo-dark.svg" alt="" width="135" height="23" />
      </NuxtLinkLocale>
      <NuxtLinkLocale
        v-if="user"
        class="s-work__links"
        :to="samplePath ?? '/boards'"
        :title="$t('boards.mine')"
        >{{ $t("boards.section") }}</NuxtLinkLocale
      >
      <div class="s-work__title">
        <h1>
          <button
            v-if="user"
            type="button"
            ref="rename"
            :disabled="locked || !!draft"
            aria-haspopup="dialog"
            :title="scene.name"
            :aria-label="$t('boards.editItem', { label: scene.name })"
            @click="$emit('edit', { kind: 'rename', name: scene.name })"
          >
            {{ scene.name }}
          </button>
          <span v-else :title="scene.name">{{ scene.name }}</span>
        </h1>
      </div>
      <div class="s-work__tools">
        <div class="s-work__pill">
          <UiMenu
            v-if="user"
            :open="adding"
            :items="addItems"
            :reference="anchor"
            :align="anchor ? 'start' : 'end'"
            @update:open="togglePicker"
            @select="chooseTool"
            @close-auto-focus="card && $event.preventDefault()"
          >
            <UiButton
              class="s-work__add"
              size="sm"
              variant="ghost"
              icon="plus"
              :label="$t('boards.addCard')"
              :title="$t('boards.addCard')"
              :disabled="locked || !!draft"
            />
          </UiMenu>
          <UiButton
            v-if="!user"
            size="sm"
            variant="ghost"
            :label="$t('nav.theme')"
            :title="$t('nav.theme')"
            @click="toggleTheme"
          >
            <UiIcon class="s-work__light" name="moon" :size="18" />
            <UiIcon class="s-work__dark" name="sun" :size="18" />
          </UiButton>
          <UiLanguageSwitcher v-if="!user" />
          <UiButton
            v-if="supported"
            size="sm"
            variant="ghost"
            :icon="fullscreen ? 'fullscreen-exit' : 'fullscreen'"
            :aria-pressed="fullscreen"
            :label="fullscreen ? $t('boards.window') : $t('boards.full')"
            :title="fullscreen ? $t('boards.window') : $t('boards.full')"
            @click="toggleFull"
          />
        </div>
        <UiNavAccount
          v-if="user"
          top-bar
          floating
          :user="user"
          :before-switch="beforeSwitch"
          @logout="$emit('logout')"
        />
      </div>
    </div>
    <UiModal
      v-if="user && draft?.kind === 'rename'"
      open
      size="sm"
      :title="$t('boards.rename')"
      @update:open="!$event && !locked && $emit('cancel')"
    >
      <UiField :label="$t('boards.name')">
        <UiInput
          ref="title"
          v-model="draft.name"
          maxlength="100"
          :disabled="locked"
          @keydown.stop="key"
        />
      </UiField>
      <UiNotice
        v-if="status === 'conflict'"
        tone="warning"
        :title="$t('boards.conflict', { name: scene.name })"
      />
      <UiNotice v-else-if="status === 'rejected'" tone="warning" :title="$t('boards.rejected')" />
      <UiNotice
        v-else-if="status === 'uncertain' || status === 'refresh'"
        tone="danger"
        :title="status === 'refresh' ? $t('boards.refresh') : $t('boards.uncertain')"
      />
      <UiNotice v-else-if="waiting" tone="warning" :title="$t('boards.leave')" />
      <template #footer>
        <UiButton v-if="waiting" variant="ghost" @click="$emit('stay')">{{
          $t("boards.stay")
        }}</UiButton>
        <UiButton variant="ghost" :disabled="locked" @click="$emit('cancel', waiting)">{{
          waiting ? $t("boards.discard") : $t("common.cancel")
        }}</UiButton>
        <UiButton v-if="status === 'uncertain' || status === 'refresh'" @click="$emit('retry')">{{
          $t("common.retry")
        }}</UiButton>
        <UiButton v-else variant="primary" :disabled="locked || !valid" @click="save">{{
          status === "conflict"
            ? $t("boards.resubmit")
            : status === "saving"
              ? $t("boards.saving")
              : $t("common.save")
        }}</UiButton>
      </template>
    </UiModal>
    <div
      v-else-if="
        noRoom ||
        waiting ||
        (status !== 'saved' && status !== 'saving' && (!conflict || card)) ||
        fullError
      "
      class="s-work__feedback"
    >
      <UiNotice v-if="noRoom" tone="warning" :title="$t('boards.noRoom')">
        <template #actions
          ><UiButton @click="noRoom = false">{{ $t("boards.dismiss") }}</UiButton></template
        >
      </UiNotice>
      <UiNotice
        v-if="card && conflict"
        role="alert"
        tone="warning"
        :title="$t('boards.editConflict')"
      />

      <UiNotice v-if="fullError" tone="warning" :title="$t('boards.noFull')"
        ><template #actions
          ><UiButton icon="x" :label="$t('common.cancel')" @click="fullError = false" /></template
      ></UiNotice>
      <UiNotice
        v-if="status === 'uncertain' || status === 'refresh'"
        tone="danger"
        :title="status === 'refresh' ? $t('boards.refresh') : $t('boards.uncertain')"
      >
        <template #actions
          ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
        >
      </UiNotice>
      <UiNotice
        v-else-if="
          (status === 'conflict' && !conflict) ||
          status === 'resizeConflict' ||
          status === 'rejected' ||
          status === 'undoBlocked'
        "
        tone="warning"
        :title="
          status === 'undoBlocked'
            ? $t('boards.undoBlocked')
            : status === 'resizeConflict'
              ? $t('boards.resizeConflict')
              : status === 'rejected'
                ? $t('boards.rejected')
                : $t('boards.moved')
        "
      >
        <template #actions>
          <UiButton @click="$emit('cancel')">{{
            draft ? $t("boards.discard") : $t("boards.dismiss")
          }}</UiButton>
        </template>
      </UiNotice>
      <UiNotice v-if="waiting && !locked" :title="$t('boards.leave')" tone="warning">
        <template #actions>
          <UiButton :disabled="!valid" variant="primary" @click="save">{{
            $t("common.save")
          }}</UiButton>
          <UiButton @click="$emit('cancel', true)">{{ $t("boards.discard") }}</UiButton>
          <UiButton @click="$emit('stay')">{{ $t("boards.stay") }}</UiButton>
        </template>
      </UiNotice>
    </div>
    <section ref="stage" class="s-work__stage" :class="{ 'is-placing': placing }">
      <UiBoardCanvas
        ref="canvas"
        workspace
        :label="scene.name"
        :nodes="canvasNodes"
        :editing="editor?.id"
        @edit="editElement('node', $event)"
        :edges="scene.edges"
        :selected="view.selected"
        :active-path="activePath"
        :camera-request="cameraRequest"
        :stepping="!!currentStep && !card"
        :readonly="!user || locked || !!draft"
        :initial-viewport="view.viewport"
        @viewport="view.viewport = $event"
        @select="select"
        @pane-click="paneClick"
        @drag-start="$emit('dragStart')"
        @resize="$emit('resize', $event)"
        @move="(id, p) => $emit('move', id, p)"
      >
        <template #editor>
          <UiBoardCardEditor
            v-if="card"
            :card="card"
            :tools="tools"
            :locked="locked"
            :valid="valid"
            :conflict="!!conflict"
            :dependency="dependency"
            :removable="!!card.id && !samplePath"
            :auto-save="!waiting && status === 'saved'"
            @save="save"
            @cancel="$emit('cancel')"
            @remove="$emit('remove')"
          />
        </template>
      </UiBoardCanvas>
      <div v-if="placing" class="s-work__place s-work__pill">
        <span role="status">{{ $t("boards.placeCard") }}</span>
        <UiButton
          size="sm"
          variant="ghost"
          icon="x"
          :label="$t('common.cancel')"
          @click="cancelPlacement"
        />
      </div>
      <div
        v-if="preview"
        ref="measure"
        class="s-work__measure"
        inert
        aria-hidden="true"
        :style="{ width: preview.shape.width + 'px' }"
      >
        <UiBoardNode :item="preview.item" :shape="preview.shape" />
      </div>
      <div
        v-if="draft && (draft.kind === 'edge' || draft.kind === 'step')"
        ref="compose"
        class="s-work__paper s-work__compose"
        @keydown.stop="key"
      >
        <UiNotice v-if="conflict" role="alert" tone="warning" :title="$t('boards.editConflict')" />
        <template v-if="confirming && editing?.id && !conflict">
          <p ref="confirmation" tabindex="-1">
            {{ $t("boards.confirmRemove", { label: changeLabel(editing.id) ?? editing.label }) }}
          </p>
          <UiButton
            variant="danger"
            :disabled="locked || !!conflict || !!dependency"
            @click="$emit('remove')"
            >{{ $t("boards.confirm") }}</UiButton
          >
          <UiButton :disabled="locked" @click="confirming = false">{{
            $t("common.cancel")
          }}</UiButton>
        </template>
        <template v-else>
          <UiField :label="$t('boards.label')"
            ><UiInput ref="label" v-model="draft.label" :disabled="locked" maxlength="64" required
          /></UiField>
          <UiField v-if="draft.kind !== 'step'" :label="$t('boards.explanation')"
            ><UiTextarea
              v-model="draft.explanation"
              :disabled="locked"
              maxlength="400"
              :rows="3"
              required
          /></UiField>
          <template v-if="draft.kind === 'edge'">
            <UiField :label="$t('boards.from')"
              ><UiSelect v-model="draft.from" :disabled="locked" :options="cards"
            /></UiField>
            <UiField :label="$t('boards.to')"
              ><UiSelect v-model="draft.to" :disabled="locked" :options="cards"
            /></UiField>
            <UiField :label="$t('boards.relation')">
              <UiSelect
                v-model="draft.relation"
                :disabled="locked"
                :options="[
                  { value: 'sequence', label: $t('boardScene.sequence') },
                  { value: 'conditional', label: $t('boardScene.conditional') },
                  { value: 'parallel', label: $t('boardScene.parallel') },
                  { value: 'repair', label: $t('boardScene.repair') },
                ]"
              />
            </UiField>
          </template>
          <template v-if="draft.kind === 'step'">
            <UiField :label="$t('boards.target')"
              ><UiSelect
                v-model="draft.targetId"
                :disabled="locked"
                :options="[...cards, ...edges]"
            /></UiField>
            <UiField :label="$t('boards.order')"
              ><UiSelect v-model="draft.order" :disabled="locked" :options="orders"
            /></UiField>
          </template>
          <div class="s-work__actions">
            <UiButton variant="primary" :disabled="locked || !valid" @click="save">{{
              $t("common.save")
            }}</UiButton>
            <UiButton variant="ghost" :disabled="locked" @click="$emit('cancel')">{{
              conflict ? $t("boards.discard") : $t("common.cancel")
            }}</UiButton>
            <UiButton
              v-if="editing?.id"
              icon="trash"
              class="s-work__remove"
              variant="ghost"
              :label="$t('boards.remove')"
              :title="$t('boards.remove')"
              :disabled="locked || !!dependency || !!conflict"
              @click="confirming = true"
            />
          </div>
        </template>
        <p v-if="dependency" class="s-label">
          {{ $t("boards.beforeRemoval", { label: dependency }) }}
        </p>
      </div>
      <div v-else-if="selected && !draft" ref="sheet" class="s-work__sheet">
        <section
          :key="currentStep ? 'step:' + currentStep.id : selected.id"
          ref="explanation"
          :tabindex="selected.content.details ? 0 : -1"
          class="s-work__paper s-work__detail"
          :class="{
            'is-step': currentStep,
            'is-compact': currentStep && compactFocus,
            'is-dense': currentStep && denseFocus,
            'is-roomy': currentStep && roomyFocus,
            'is-paged': currentStep && focusPages.length > 1,
            'is-manual': manual,
            'is-west': west && manual,
          }"
          aria-live="polite"
          :aria-label="selected.content.label"
          :aria-description="
            currentStep?.label ??
            (user && manual && 'position' in selected ? $t('boards.resizeHint') : undefined)
          "
        >
          <UiBoardInspector
            :scene="scene"
            :item="selected"
            :editable="manual && !!user && !locked && !('from' in selected)"
            @edit="editElement('node', selected.id)"
            :step="currentStep"
            :focus-page="currentStep ? focusPage : undefined"
            :allow-note="!!user && !view.focus && !!selected.hasNote"
            :details="details"
            :details-failed="detailsFailed"
            @note="$emit('inspect')"
            @follow="select"
            @close="overview"
          />
        </section>
      </div>
      <div
        v-if="!selected && !card && routes.length > 1"
        class="s-work__routes"
        role="group"
        :aria-label="$t('boards.all')"
      >
        <button
          v-for="r in routes"
          :key="r"
          type="button"
          :aria-pressed="route === r"
          :class="'is-' + r"
          @click="route = route === r ? undefined : r"
        >
          {{
            r === "sequence"
              ? $t("boards.sequence")
              : r === "repair"
                ? $t("boards.repair")
                : r === "parallel"
                  ? $t("boardScene.parallel")
                  : $t("boardScene.conditional")
          }}
        </button>
      </div>
      <div
        v-if="scene.steps.length"
        class="s-work__steps s-work__pill"
        role="group"
        :aria-label="$t('boards.steps')"
      >
        <UiButton
          v-if="step >= 0"
          size="sm"
          variant="ghost"
          icon="arrow-left"
          :label="$t('boards.previousStep')"
          :disabled="!!draft || locked"
          @click="advance(-1)"
        />
        <UiButton
          size="sm"
          variant="ghost"
          :icon="step < 0 ? 'play' : undefined"
          :label="step < 0 ? $t('boards.startExplanation') : $t('boards.overview')"
          :aria-description="
            step < 0
              ? $t('boards.stepCount', { count: scene.steps.length })
              : step +
                1 +
                ' / ' +
                scene.steps.length +
                (focusPages.length > 1
                  ? ' · ' + $t('boards.part', { part: focusPart + 1, total: focusPages.length })
                  : '')
          "
          :disabled="!!draft || locked"
          @click="step < 0 ? advance(1) : overview()"
        >
          <template v-if="step < 0">{{ $t("boards.startExplanation") }}</template>
          <template v-else
            >{{ $t("boards.overview") }} · {{ step + 1 }} / {{ scene.steps.length
            }}<template v-if="focusPages.length > 1">
              · {{ $t("boards.part", { part: focusPart + 1, total: focusPages.length }) }}</template
            ></template
          >
        </UiButton>
        <UiButton
          v-if="step >= 0"
          size="sm"
          variant="ghost"
          icon="arrow-right"
          :label="$t('boards.nextStep')"
          :disabled="!!draft || locked"
          @click="advance(1)"
        />
      </div>
      <div class="s-work__foot">
        <span
          v-if="
            user &&
            draft?.kind !== 'rename' &&
            (status === 'saving' || (status === 'saved' && !draft))
          "
          class="s-label"
          :class="{ 's-sr': status === 'saved' && !justSaved }"
          role="status"
        >
          <UiIcon :name="status === 'saving' ? 'clock' : 'check'" :size="14" />
          {{ status === "saving" ? $t("boards.saving") : $t("boards.saved") }}
        </span>
        <UiPopover
          v-if="scene.nodes.length || scene.revision"
          v-model:open="outline"
          side="top"
          align="end"
          :title="showingHistory ? $t('boards.history') : $t('boards.outline')"
        >
          <template #trigger
            ><UiButton
              size="sm"
              class="s-work__outline"
              :disabled="!!editing"
              :icon="scene.nodes.length ? 'list' : 'clock'"
              :label="scene.nodes.length ? $t('boards.outline') : $t('boards.history')"
              :title="scene.nodes.length ? $t('boards.outline') : $t('boards.history')"
          /></template>
          <UiButton
            v-if="user && sharing && !recent"
            size="sm"
            variant="ghost"
            icon="share"
            :disabled="locked || !!draft"
            @click="openLinks"
            >{{ $t("boards.links") }}</UiButton
          >
          <UiButton
            v-if="user && !samplePath && scene.nodes.length"
            size="sm"
            variant="ghost"
            :icon="recent ? 'arrow-left' : 'clock'"
            @click="recent = !recent"
          >
            {{ recent ? $t("boards.outline") : $t("boards.history") }}
          </UiButton>
          <div v-if="showingHistory" class="s-work__history">
            <UiSkeletonList v-if="!history" />
            <UiButton v-else-if="history === 'failed'" @click="$emit('history')">{{
              $t("common.retry")
            }}</UiButton>
            <template v-else>
              <p class="s-label">{{ $t("boards.historyHint") }}</p>
              <div v-for="item in history" :key="item.revision" class="s-work__change">
                <strong
                  >{{ $t("boards.revision", { revision: item.revision }) }}
                  <template v-if="item.kind === 'graph' && changeLabel(item.firstId)">
                    · {{ changeLabel(item.firstId) }}</template
                  >
                </strong>
                <span v-if="item.actor === 'mcp'" class="s-label">{{
                  $t("boards.agentChange")
                }}</span>
                <template v-if="item.kind === 'graph'">
                  <span class="s-label">{{ describeChange(item) }}</span>
                  <UiButton
                    v-if="item.status === 'available'"
                    size="sm"
                    :label="$t('boards.undoRevision', { revision: item.revision })"
                    :disabled="locked || !!draft"
                    @click="undo(item.revision)"
                    >{{ $t("boards.undo") }}</UiButton
                  >
                  <span v-else class="s-label">{{
                    item.status === "undone"
                      ? $t("boards.undone")
                      : item.status === "changed"
                        ? $t("boards.changed")
                        : $t("boards.dependent")
                  }}</span>
                </template>
                <span v-else class="s-label">{{
                  item.kind === "undo"
                    ? $t("boards.reverted", { revision: item.targetRevision })
                    : item.kind === "rename"
                      ? $t("boards.renamed")
                      : $t("boards.legacy")
                }}</span>
              </div>
            </template>
          </div>
          <div v-else class="s-work__picker">
            <template v-if="user && !samplePath">
              <button
                v-if="scene.nodes.length > 1"
                type="button"
                :disabled="!!draft || locked"
                @click="editElement('edge')"
              >
                <UiIcon name="link" />{{ $t("boards.addEdge") }}
              </button>
              <button
                v-if="scene.steps.length < 32"
                type="button"
                :disabled="!!draft || locked"
                @click="editElement('step')"
              >
                <UiIcon name="plus" />{{ $t("boards.addStep") }}
              </button>
            </template>
            <template v-if="scene.steps.length">
              <p class="s-eyebrow">{{ $t("boards.steps") }}</p>
              <div v-for="(s, index) in scene.steps" :key="s.id" class="s-work__row">
                <button type="button" :disabled="!!draft || locked" @click="focusStep(index)">
                  {{ s.label }}
                </button>
                <UiButton
                  v-if="user && !samplePath"
                  variant="ghost"
                  size="sm"
                  icon="exercise"
                  :label="$t('boards.editItem', { label: s.label })"
                  :disabled="!!draft || locked"
                  @click="editElement('step', s.id)"
                />
              </div>
            </template>
            <p class="s-eyebrow">{{ $t("boards.cards") }}</p>
            <div v-for="item in rows" :key="item.id" class="s-work__row">
              <button type="button" :disabled="!!draft || locked" @click="select(item.id)">
                <UiIcon v-if="item.kind === 'edge'" name="arrow-right" /><span>{{
                  item.text
                }}</span>
              </button>
              <UiButton
                v-if="user && !samplePath"
                variant="ghost"
                size="sm"
                icon="exercise"
                :label="$t('boards.editItem', { label: item.label })"
                :disabled="!!draft || locked"
                @click="editElement(item.kind, item.id)"
              />
            </div>
          </div>
        </UiPopover>
      </div>
    </section>
    <UiBoardPublications
      v-if="user && sharing && sharingOpen"
      :revision="scene.revision"
      :sharing="sharing"
      @share="$emit('share', $event)"
      @close="closeLinks"
    />
  </main>
</template>
<style scoped>
.s-work {
  --pad: 22px;
  position: relative;
  height: var(--s-shell-height, 100dvh);
  min-height: min(25rem, 100dvh);
  color: var(--s-ink);
  overflow: hidden;
  background: var(--s-surface);
}
.s-work__measure {
  position: absolute;
  inset: 0 auto auto 0;
  visibility: hidden;
  pointer-events: none;
}
.s-work__stage {
  position: absolute;
  inset: 0;
  isolation: isolate;
}
.s-work__stage :deep(.s-board-scene) {
  position: absolute;
  inset: 0;
  min-height: 0;
  border-radius: 0;
  background-image: radial-gradient(
    circle,
    color-mix(in srgb, var(--s-grid) 72%, transparent) 1px,
    transparent 1.15px
  );
}
.s-work__bar,
.s-work__title,
.s-work__tools,
.s-work__pill,
.s-work__actions,
.s-work__foot,
.s-work__foot span,
.s-work__routes,
.s-work__routes button {
  display: flex;
  align-items: center;
  gap: var(--s-1);
}
.s-work__bar {
  position: absolute;
  inset: calc(var(--pad) + env(safe-area-inset-top)) calc(var(--pad) + env(safe-area-inset-right))
    auto calc(var(--pad) + env(safe-area-inset-left));
  z-index: 2;
  min-height: 46px;
  pointer-events: none;
  gap: 0;
}
.s-work__bar > * {
  pointer-events: auto;
  flex: none;
}
/* Let the graph fade behind the text. The canvas grid and the spaces
   between the controls stay visible even when a card passes underneath. */
.s-work__stage
  :deep(.s-board-scene:where(:not(.is-stepping, :has(.is-editing))) .vue-flow__viewport) {
  mask-image:
    linear-gradient(
      to bottom,
      transparent calc(var(--pad) + 35px + env(safe-area-inset-top)),
      black calc(var(--pad) + 68px + env(safe-area-inset-top))
    ),
    linear-gradient(to right, transparent 44rem, black 51rem);
}
.s-work__brand {
  display: flex;
  align-items: center;
  min-height: 44px;
  width: 116px;
  margin-right: var(--s-3);
}
.s-work__brand img {
  width: 100%;
  height: auto;
}
.s-work__dark {
  display: none;
}
:global(html[data-theme="dark"] .s-work__dark) {
  display: inline-block;
}
:global(html[data-theme="dark"] .s-work__light) {
  display: none;
}
@media (prefers-color-scheme: dark) {
  :global(html:not([data-theme]) .s-work__light) {
    display: none;
  }
  :global(html:not([data-theme]) .s-work__dark) {
    display: inline-block;
  }
}
.s-work__links {
  display: flex;
  align-items: center;
  min-height: 44px;
  color: var(--s-muted);
  font: 520 13px/1.4 var(--s-font-mono);
  text-decoration: none;
  padding-right: var(--s-3);
}
.s-work__title {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 30rem;
  padding-inline: var(--s-3);
}
.s-work__title::before {
  content: "";
  height: 18px;
  margin-right: var(--s-2);
  border-left: 1px solid var(--s-divider);
}
.s-work__title h1 {
  font: 490 13px/1.45 var(--s-font-mono);
  min-width: 0;
}
.s-work__title h1 :is(button, span) {
  display: block;
  max-width: 100%;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  text-align: left;
  font: inherit;
  color: inherit;
}
.s-work__title button {
  min-height: 44px;
}
.s-work__links:hover,
.s-work__title button:hover {
  color: var(--s-copper);
  text-decoration: underline;
  text-underline-offset: 4px;
}
.s-work__tools {
  margin-left: auto;
  gap: var(--s-2);
}
.s-work__pill,
.s-work__stage :deep(.s-zoom-controls),
.s-work__outline {
  padding: 4px;
  border: 1px solid var(--s-line);
  box-shadow: var(--s-shadow-lift);
  border-radius: var(--s-radius-pill);
  background: var(--s-raised);
  gap: 1px;
}
.s-work__tools .s-work__pill :deep(.s-icon) {
  width: 18px;
  height: 18px;
}
.s-work__stage.is-placing :deep(.vue-flow__pane) {
  cursor: crosshair;
}
.s-work__place {
  position: absolute;
  top: calc(var(--pad) + 60px + env(safe-area-inset-top));
  left: 50%;
  translate: -50% 0;
  width: max-content;
  max-width: calc(100% - var(--s-4));
  padding-left: var(--s-4);
  font: 500 var(--s-text-xs)/1.4 var(--s-font-mono);
  z-index: 1;
}
.s-work__steps :deep(.s-icon:first-child:not(:last-child)) {
  color: var(--s-copper);
}
.s-work__stage :deep(.vue-flow__panel.bottom.left) {
  margin: 0;
  bottom: calc(var(--pad) + env(safe-area-inset-bottom));
  left: var(--pad);
}
.s-work__stage :deep(.s-zoom-controls button) {
  border-radius: var(--s-radius-pill);
}
.s-work__stage :deep(.s-zoom-controls button:last-child) {
  margin-left: var(--s-2);
}
.s-work__steps,
.s-work__foot {
  position: absolute;
  bottom: calc(var(--pad) + env(safe-area-inset-bottom));
}
.s-work__steps {
  left: 50%;
  translate: -50% 0;
}
.s-work__foot {
  right: var(--pad);
  gap: var(--s-3);
}
.s-work__foot span {
  background: var(--s-surface);
}
.s-work__outline {
  --_h: 46px;
}
.s-work__routes {
  display: grid;
  position: absolute;
  top: max(88px, 10.5%);
  right: 5%;
  grid-template-columns: repeat(2, auto);
  gap: 0 22px;
}
.s-work__routes button {
  color: var(--s-muted);
  font: 480 12px/1.25 var(--s-font-mono);
  gap: 10px;
  min-height: 28px;
}
.s-work__routes button::before {
  content: "";
  width: 37px;
  border-top: 2px solid var(--s-deep);
}
.s-work__routes .is-conditional::before {
  border-top: 2px dashed var(--s-blue);
}
.s-work__routes .is-parallel::before {
  border-top: 4px double var(--s-plum);
}
.s-work__routes .is-repair::before {
  border-color: var(--s-oxide);
  height: 9px;
  border-left: 2px solid var(--s-oxide);
  border-top-left-radius: 9px;
}
.s-work__routes button[aria-pressed="true"],
.s-work__routes button:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
  color: var(--s-copper);
}
.s-work__feedback {
  position: absolute;
  z-index: 3;
  top: calc(var(--pad) + 54px + env(safe-area-inset-top));
  left: 50%;
  translate: -50% 0;
  display: grid;
  gap: var(--s-2);
  width: min(42rem, 100% - var(--s-6));
  max-height: 40%;
  overflow: auto;
  overflow-wrap: anywhere;
}
.s-work__paper {
  position: absolute;
  display: grid;
  gap: var(--s-3);
  overflow: auto;
  max-height: calc(100% - var(--s-8));
  width: min(25rem, 100% - var(--s-6));
  left: 50%;
  top: 50%;
  translate: -50% -50%;
  padding: var(--s-5);
  background: var(--s-raised);
  border-radius: var(--s-radius-md);
  border: 1px solid var(--s-line);
  box-shadow: var(--s-shadow-lift);
  overflow-wrap: anywhere;
}
.s-work__compose {
  z-index: 2;
  grid-template-columns: minmax(0, 1fr);
  max-height: max(8rem, 100% - 216px);
  overscroll-behavior: contain;
}
.s-work__compose .s-work__actions {
  flex-wrap: wrap;
}
.s-work__compose .s-work__remove {
  margin-left: auto;
}
.s-work__sheet {
  display: contents;
}
.s-work__detail {
  inset: calc(88px + env(safe-area-inset-top)) var(--pad) auto auto;
  translate: 0;
  max-height: calc(100% - 185px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
  grid-template-columns: minmax(0, 1fr);
  overscroll-behavior: contain;
  scrollbar-width: thin;
  width: min(390px, 100% - var(--s-8));
  padding: var(--s-6);
  gap: var(--s-2);
  border-radius: 20px;
  box-shadow: var(--s-shadow-float);
  user-select: text;
}
@media (width > 49rem) {
  .s-work__detail.is-step {
    top: 50%;
    translate: 0 -50%;
    width: 40%;
    right: 12.5%;
    padding: clamp(24px, 2.5vw, 48px);
  }
}
.s-work__detail.is-step {
  overflow: clip;
}
.s-work__detail.is-step.is-compact {
  --focus-title-size: 24px;
  --focus-body-size: 17px;
  --focus-detail-size: 17px;
  --focus-code-size: 14px;
  --focus-copy-margin: 8px;
  --focus-detail-margin: 8px;
  --focus-copy-leading: 1.36;
  --focus-detail-leading: 1.48;
  --focus-block-gap: 0.65em;
  --focus-code-leading: 1.45;
  --focus-code-padding: 12px;
  padding: clamp(14px, 1.6vw, 24px);
}
@media (width > 49rem) and (height > 32rem) {
  /* Use more of the available reading area before introducing a second frame.
     A short explanation keeps the original 40% paper unchanged. */
  .s-work__detail.is-step.is-compact {
    width: 48%;
    right: 8.5%;
  }
  /* A single frame at the readable minimum is preferable to a gratuitous
     continuation, but most explanations never use this last density. */
  .s-work__detail.is-step.is-compact.is-dense {
    --focus-title-size: 22px;
    --focus-body-size: 16px;
    --focus-detail-size: 16px;
    --focus-copy-margin: 6px;
    --focus-detail-margin: 6px;
    --focus-block-gap: 0.5em;
    --focus-code-padding: 10px;
    padding: clamp(14px, 1.3vw, 20px);
  }
}
.s-work__detail.is-paged {
  height: calc(100% - 185px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
}
.s-work__detail.is-west {
  left: var(--pad);
  right: auto;
}
.s-work__history,
.s-work__change {
  display: grid;
  gap: var(--s-2);
}
.s-work__history {
  overflow: auto;
  overscroll-behavior: contain;
  max-height: min(52dvh, 26rem);
  margin-top: var(--s-2);
}
.s-work__change {
  border-top: 1px solid var(--s-line);
  padding: var(--s-2) var(--s-1);
  justify-items: start;
}
.s-work__change strong {
  color: var(--s-ink);
}
.s-work__picker {
  display: grid;
  max-height: min(55dvh, 26rem);
  overflow: auto;
  gap: var(--s-1);
}
.s-work__picker a,
.s-work__picker button {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  width: 100%;
  min-height: 2.75rem;
  justify-content: space-between;
  padding: var(--s-2);
  border-radius: var(--s-radius-sm);
  font: 520 var(--s-text-sm)/1.45 var(--s-font-mono);
  text-align: left;
  color: var(--s-ink);
  overflow-wrap: anywhere;
}
.s-work__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
}
.s-work__picker .s-work__row button:has(.s-icon),
.s-work__picker > button {
  justify-content: flex-start;
  color: var(--s-stone);
  font-weight: 420;
}
.s-work__picker :is(a, button):hover,
.s-work__picker a[aria-current] {
  background: var(--s-selected);
}
.s-work__picker small,
.s-work__picker .s-icon {
  flex: none;
}
.s-work__picker p {
  padding: var(--s-2);
}
@media (width <= 70rem) {
  .s-work__brand {
    width: 100px;
    margin-right: var(--s-2);
  }
  .s-work__title h1,
  .s-work__links {
    font-size: 12px;
  }
  .s-work__routes {
    scale: 0.72;
    transform-origin: top right;
    right: 5%;
  }
}
@media (width <= 49rem) {
  .s-work {
    --pad: 10px;
  }
  .s-work__links {
    padding-right: var(--s-2);
  }
  .s-work__title {
    padding-inline: var(--s-2);
  }
  .s-work__feedback {
    top: calc(var(--pad) + 105px + env(safe-area-inset-top));
  }
  .s-work__routes {
    display: none;
  }
}
@media (35rem <= width <= 49rem) and (height <= 32rem) {
  .s-work__detail {
    top: calc(112px + env(safe-area-inset-top));
    width: min(54%, 340px);
    max-height: calc(100% - 180px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    padding: var(--pad);
  }
  .s-work__steps {
    /* Clear the zoom controls when all three groups share the bottom row. */
    left: max(50%, 22rem);
  }
}
@media (40rem <= width <= 49rem) and (height <= 32rem) {
  .s-work__steps {
    left: max(50%, 24rem);
    width: max-content;
  }
}
@media (width >= 35rem) and (height <= 32rem) {
  /* Side-by-side leaves too little room for a relationship's heading,
     endpoint labels and its explanation. Give the same paper the space
     between the persistent header and navigation in short windows. */
  .s-work__detail.is-step {
    --focus-landscape-height: calc(
      100% - 124px - var(--pad) - var(--pad) - env(safe-area-inset-top) -
        env(safe-area-inset-bottom)
    );
    top: calc(var(--pad) + 62px + env(safe-area-inset-top));
    left: max(var(--pad), env(safe-area-inset-left));
    right: max(var(--pad), env(safe-area-inset-right));
    width: calc(
      100% - max(var(--pad), env(safe-area-inset-left)) -
        max(var(--pad), env(safe-area-inset-right))
    );
    max-height: var(--focus-landscape-height);
    translate: none;
    padding: var(--s-4);
  }
  .s-work__detail.is-step.is-paged {
    height: var(--focus-landscape-height);
  }
}
@media (width < 35rem), (width <= 49rem) and (height > 32rem) {
  /* Let the actual step controls size their own row. No steps means
     the row collapses. The lower toolbar remains available in either case. */
  .s-work__stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: min(42%, max(34%, 220px + env(safe-area-inset-top))) minmax(
        0,
        1fr
      ) auto calc(var(--pad) + 60px + env(safe-area-inset-bottom));
  }
  .s-work__sheet {
    grid-area: 2/1;
    display: grid;
    grid-template: minmax(0, 1fr)/minmax(0, 1fr);
    margin: 0 max(var(--s-2), env(safe-area-inset-right)) var(--s-3)
      max(var(--s-2), env(safe-area-inset-left));
    pointer-events: none;
  }
  /* If even one line cannot fit under the title and relation endpoints,
     use the space between the persistent controls instead of shrinking
     the teaching text or leaving an unreadable clipped frame. */
  .s-work__sheet:has(> .s-work__detail.is-roomy) {
    position: absolute;
    grid-area: auto;
    inset: calc(108px + env(safe-area-inset-top)) max(var(--s-2), env(safe-area-inset-right))
      calc(140px + env(safe-area-inset-bottom)) max(var(--s-2), env(safe-area-inset-left));
    margin: 0;
    z-index: 1;
  }
  .s-work__sheet .s-work__detail {
    position: relative;
    inset: auto;
    width: auto;
    min-height: 0;
    max-height: 100%;
    align-self: end;
    padding: var(--s-5);
    pointer-events: auto;
  }
  .s-work__sheet .s-work__detail.is-compact {
    --focus-title-size: 21px;
    --focus-body-size: 16px;
    --focus-detail-size: 16px;
    padding: 14px;
  }
  .s-work__sheet .s-work__detail.is-paged {
    height: 100%;
  }
  .s-work__steps {
    position: static;
    grid-area: 3/1;
    translate: none;
    z-index: 1;
    justify-self: center;
    width: max-content;
    max-width: calc(100% - var(--pad) - var(--pad));
    min-width: 0;
  }
}
@media (width <= 34rem) {
  .s-work {
    --pad: 6px;
  }
  .s-work__brand {
    width: 93px;
    margin-inline: var(--s-2) var(--s-3);
  }
  .s-work__tools {
    gap: 2px;
  }
  .s-work__bar {
    flex-wrap: wrap;
  }
  .s-work__title {
    flex-basis: 100%;
    order: 2;
  }
  .s-work__title::before {
    display: none;
  }
  .s-work__stage :deep(.s-board-scene:not(:has(.is-editing)) .vue-flow__viewport) {
    mask-image: linear-gradient(
      to bottom,
      transparent calc(86px + env(safe-area-inset-top)),
      black calc(110px + env(safe-area-inset-top))
    );
  }
  .s-work__place {
    top: calc(102px + env(safe-area-inset-top));
  }
  .s-work__tools .s-work__pill {
    padding: 2px;
    gap: 0;
  }
  .s-work__tools :deep(.s-button) {
    padding: 0;
    width: var(--s-control-sm);
  }
}
</style>
