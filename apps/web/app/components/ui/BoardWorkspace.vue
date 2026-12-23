<script setup lang="ts">
import type { NavUser } from "../../ui-types/nav";
import type { BoardPoint } from "../../ui-types/board-scene";
import {
  notePosition,
  type BoardDetails,
  type BoardDraft,
  type BoardListing,
  type BoardScene,
  type BoardStatus,
  type BoardView,
} from "../../ui-types/board-workspace";

const props = defineProps<{
  scene: BoardScene;
  user: NavUser;
  list: BoardListing;
  status: BoardStatus;
  waiting?: boolean;
  details?: BoardDetails;
  detailsFailed?: boolean;
  beforeSwitch?: () => Promise<boolean>;
  samplePath?: string;
}>();
const emit = defineEmits<{
  load: [];
  logout: [];
  inspect: [];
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
const present = ref(false);
const switching = ref(false);
const outline = ref(false);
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
const route = ref<"all" | "sequence" | "repair">("all");
const activePath = computed(() =>
  props.scene.edges.filter((edge) => edge.kind === route.value).map((edge) => edge.id),
);
const routes = computed(() =>
  (["all", "sequence", "repair"] as const).filter(
    (key) => key === "all" || props.scene.edges.some((e) => e.kind === key),
  ),
);
const step = computed(() => props.scene.steps.findIndex((s) => s.targetId === view.value.selected));
function advance(delta: number) {
  const count = props.scene.steps.length;
  const next = step.value < 0 && delta < 0 ? count - 1 : (step.value + count + delta) % count;
  select(props.scene.steps[next]?.targetId);
}
const source = computed(() => {
  const evidence = props.details?.evidence;
  return evidence && evidence.kind !== "editorial" ? evidence.source : undefined;
});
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
  view.value.selected = id;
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
  if (open && !props.list.items.length) emit("load");
});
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
function escape(event: KeyboardEvent) {
  if (event.key === "Escape" && present.value) present.value = false;
}
onMounted(() => {
  supported.value = !!document.fullscreenEnabled;
  syncFull();
  document.addEventListener("fullscreenchange", syncFull);
  document.addEventListener("keydown", escape);
});
onBeforeUnmount(() => {
  clearTimeout(savedTimer);
  document.removeEventListener("fullscreenchange", syncFull);
  document.removeEventListener("keydown", escape);
});
</script>
<template>
  <main ref="workspace" class="s-work" :class="{ 'is-presenting': present }">
    <div class="s-work__bar">
      <NuxtLinkLocale
        class="s-work__brand"
        :to="samplePath ?? '/dashboard'"
        :aria-label="$t('nav.dashboard')"
        :title="$t('nav.dashboard')"
      >
        <img class="s-work__light" src="/brand/logo.svg" alt="" width="135" height="23" />
        <img class="s-work__dark" src="/brand/logo-dark.svg" alt="" width="135" height="23" />
      </NuxtLinkLocale>
      <template v-if="!present">
        <div class="s-work__links">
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
        <UiPopover v-model:open="switching" :title="$t('boards.switch')" align="start">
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
            v-if="scene.nodes.length"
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
            <UiLanguageSwitcher variant="inline" compact :before-switch="beforeSwitch" />
            <UiButton
              size="sm"
              variant="ghost"
              class="s-work__present"
              icon="eye-off"
              :label="$t('boards.present')"
              :disabled="status !== 'saved' || !!draft"
              @click="present = true"
              >{{ $t("boards.present") }}</UiButton
            >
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
          <UiNavAccount top-bar :user="user" @logout="$emit('logout')" />
        </div>
      </template>
      <UiButton v-else icon="x" size="sm" @click="present = false">{{
        $t("boards.exit")
      }}</UiButton>
    </div>
    <div v-if="!present && (waiting || status !== 'saved' || fullError)" class="s-work__feedback">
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
        v-else-if="status === 'conflict' || status === 'rejected'"
        tone="warning"
        :title="
          status === 'rejected'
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
        :selected="present ? undefined : view.selected"
        :active-path="activePath"
        :clean="present"
        :readonly="present || locked || !!draft"
        :initial-viewport="view.viewport"
        @viewport="view.viewport = $event"
        @select="select"
        @move="(id, p) => $emit('move', id, p)"
      />
      <template v-if="!present">
        <div
          v-if="draft?.kind === 'note'"
          class="s-work__paper s-work__compose"
          @keydown.stop="key"
        >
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
        <div v-else-if="!scene.nodes.length" class="s-work__start">
          <UiButton icon="plus" :disabled="locked" @click="$emit('edit', 'note')">{{
            $t("boards.first")
          }}</UiButton>
        </div>
        <aside v-else-if="selected && !draft" class="s-work__paper s-work__detail">
          <div class="s-work__heading">
            <h2>{{ selected.content.label }}</h2>
            <UiButton
              variant="ghost"
              size="sm"
              icon="x"
              :label="$t('boards.close')"
              @click="select()"
            />
          </div>
          <p>{{ selected.content.explanation }}</p>
          <div v-if="details" class="s-work__evidence">
            <p v-if="source?.kind === 'git'">
              {{ source.repository }} · {{ source.commit }}<br />{{ source.path }} ·
              {{ source.line }}
            </p>
            <p v-else-if="source?.kind === 'web'">
              {{ source.url }}<br />{{ source.date }} {{ source.locator }}
            </p>
            <p v-if="details.presenterNote">{{ details.presenterNote }}</p>
            <p v-if="!source && !details.presenterNote">{{ $t("boards.noDetails") }}</p>
          </div>
          <UiButton v-else size="sm" variant="ghost" icon="info" @click="$emit('inspect')">{{
            detailsFailed ? $t("common.retry") : $t("boards.inspect")
          }}</UiButton>
        </aside>
        <div v-if="routes.length > 2" class="s-work__routes">
          <button
            v-for="r in routes"
            :key="r"
            type="button"
            :aria-pressed="route === r"
            @click="route = r"
          >
            {{
              r === "all"
                ? $t("boards.all")
                : r === "sequence"
                  ? $t("boards.sequence")
                  : $t("boards.repair")
            }}
          </button>
        </div>
        <div v-if="scene.steps.length" class="s-work__steps s-work__pill">
          <UiButton
            size="sm"
            variant="ghost"
            icon="arrow-left"
            :label="$t('boards.previousStep')"
            @click="advance(-1)"
          />
          <UiButton size="sm" variant="ghost" @click="step < 0 ? advance(1) : select()">{{
            step < 0 ? $t("boards.steps") : step + 1 + " / " + scene.steps.length
          }}</UiButton>
          <UiButton
            size="sm"
            variant="ghost"
            icon="arrow-right"
            :label="$t('boards.nextStep')"
            @click="advance(1)"
          />
        </div>
        <div class="s-work__foot">
          <span
            v-if="status === 'saved' && !draft"
            class="s-label"
            :class="{ 's-sr': !justSaved }"
            role="status"
            ><UiIcon name="check" :size="14" />{{ $t("boards.saved") }}</span
          >
          <UiPopover
            v-if="scene.nodes.length"
            v-model:open="outline"
            side="top"
            align="end"
            :title="$t('boards.outline')"
          >
            <template #trigger
              ><UiButton
                size="sm"
                class="s-work__outline"
                icon="list"
                :label="$t('boards.outline')"
                :title="$t('boards.outline')"
            /></template>
            <div class="s-work__picker">
              <template v-if="scene.steps.length">
                <p class="s-eyebrow">{{ $t("boards.steps") }}</p>
                <button
                  v-for="s in scene.steps"
                  :key="s.id"
                  type="button"
                  @click="select(s.targetId)"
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
      </template>
    </section>
  </main>
</template>
<style scoped>
.s-work {
  --pad: 22px;
  position: relative;
  height: var(--s-shell-height, 100dvh);
  min-height: 25rem;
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
  border-radius: 0;
  background-image: radial-gradient(
    circle,
    color-mix(in srgb, var(--s-grid) 50%, transparent) 0.9px,
    transparent 1.15px
  );
}
.s-work__bar,
.s-work__title,
.s-work__tools,
.s-work__pill,
.s-work__heading,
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
.s-work__outline {
  --_h: 46px;
}
.s-work__routes {
  position: absolute;
  right: 9.5%;
  top: max(86px, 11.8%);
  gap: 19px;
}
.s-work__routes button {
  font: 480 12px/1.4 var(--s-font-mono);
  gap: 7px;
  color: var(--s-muted);
  padding: 10px 0;
}
.s-work__routes button::before {
  content: "";
  width: 10px;
  height: 10px;
  box-sizing: border-box;
  border: 1.6px solid currentColor;
  border-radius: 50%;
}
.s-work__routes button[aria-pressed="true"] {
  font-weight: 650;
  color: var(--s-copper);
}
.s-work__routes button[aria-pressed="true"]::before {
  background: currentColor;
}
.s-work__routes button:hover {
  text-decoration: underline;
  text-underline-offset: 5px;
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
.s-work__detail {
  left: auto;
  top: auto;
  right: var(--s-4);
  bottom: 4.5rem;
  translate: 0;
  max-height: min(45%, 22rem);
  width: min(21rem, 100% - var(--s-6));
  padding: var(--s-4);
  gap: var(--s-2);
}
.s-work__detail > .s-button {
  justify-self: start;
  white-space: normal;
}
.s-work__heading {
  justify-content: space-between;
}
.s-work__heading h2 {
  font: 600 var(--s-text-lg)/1.3 var(--s-font-read);
}
.s-work__detail p {
  white-space: pre-wrap;
  font: 400 var(--s-text-md)/1.5 var(--s-font-read);
}
.s-work__evidence {
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-2);
}
.s-work__evidence p {
  font: 450 var(--s-text-xs)/1.6 var(--s-font-mono);
  color: var(--s-muted);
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
.is-presenting .s-work__bar {
  justify-content: space-between;
  top: 10px;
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
  .s-work__tools :deep(.s-work__add .s-button__text),
  .s-work__tools :deep(.s-work__present .s-button__text) {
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
    right: 9%;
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
  .s-work__bar:not(:has(.s-work__tools)) {
    flex-wrap: nowrap;
  }
  .s-work__bar:has(.s-work__tools)::after {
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
  .s-work__detail {
    max-height: 34%;
  }
  .s-work__steps {
    width: max-content;
    bottom: calc(var(--pad) + 60px + env(safe-area-inset-bottom));
  }
  .s-work__detail {
    bottom: 8rem;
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
  .s-work__tools :deep(.s-button[aria-pressed]) {
    display: none;
  }
  .s-work__bar:has(.s-work__add) .s-work__title {
    max-width: calc(100% - 136px);
  }
}
</style>
