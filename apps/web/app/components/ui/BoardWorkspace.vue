<script setup lang="ts">
import type { BoardChangeSummary } from "@startodel/core";
import type { NavUser } from "../../ui-types/nav";
import type { BoardPoint, BoardCameraRequest } from "../../ui-types/board-scene";
import {
  notePosition,
  type BoardDetails,
  type BoardDraft,
  type BoardListing,
  type BoardScene,
  type BoardShareAction,
  type BoardSharing,
  type BoardStatus,
  type BoardView,
} from "../../ui-types/board-workspace";

const props = defineProps<{
  scene: BoardScene;
  user?: NavUser;
  list?: BoardListing;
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
  load: [];
  share: [action?: BoardShareAction];
  history: [];
  undo: [revision: number];
  logout: [];
  inspect: [];
  dragStart: [];
  move: [id: string, position: BoardPoint];
  edit: [kind: BoardDraft["kind"]];
  cancel: [leave?: boolean];
  save: [position?: BoardPoint];
  retry: [];
  stay: [];
}>();
const draft = defineModel<BoardDraft>("draft");
const view = defineModel<BoardView>("view", { required: true });
const workspace = useTemplateRef("workspace");
const stage = useTemplateRef("stage");
const title = useTemplateRef("title");
const label = useTemplateRef("label");
const rename = useTemplateRef("rename");
const cameraRequest = shallowRef<BoardCameraRequest>();
const switching = ref(false);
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
function describeChange(item: Extract<BoardChangeSummary, { kind: "graph" }>) {
  const parts = [];
  if (item.nodes) parts.push(t("boards.addedCards", { count: item.nodes }));
  if (item.edges) parts.push(t("boards.addedEdges", { count: item.edges }));
  if (item.steps) parts.push(t("boards.addedSteps", { count: item.steps }));
  if (item.moves) parts.push(t("boards.moves", { count: item.moves }));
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
  if (edge) return edge;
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
    if (adjacent) return adjacent;
  }
});
const activePath = computed(() => {
  if (currentStep.value) return connection.value ? [connection.value.id] : [];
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
  cameraRequest.value = {
    targetId: connection.value?.id ?? target.targetId,
    right: dock ? 0 : stageBox.right - card.left,
    bottom: dock ? stageBox.bottom - card.top + 20 : 88,
  };
}
function focusStep(index: number) {
  const next = props.scene.steps[index];
  if (!next || draft.value || locked.value) return;
  const sameTarget = currentStep.value?.targetId === next.targetId;
  const overview = view.value.focus ? view.value.focus.overview : view.value.viewport;
  view.value.focus = { stepId: next.id, overview: overview && { ...overview } };
  view.value.selected = next.targetId;
  outline.value = false;
  if (!sameTarget) void frameStep();
}
function advance(delta: number) {
  const count = props.scene.steps.length;
  focusStep(step.value < 0 && delta < 0 ? count - 1 : (step.value + count + delta) % count);
}
function overview() {
  if (view.value.focus) {
    view.value.viewport = view.value.focus.overview;
    cameraRequest.value = { restore: view.value.viewport };
  }
  view.value.focus = undefined;
  view.value.selected = undefined;
}
// Fetch only for a deliberate inspection. Step navigation never opens
// private notes or fetches source metadata.
watch(
  [manual, selected],
  ([open]) => {
    if (props.user && open && !props.details && !locked.value) emit("inspect");
  },
  { flush: "post" },
);
const valid = computed(() => {
  const d = draft.value;
  return d?.kind === "rename" ? !!d.name.trim() : !!d?.label.trim() && !!d.explanation.trim();
});
const noRoom = ref(false);
function save() {
  if (!valid.value || locked.value) return;
  if (draft.value?.kind === "rename") return emit("save");
  const { x, y, zoom } = view.value.viewport ?? { x: 0, y: 0, zoom: 1 };
  const position = notePosition(
    props.scene.nodes,
    {
      x: (stage.value!.clientWidth / 2 - x) / zoom,
      y: (stage.value!.clientHeight / 2 - y) / zoom,
    },
    props.scene.edges,
  );
  noRoom.value = !position;
  if (position) emit("save", position);
}
function key(event: KeyboardEvent) {
  if (event.isComposing || locked.value) return;
  if (event.key === "Escape") emit("cancel");
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    save();
  }
}
function select(id?: string) {
  outline.value = false;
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
    if (kind === "rename") title.value?.focus();
    else if (kind === "note") label.value?.focus();
    else if (old === "rename") rename.value?.focus();
  },
  { flush: "post" },
);
watch(switching, (open) => {
  if (open && !props.list?.items.length) emit("load");
});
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
    switching.value ||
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
  if (props.user && manual.value) emit("inspect");
  supported.value = !!document.fullscreenEnabled;
  syncFull();
  document.addEventListener("fullscreenchange", syncFull);
  document.addEventListener("keydown", navigateSteps);
});
onBeforeUnmount(() => {
  clearTimeout(savedTimer);
  document.removeEventListener("fullscreenchange", syncFull);
  document.removeEventListener("keydown", navigateSteps);
});
</script>
<template>
  <main ref="workspace" class="s-work" :class="{ 's-work--reader': !user }">
    <div class="s-work__bar">
      <NuxtLinkLocale
        class="s-work__brand"
        :to="user ? (samplePath ?? '/dashboard') : '/'"
        :aria-label="user ? $t('nav.dashboard') : $t('brand')"
        :title="user ? $t('nav.dashboard') : $t('brand')"
      >
        <img class="s-work__light" src="/brand/logo.svg" alt="" width="135" height="23" />
        <img class="s-work__dark" src="/brand/logo-dark.svg" alt="" width="135" height="23" />
      </NuxtLinkLocale>
      <div v-if="user" class="s-work__links">
        <UiButton
          :to="samplePath ?? '/boards'"
          icon="chevron-left"
          variant="ghost"
          size="sm"
          :label="$t('boards.mine')"
          >{{ $t("boards.mine") }}</UiButton
        >
      </div>
      <div v-if="draft?.kind === 'rename'" class="s-work__title" @keydown.stop="key">
        <UiInput
          ref="title"
          v-model="draft.name"
          :aria-label="$t('boards.name')"
          maxlength="100"
          :disabled="locked"
        />
        <UiButton
          variant="primary"
          icon="check"
          :disabled="locked || !valid"
          :label="$t('common.save')"
          :title="$t('common.save')"
          @click="save"
        />
        <UiButton
          variant="ghost"
          icon="x"
          :disabled="locked"
          :label="$t('common.cancel')"
          :title="$t('common.cancel')"
          @click="$emit('cancel')"
        />
      </div>
      <div v-else class="s-work__title">
        <h1 :title="scene.name">{{ scene.name }}</h1>
        <button
          type="button"
          v-if="user"
          ref="rename"
          class="s-work__rename"
          :aria-label="$t('boards.rename')"
          :title="$t('boards.rename')"
          :disabled="locked || !!draft"
          @click="$emit('edit', 'rename')"
        >
          <UiIcon name="exercise" />
        </button>
      </div>
      <UiPopover
        v-if="user && list"
        v-model:open="switching"
        :title="$t('boards.switch')"
        align="start"
      >
        <template #trigger
          ><UiButton
            variant="ghost"
            size="sm"
            icon="chevron-down"
            :label="$t('boards.switch')"
            :title="$t('boards.switch')"
        /></template>
        <div class="s-work__picker">
          <NuxtLinkLocale
            v-for="item in list.items"
            :key="item.id"
            :to="samplePath ?? '/boards/' + item.id"
            :aria-current="item.id === scene.id ? 'page' : undefined"
            @click="switching = false"
          >
            <span>{{ item.name }}</span><small class="s-label">#{{ item.id.slice(-6) }}</small>
          </NuxtLinkLocale>
          <UiSkeletonList v-if="list.loading" />
          <UiButton v-else-if="list.more" block @click="$emit('load')">{{
            list.failed ? $t("common.retry") : $t("boards.more")
          }}</UiButton>
        </div>
      </UiPopover>
      <div class="s-work__tools">
        <UiButton
          v-if="user && scene.nodes.length"
          size="sm"
          icon="plus"
          class="s-work__add"
          :label="$t('boards.note')"
          :disabled="locked || !!draft"
          @click="$emit('edit', 'note')"
          >{{ $t("boards.note") }}</UiButton
        >
        <div class="s-work__pill">
          <UiButton
            size="sm"
            variant="ghost"
            :label="$t('nav.theme')"
            :title="$t('nav.theme')"
            @click="toggleTheme"
          >
            <UiIcon class="s-work__light" name="moon" :size="18" />
            <UiIcon class="s-work__dark" name="sun" :size="18" />
          </UiButton>
          <UiLanguageSwitcher :before-switch="beforeSwitch" />
          <UiButton
            v-if="supported"
            size="sm"
            variant="ghost"
            icon="fit"
            :aria-pressed="fullscreen"
            :label="fullscreen ? $t('boards.window') : $t('boards.full')"
            :title="fullscreen ? $t('boards.window') : $t('boards.full')"
            @click="toggleFull"
          />
        </div>
        <UiNavAccount v-if="user" top-bar floating :user="user" @logout="$emit('logout')" />
      </div>
    </div>
    <div v-if="waiting || status !== 'saved' || fullError" class="s-work__feedback">
      <UiNotice v-if="fullError" tone="warning" :title="$t('boards.noFull')"
        ><template #actions
          ><UiButton icon="x" :label="$t('common.cancel')" @click="fullError = false" /></template
      ></UiNotice>
      <UiNotice v-if="status === 'saving'" :title="$t('boards.saving')" icon="clock" />
      <UiNotice
        v-else-if="status === 'uncertain' || status === 'refresh'"
        tone="danger"
        :title="status === 'refresh' ? $t('boards.refresh') : $t('boards.uncertain')"
      >
        <template #actions
          ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
        >
      </UiNotice>
      <UiNotice
        v-else-if="status === 'conflict' || status === 'rejected' || status === 'undoBlocked'"
        tone="warning"
        :title="
          status === 'undoBlocked'
            ? $t('boards.undoBlocked')
            : status === 'rejected'
              ? $t('boards.rejected')
              : draft?.kind === 'rename'
                ? $t('boards.conflict', { name: scene.name })
                : $t('boards.moved')
        "
      >
        <template #actions>
          <UiButton v-if="draft && status === 'conflict'" :disabled="!valid" @click="save">{{
            $t("boards.resubmit")
          }}</UiButton>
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
    <section ref="stage" class="s-work__stage">
      <UiBoardCanvas
        workspace
        :label="scene.name"
        :nodes="scene.nodes"
        :edges="scene.edges"
        :selected="view.selected"
        :active-path="activePath"
        :camera-request="cameraRequest"
        :stepping="!!currentStep"
        :readonly="!user || locked || !!draft"
        :initial-viewport="view.viewport"
        @viewport="view.viewport = $event"
        @select="select"
        @drag-start="$emit('dragStart')"
        @move="(id, p) => $emit('move', id, p)"
      />
      <div v-if="draft?.kind === 'note'" class="s-work__paper s-work__compose" @keydown.stop="key">
        <UiField :label="$t('boards.note')"
          ><UiInput ref="label" v-model="draft.label" :disabled="locked" maxlength="64" required
        /></UiField>
        <UiField :label="$t('boards.explanation')"
          ><UiTextarea
            v-model="draft.explanation"
            :disabled="locked"
            maxlength="400"
            :rows="3"
            required
        /></UiField>
        <UiNotice v-if="noRoom" tone="warning" :title="$t('boards.noRoom')" />
        <div class="s-work__actions">
          <UiButton variant="primary" :disabled="locked || !valid" @click="save">{{
            $t("common.save")
          }}</UiButton>
          <UiButton variant="ghost" :disabled="locked" @click="$emit('cancel')">{{
            $t("common.cancel")
          }}</UiButton>
        </div>
      </div>
      <div v-else-if="user && !scene.nodes.length" class="s-work__start">
        <UiButton icon="plus" :disabled="locked" @click="$emit('edit', 'note')">{{
          $t("boards.first")
        }}</UiButton>
      </div>
      <div v-else-if="selected && !draft" ref="sheet" class="s-work__sheet">
        <section
          :key="currentStep ? 'step:' + currentStep.id : selected.id"
          ref="explanation"
          tabindex="-1"
          class="s-work__paper s-work__detail"
          :class="{
            'is-step': currentStep,
            'is-manual': manual,
            'is-west': west && manual,
          }"
          aria-live="polite"
          :aria-label="selected.content.label"
        >
          <UiBoardInspector
            :scene="scene"
            :item="selected"
            :step="currentStep"
            :details="details"
            :details-failed="detailsFailed"
            @retry="$emit('inspect')"
            @follow="select"
            @close="overview"
          />
        </section>
      </div>
      <div
        v-if="!selected && routes.length > 1"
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
          :label="step < 0 ? $t('boards.steps') : $t('boards.overview')"
          :disabled="!!draft || locked"
          @click="step < 0 ? advance(1) : overview()"
        >
          <template v-if="step < 0">{{ $t("boards.steps") }}</template>
          <template v-else
            >{{ $t("boards.overview") }} · {{ step + 1 }} / {{ scene.steps.length }}</template
          >
        </UiButton>
        <UiButton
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
          v-if="user && status === 'saved' && !draft"
          class="s-label"
          :class="{ 's-sr': !justSaved }"
          role="status"
          ><UiIcon name="check" :size="14" />{{ $t("boards.saved") }}</span
        >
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
            <template v-if="scene.steps.length">
              <p class="s-eyebrow">{{ $t("boards.steps") }}</p>
              <button
                v-for="(s, index) in scene.steps"
                :key="s.id"
                type="button"
                :disabled="!!draft || locked"
                @click="focusStep(index)"
              >
                {{ s.label }}
              </button>
            </template>
            <p class="s-eyebrow">{{ $t("boards.cards") }}</p>
            <div v-for="n in scene.nodes" :key="n.id">
              <button type="button" @click="select(n.id)">{{ n.content.label }}</button>
              <button
                v-for="e in scene.edges.filter((edge) => edge.from === n.id)"
                :key="e.id"
                type="button"
                @click="select(e.id)"
              >
                <UiIcon name="arrow-right" /><span
                  >{{ e.content.label }} ·
                  {{ scene.nodes.find((node) => node.id === e.to)?.content.label }}</span
                >
              </button>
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
.s-work__brand {
  display: flex;
  align-items: center;
  min-height: 44px;
  width: 135px;
  margin-right: var(--s-4);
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
  position: relative;
  margin-right: var(--s-2);
}
.s-work__links::before {
  content: "";
  position: absolute;
  height: 18px;
  top: 50%;
  translate: 0 -50%;
  border-left: 1px solid var(--s-divider);
}
.s-work__links :deep(.s-button) {
  color: var(--s-muted);
}
.s-work__title {
  min-width: 0;
  flex: 0 1 auto;
  max-width: clamp(124px, 100vw - 856px, 375px);
}
.s-work__title:has(.s-input) {
  flex: 1;
  max-width: 28rem;
}
.s-work__title h1 {
  font: 490 12px/1.55 var(--s-font-mono);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.s-work__title .s-input {
  flex: 1;
  min-width: 0;
}
.s-work__rename {
  flex: none;
  display: grid;
  place-items: center;
  width: var(--s-control-sm);
  height: var(--s-control-sm);
  color: var(--s-muted);
  border-radius: var(--s-radius-pill);
}
.s-work__rename:hover {
  background: var(--s-hover);
  color: var(--s-copper);
}
.s-work__tools {
  margin-left: auto;
  gap: 14px;
}
.s-work__pill,
.s-work__stage :deep(.s-zoom-controls),
.s-work__outline,
.s-work__tools .s-work__add {
  padding: 4px;
  border: 1px solid var(--s-line);
  box-shadow: var(--s-shadow-lift);
  border-radius: var(--s-radius-pill);
  background: var(--s-raised);
  gap: 1px;
}
.s-work__tools .s-work__add {
  min-height: 44px;
  gap: var(--s-2);
  padding: 0 17px;
  color: var(--s-copper);
  font-weight: 590;
}
.s-work__tools .s-work__add:hover {
  background: var(--s-hover);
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
.s-work__foot .s-work__outline {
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
.s-work__paper,
.s-work__start {
  position: absolute;
  display: grid;
  gap: var(--s-3);
  overflow: auto;
  max-height: calc(100% - var(--s-8));
  width: min(25rem, 100% - var(--s-6));
  left: 50%;
  top: 50%;
  translate: -50% -50%;
}
.s-work__paper {
  padding: var(--s-5);
  background: var(--s-raised);
  border-radius: var(--s-radius-md);
  border: 1px solid var(--s-line);
  box-shadow: var(--s-shadow-lift);
  overflow-wrap: anywhere;
}
.s-work__start {
  justify-items: center;
  gap: var(--s-5);
  text-align: center;
}
.s-work__start h2 {
  font: 520 var(--s-text-2xl)/1.3 var(--s-font-read);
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
.s-work__picker button + button {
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
  .s-work__tools {
    gap: var(--s-2);
  }
  .s-work__brand {
    margin-right: var(--s-2);
  }
  .s-work__title {
    max-width: calc(100vw - 645px);
  }
  .s-work__links :deep(.s-button__text),
  .s-work__tools :deep(.s-work__add .s-button__text) {
    display: none;
  }
  .s-work__tools .s-work__add {
    width: 44px;
    padding: 0;
  }
  .s-work__links :deep(.s-button) {
    padding: 0;
    width: 44px;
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
  .s-work__bar {
    flex-wrap: wrap;
  }
  .s-work__brand {
    width: 104px;
  }
  .s-work__tools {
    order: 1;
  }
  .s-work__links,
  .s-work__title,
  .s-work__bar > :deep(.s-button) {
    order: 2;
  }
  .s-work__title {
    flex: 1;
    max-width: none;
  }
  .s-work--reader .s-work__title {
    flex-basis: 100%;
    padding: var(--s-2);
  }
  .s-work__title:has(.s-input) {
    max-width: none;
  }
  .s-work__links {
    margin-left: 0;
    margin-right: 0;
  }
  .s-work__links::before {
    display: none;
  }
  .s-work__bar::after {
    content: "";
    order: 1;
    flex-basis: 100%;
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
  .s-work__steps {
    position: static;
    grid-area: 3/1;
    translate: none;
    z-index: 1;
    justify-self: center;
    width: max-content;
  }
}
@media (width <= 34rem) {
  .s-work {
    --pad: 6px;
  }
  .s-work__brand {
    width: 93px;
    margin: 0;
  }
  .s-work__tools {
    gap: 2px;
  }
  .s-work__tools .s-work__add {
    position: absolute;
    right: 0;
    top: 54px;
    width: 40px;
    min-height: 40px;
  }
  .s-work__bar:has(.s-work__add) > :deep(.s-button) {
    margin-right: 44px;
  }
  .s-work__tools .s-work__pill {
    padding: 2px;
    gap: 0;
  }
  .s-work__tools :deep(.s-button) {
    padding: 0;
    width: var(--s-control-sm);
  }

  .s-work__bar:has(.s-work__add) .s-work__title {
    max-width: calc(100% - 136px);
  }
}
</style>
