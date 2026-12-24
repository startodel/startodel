<script setup lang="ts">
import { isUuid, type BoardBatch, type BoardChangeSummary } from "@startodel/core";
import { onBeforeRouteLeave, onBeforeRouteUpdate } from "vue-router";
import type { BoardResize } from "../../ui-types/board-resize";
import type { BoardPoint } from "../../ui-types/board-scene";
import {
  type BoardScene,
  elementOperation,
  reconcileBoardView,
  type BoardDraft,
  type BoardShareAction,
  type BoardSharing,
  type BoardDetails,
  type BoardView,
  type BoardStatus,
} from "../../ui-types/board-workspace";

definePageMeta({ layout: "focus", boardWorkspace: true });
const id = String(useRoute().params.id);

const { user } = useUserSession();
const { t } = useI18n();
const logout = useLogout();
useHead({ title: t("boards.mine") });
const fetchBoard = useRequestFetch();
const path = `/api/boards/${id}` as const;
const {
  data: scene,
  error,
  refresh,
} = await useAsyncData("board:" + id, async () =>
  isUuid(id) ? await fetchBoard(`${path}/scene`, { retry: 0, timeout: 15000 }) : null,
);
// Render the same private 404 for invalid, absent and foreign IDs. Nuxt's global
// error renderer replaces the private no-store header on an unhandled 404.
const missing = computed(() => !isUuid(id) || error.value?.statusCode === 404);
if (import.meta.server && missing.value) setResponseStatus(useRequestEvent()!, 404);
const workspace = useTemplateRef<{ newCardPosition(): BoardPoint | undefined }>("workspace");
const draft = ref<BoardDraft>();
const status = ref<BoardStatus>("saved");
const waiting = ref(false);
const details = shallowRef<BoardDetails>();
const detailsFailed = ref(false);
const viewKey = user.value!.id + ":" + id;
const views = useState<Record<string, BoardView>>("board-views", () => ({}));
const view = ref<BoardView>(views.value[viewKey] ?? {});
// Only camera coordinates, step position and selection survive a remount in this tab.
if (import.meta.client) {
  // Reload the same history entry at its overview. Never persist Board text,
  // selection or the intermediate zoom from an inspection or step.
  const saved = window.history.state?.boardCamera;
  if (
    !view.value.viewport &&
    saved?.key === viewKey &&
    saved.width === window.innerWidth &&
    saved.height === window.innerHeight &&
    [saved.x, saved.y, saved.zoom].every(Number.isFinite) &&
    saved.zoom >= 0.15 &&
    saved.zoom <= 3
  )
    view.value.viewport = { x: saved.x, y: saved.y, zoom: saved.zoom };
  views.value[viewKey] = view.value;
}
function rememberCamera() {
  const camera = view.value.focus ? view.value.focus.overview : view.value.viewport;
  if (
    !camera ||
    window.history.state?.current !==
      window.location.pathname + window.location.search + window.location.hash
  )
    return;
  const { x, y, zoom } = camera;
  window.history.replaceState(
    {
      ...window.history.state,
      boardCamera: {
        key: viewKey,
        width: window.innerWidth,
        height: window.innerHeight,
        x,
        y,
        zoom,
      },
    },
    "",
  );
}
// Vue Flow delivers the final transform after the gesture or transition.
// Saving it on pagehide is too late for a browser reload.
watch(() => view.value.viewport, rememberCamera, { flush: "post" });
let inspection = 0;
watch(
  [() => view.value.selected, () => view.value.focus, () => scene.value?.revision, draft],
  () => {
    inspection++;
    details.value = undefined;
    detailsFailed.value = false;
  },
);
async function inspect() {
  const target = view.value.selected;
  if (!target || view.value.focus || draft.value) return;
  const token = ++inspection;
  detailsFailed.value = false;
  if (details.value) {
    details.value = undefined;
    return;
  }
  try {
    const { presenterNote, revision } = await $fetch(`${path}/notes/${target}`, {
      retry: 0,
      timeout: 15000,
    });
    if (token === inspection && revision === scene.value?.revision)
      details.value = { presenterNote };
  } catch {
    if (token === inspection) detailsFailed.value = true;
  }
}

// An undo can remove a selected item or a step during a live refresh or a remount.
watch(
  scene,
  (current) => {
    if (current) reconcileBoardView(view.value, current);
  },
  { immediate: true },
);

const history = shallowRef<BoardChangeSummary[] | "failed">();
let historyRequest = 0;
async function loadHistory() {
  const request = ++historyRequest;
  history.value = undefined;
  try {
    const result = await $fetch(`${path}/changes`, { retry: 0, timeout: 15000 });
    if (request === historyRequest)
      history.value = result.revision === scene.value?.revision ? result.items : "failed";
  } catch {
    if (request === historyRequest) history.value = "failed";
  }
}
function undo(targetRevision: number) {
  if (!scene.value || pending || draft.value || dragging.value !== undefined) return;
  submit([{ op: "undo", targetRevision }], scene.value.revision);
}

const sharing = shallowReactive<BoardSharing>({ busy: false });
async function share(action?: BoardShareAction) {
  if (sharing.busy) return;
  sharing.busy = true;
  sharing.problem = undefined;
  const options = { retry: 0, timeout: 15000 };
  try {
    if (action && "review" in action) {
      const result = await $fetch(`${path}/publish`, {
        ...options,
        method: "POST",
        body: { review: action.review, confirm: true, acceptTerms: action.agree || undefined },
      });
      if ("revoked" in result && result.revoked) sharing.problem = "stale";
    } else if (action) {
      await $fetch(`${path}/revoke`, { ...options, method: "POST", body: action });
    }
    sharing.links = await $fetch(`${path}/publications`, options);
  } catch (error) {
    sharing.links = undefined;
    sharing.problem = (error as { status?: number }).status === 409 ? "stale" : "failed";
  } finally {
    sharing.busy = false;
  }
}

const dragging = ref<number>();
function install(current: BoardScene) {
  if (scene.value && current.revision < scene.value.revision) return scene.value;
  scene.value = current;
  return current;
}
useBoardSync(
  path,
  () => (user.value ? scene.value?.revision : undefined),
  () => dragging.value !== undefined || ["saving", "uncertain", "refresh"].includes(status.value),
  install,
);

let pending: BoardBatch | undefined;
let baseRevision = 0;
let original = "";
let saving: Promise<boolean> | undefined;
let navigation = 0;
let resolveLeave: ((allow: boolean) => void) | undefined;
function dirty() {
  const d = draft.value;
  return (
    !!pending ||
    (!!d && (d.kind === "rename" ? d.name.trim() !== original : JSON.stringify(d) !== original))
  );
}
function unload(event: BeforeUnloadEvent) {
  if (dirty()) {
    event.preventDefault();
    event.returnValue = true;
  }
}
onMounted(() => {
  window.addEventListener("beforeunload", unload);
  rememberCamera();
});
onBeforeUnmount(() => {
  window.removeEventListener("beforeunload", unload);
  inspection++;
  navigation++;
  resolveLeave?.(false);
});
function decide(allow: boolean) {
  waiting.value = false;
  resolveLeave?.(allow);
  resolveLeave = undefined;
}
async function canLeave(): Promise<boolean> {
  const attempt = ++navigation;
  // Only the most recent destination may resume after an outstanding receipt.
  if (saving) return (await saving) && attempt === navigation;
  if (!dirty()) return true;
  if (pending) return false;
  decide(false);
  waiting.value = true;
  return new Promise((resolve) => {
    resolveLeave = resolve;
  });
}
onBeforeRouteLeave(canLeave);
onBeforeRouteUpdate(canLeave);
async function signOut() {
  if (await canLeave()) await logout();
}
function edit(next: BoardDraft) {
  if (!scene.value || pending || draft.value || dragging.value !== undefined) return;
  status.value = "saved";
  baseRevision = scene.value.revision;
  draft.value = next;
  original = next.kind === "rename" ? next.name : JSON.stringify(next);
}
function cancel(leave = false) {
  if (pending || saving) return;
  draft.value = undefined;
  status.value = "saved";
  decide(leave);
}
function remove() {
  const d = draft.value;
  if (!d || pending || !("id" in d) || !d.id || status.value === "conflict") return;
  submit(
    [
      {
        op: d.kind === "node" ? "removeNode" : d.kind === "edge" ? "removeEdge" : "removeFocusStep",
        id: d.id,
      },
    ],
    baseRevision,
  );
}
function save() {
  const d = draft.value;
  if (!d || pending || saving) return;
  if (d.kind === "rename") {
    if (!d.name.trim()) return;
    if (d.name.trim() === original) return cancel(true);
    submit([{ op: "renameBoard", name: d.name.trim() }], baseRevision);
  } else {
    if (status.value === "conflict") return;
    if (!dirty()) return cancel(true);
    if (d.kind === "node" && !d.id) return retry();
    submit([elementOperation(d)], baseRevision);
  }
}
function resize(result?: BoardResize) {
  const base = dragging.value;
  dragging.value = undefined;
  if (!result || !scene.value || pending || draft.value) return;
  const { id, size, position } = result;
  const node = scene.value.nodes.find((n) => n.id === id);
  if (!node) return;
  const ops: BoardBatch["ops"] = [{ op: "resizeNode", id, ...size }];
  // North and west change the origin. Commit both fields as one undoable gesture.
  if (node.position.x !== position.x || node.position.y !== position.y)
    ops.push({ op: "moveNode", id, ...position });
  scene.value = {
    ...scene.value,
    nodes: scene.value.nodes.map((n) => (n.id === id ? { ...n, size, position } : n)),
  };
  submit(ops, base ?? scene.value.revision);
}
function move(target: string, position: BoardPoint) {
  const base = dragging.value;
  dragging.value = undefined;
  if (!scene.value || pending || draft.value) return;
  const node = scene.value.nodes.find((n) => n.id === target);
  if (!node || (node.position.x === position.x && node.position.y === position.y)) return;
  scene.value = {
    ...scene.value,
    nodes: scene.value.nodes.map((n) => (n.id === target ? { ...n, position } : n)),
  };
  view.value.selected = target;
  submit([{ op: "moveNode", id: target, ...position }], base ?? scene.value.revision);
}
function submit(ops: BoardBatch["ops"], base: number) {
  pending = { ops, baseRevision: base, requestId: crypto.randomUUID() };
  retry();
}

// A lost POST reply must replay the original intent. A known receipt only needs another GET.
let outcome: "saved" | "conflict" | "resizeConflict" | "rejected" | "undoBlocked" | undefined;
function retry() {
  if (saving) return;
  const batch = pending;
  status.value = "saving";
  saving = commit(batch).finally(() => {
    saving = undefined;
  });
}
async function commit(batch: BoardBatch | undefined, canReposition = true): Promise<boolean> {
  // No pending receipt means a new automatic placement. Lock the editor and
  // let the latest scene render before measuring, including after a stale POST.
  if (!batch) {
    await nextTick();
    const d = draft.value;
    const position = workspace.value?.newCardPosition();
    if (!scene.value || d?.kind !== "node" || d.id || !position) {
      status.value = "rejected";
      decide(false);
      return false;
    }
    batch = {
      requestId: crypto.randomUUID(),
      baseRevision: scene.value.revision,
      ops: [elementOperation({ ...d, position })],
    };
    pending = batch;
  }
  const first = batch.ops[0]!;
  if (!outcome) {
    try {
      await $fetch(`/api/boards/${id}/changes`, {
        method: "POST",
        body: batch,
        headers: first.op === "addNode" ? { "x-startodel-board-placement": "auto" } : undefined,
        retry: 0,
        timeout: 15000,
      });
      outcome = "saved";
    } catch (error) {
      const response = (error as { response?: { status: number; _data?: { code?: string } } })
        .response;
      if (!response || response.status >= 500 || response.status === 408) {
        status.value = "uncertain";
        decide(false);
        return false;
      }
      outcome =
        batch.ops[0]?.op === "undo" && response.status === 409
          ? "undoBlocked"
          : batch.ops[0]?.op === "resizeNode" && response.status === 409
            ? "resizeConflict"
            : response._data?.code === "STALE" ||
                (response.status === 409 &&
                  draft.value &&
                  !(draft.value.kind === "node" && !draft.value.id) &&
                  draft.value.kind !== "rename")
              ? "conflict"
              : "rejected";
    }
  }
  try {
    const current = install(await $fetch(`${path}/scene`, { retry: 0, timeout: 15000 }));
    if (outcome === "conflict" && first.op === "addNode") {
      // Only a definite rejection can use a new request ID. Bound retries if
      // writers keep racing, leaving the original text ready for manual save.
      if (canReposition) {
        outcome = undefined;
        pending = undefined;
        return commit(undefined, false);
      }
      outcome = "rejected";
    }
    if (outcome === "saved") {
      // Don't pan the user away from their view to inspect a displaced card.
      if (
        first.op === "addNode" &&
        draft.value?.kind === "node" &&
        first.x === draft.value.position.x &&
        first.y === draft.value.position.y
      )
        view.value.selected = first.id;
      draft.value = undefined;
    } else if (draft.value?.kind === "rename") {
      baseRevision = current.revision;
      original = current.name;
    }
    const ok = outcome === "saved";
    status.value = outcome;
    outcome = undefined;
    pending = undefined;
    decide(ok);
    return ok;
  } catch {
    status.value = "refresh";
    decide(false);
    return false;
  }
}
</script>
<template>
  <main v-if="missing" class="s-page s-stack">
    <h1 class="s-title">{{ $t("common.notFound") }}</h1>
    <UiButton to="/boards">{{ $t("boards.mine") }}</UiButton>
  </main>
  <UiBoardWorkspace
    v-else-if="scene && user"
    ref="workspace"
    v-model:draft="draft"
    v-model:view="view"
    :scene="scene"
    :user="user"
    :status="status"
    :history="history"
    @history="loadHistory"
    :sharing="sharing"
    @share="share"
    @undo="undo"
    :waiting="waiting"
    :before-switch="canLeave"
    :details="details"
    :details-failed="detailsFailed"
    @inspect="inspect"
    @edit="edit"
    @cancel="cancel"
    @save="save"
    @remove="remove"
    @retry="retry"
    @stay="decide(false)"
    @drag-start="dragging = scene.revision"
    @move="move"
    @resize="resize"
    @logout="signOut"
  />
  <UiNotice v-else-if="error" tone="danger" :title="$t('boards.load')">
    <template #actions
      ><UiButton @click="refresh()">{{ $t("common.retry") }}</UiButton
      ><UiButton to="/boards">{{ $t("boards.mine") }}</UiButton></template
    >
  </UiNotice>
  <UiSkeletonList v-else />
</template>
