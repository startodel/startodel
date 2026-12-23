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
const activePath = computed(() =>
  props.scene.edges
    .filter((edge) => props.scene.steps.some((step) => step.targetId === edge.id))
    .map((edge) => edge.id),
);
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
  const position = notePosition(props.scene.nodes, {
    x: (stage.value!.clientWidth / 2 - x) / zoom,
    y: (stage.value!.clientHeight / 2 - y) / zoom,
  });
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
  document.removeEventListener("fullscreenchange", syncFull);
  document.removeEventListener("keydown", escape);
});
</script>
<template>
  <main ref="workspace" class="s-work" :class="{ 'is-presenting': present }">
    <header class="s-work__bar">
      <NuxtLinkLocale
        class="s-work__brand"
        :to="samplePath ?? '/dashboard'"
        :aria-label="$t('nav.dashboard')"
        :title="$t('nav.dashboard')"
      >
        <UiLogo variant="tile" :size="30" /><span>{{ $t("boards.brand") }}</span>
      </NuxtLinkLocale>
      <template v-if="!present">
        <div class="s-work__links">
          <UiButton :to="samplePath ?? '/boards'" icon="arrow-left" variant="ghost" size="sm">{{
            $t("boards.mine")
          }}</UiButton>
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
        <div class="s-work__tools">
          <UiButton
            v-if="scene.nodes.length"
            size="sm"
            icon="plus"
            :disabled="locked || !!draft"
            @click="$emit('edit', 'note')"
            >{{ $t("boards.note") }}</UiButton
          >
          <UiButton
            size="sm"
            variant="ghost"
            icon="play"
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
        <div class="s-work__account">
          <UiLanguageSwitcher variant="inline" :before-switch="beforeSwitch" />
          <UiNavAccount top-bar :user="user" @logout="$emit('logout')" />
        </div>
      </template>
      <UiButton v-else icon="x" size="sm" @click="present = false">{{
        $t("boards.exit")
      }}</UiButton>
    </header>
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
        :label="scene.name"
        :nodes="scene.nodes"
        :edges="scene.edges"
        :selected="view.selected"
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
          <h2>{{ $t("boards.blank") }}</h2>
          <UiButton
            variant="primary"
            icon="plus"
            :disabled="locked"
            @click="$emit('edit', 'note')"
            >{{ $t("boards.first") }}</UiButton
          >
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
        <div class="s-work__foot">
          <span v-if="status === 'saved' && !draft" class="s-label" role="status"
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
  position: relative;
  display: flex;
  flex-direction: column;
  height: var(--s-shell-height, 100dvh);
  min-height: 25rem;
  background: var(--s-bg);
  color: var(--s-ink);
  overflow: auto;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
    env(safe-area-inset-left);
}
.s-work__bar,
.s-work__heading,
.s-work__actions,
.s-work__links,
.s-work__tools,
.s-work__account,
.s-work__title,
.s-work__brand,
.s-work__foot,
.s-work__foot span {
  display: flex;
  align-items: center;
  gap: var(--s-1);
}
.s-work__bar {
  padding: var(--s-2) var(--s-4);
  gap: var(--s-3);
  border-bottom: 1px solid var(--s-line);
}
.s-work__brand {
  gap: var(--s-2);
  color: var(--s-ink);
  font: 560 var(--s-text-sm)/1.4 var(--s-font-mono);
  min-height: 2.75rem;
}
.s-work__links {
  gap: 0;
}
.s-work__title {
  min-width: 0;
  flex: 1;
  padding-inline: var(--s-3);
  border-left: 1px solid var(--s-line);
}
.s-work__title h1 {
  font: 560 var(--s-text-xl)/1.45 var(--s-font-read);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.s-work__title .s-input {
  flex: 1;
  min-width: 0;
}
.s-work__rename {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  color: var(--s-stone);
  border-radius: var(--s-radius-pill);
}
.s-work__rename:hover {
  background: var(--s-hover);
}
.s-work__account {
  margin-left: auto;
  gap: var(--s-2);
}
.s-work__feedback {
  display: grid;
  min-width: 0;
  gap: var(--s-2);
  padding: var(--s-2);
  overflow-wrap: anywhere;
  flex: none;
}
.s-work__stage {
  position: relative;
  isolation: isolate;
  flex: 1;
  min-height: 25rem;
}
.s-work__stage :deep(.s-board-scene) {
  position: absolute;
  inset: 0;
  border-radius: 0;
}
.s-work__foot {
  position: absolute;
  bottom: var(--s-3);
  right: var(--s-4);
  gap: var(--s-3);
}
.s-work__foot span {
  padding: var(--s-1);
  background: var(--s-surface);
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
.s-work.is-presenting .s-work__bar {
  position: absolute;
  inset: env(safe-area-inset-top) 0 auto;
  z-index: 1;
  justify-content: space-between;
  border: 0;
  pointer-events: none;
}
.is-presenting .s-work__bar > * {
  pointer-events: auto;
}
.is-presenting .s-work__brand {
  background: var(--s-surface);
  padding-right: var(--s-2);
}
@media (width < 72rem) {
  .s-work__bar {
    flex-wrap: wrap;
    gap: var(--s-1) var(--s-2);
  }
  .s-work__title {
    order: 4;
    flex-basis: 60%;
    padding: 0;
    border: none;
  }
  .s-work__tools {
    order: 5;
  }
}
@media (width < 50rem) {
  .s-work__bar {
    padding: var(--s-1) var(--s-2);
  }
  .s-work__account {
    gap: 0;
  }
  .s-work__title {
    flex-basis: 100%;
  }
  .s-work__links {
    order: 5;
  }
  .s-work__tools {
    margin-left: auto;
  }
  .s-work__tools :deep(.s-button),
  .s-work__links :deep(.s-button) {
    padding-inline: var(--s-2);
  }
  .s-work__detail {
    max-height: 34%;
  }
}
@media (width < 30rem) {
  .s-work__tools {
    gap: 0;
  }
  .s-work__tools :deep(.s-button:has(.s-button__text)) {
    gap: var(--s-1);
  }
  .s-work__links :deep(.s-button__text) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .s-work__links :deep(.s-button) {
    min-width: 2.75rem;
  }
  .s-work__foot {
    right: var(--s-2);
    gap: var(--s-1);
  }
  .s-work__foot span {
    font-size: var(--s-text-xs);
  }
}
</style>
