<script setup lang="ts">
import type { FocusPage } from "../../ui-types/board-focus-pages";
import type { BoardScene, BoardDetails } from "../../ui-types/board-workspace";

const props = defineProps<{
  scene: BoardScene;
  editable?: boolean;
  step?: BoardScene["steps"][number];
  focusPage?: FocusPage;
  part?: number;
  turn?: number;
  allowNote?: boolean;
  details?: BoardDetails;
  detailsFailed?: boolean;
  item: BoardScene["nodes"][number] | BoardScene["edges"][number];
}>();
defineEmits<{ follow: [id: string]; close: []; note: []; edit: [] }>();
const { t } = useI18n();
const edge = computed(() => ("from" in props.item ? props.item : undefined));
const label = (id: string) => props.scene.nodes.find((n) => n.id === id)?.content.label;
const connections = computed(() =>
  props.scene.edges.filter((e) => e.from === props.item.id || e.to === props.item.id),
);
const type = computed(
  () =>
    ({
      question: t("boards.question"),
      step: t("boards.step"),
      decision: t("boards.decision"),
      source: t("boards.source"),
      finding: t("boards.finding"),
      outcome: t("boards.outcome"),
      note: t("boards.note"),
      sequence: t("boardScene.sequence"),
      conditional: t("boardScene.conditional"),
      parallel: t("boardScene.parallel"),
      repair: t("boardScene.repair"),
    })[props.item.kind],
);
// A caption on the zoomable canvas can be tiny or entirely out of view.
// Keep the complete explanation here, independent of camera and selection.
const copy = computed(() => {
  if (props.focusPage) return props.focusPage;
  const lines = props.item.content.explanation.split(/\r?\n/);
  return { lead: lines[0], body: lines.slice(1).join("\n") };
});
</script>
<template>
  <div class="s-inspector" :class="{ 'is-step': step }">
    <div v-if="!step" class="s-inspector__kind">{{ type }}</div>
    <UiButton
      v-if="editable"
      class="s-inspector__edit"
      variant="ghost"
      size="sm"
      icon="exercise"
      :label="$t('boards.editItem', { label: item.content.label })"
      :title="$t('boards.editItem', { label: item.content.label })"
      @click="$emit('edit')"
    />
    <UiButton
      class="s-inspector__close"
      variant="ghost"
      size="sm"
      icon="x"
      :label="$t('boards.close')"
      @click="$emit('close')"
    />
    <h2 v-if="edge && !step">{{ label(edge.from) }} → {{ label(edge.to) }}</h2>
    <h2 v-else>{{ item.content.label }}</h2>
    <p v-if="edge && focusPage?.subtitle !== ''" class="s-inspector__subtitle">
      {{
        focusPage?.subtitle ??
        (step ? label(edge.from) + " → " + label(edge.to) : item.content.label)
      }}
    </p>
    <div
      :key="part"
      class="s-inspector__copy"
      :class="{ 'is-forward': turn === 1, 'is-backward': turn === -1 }"
    >
      <p v-if="copy.lead !== undefined" class="s-inspector__lead">{{ copy.lead }}</p>
      <p v-if="copy.body" class="s-inspector__body">{{ copy.body }}</p>
      <UiBoardDetails
        v-if="(focusPage ? focusPage.details : item.content.details)?.length"
        :blocks="focusPage ? focusPage.details : item.content.details!"
        :focused="!!step"
      />
    </div>
    <template v-if="!step">
      <div v-if="edge" class="s-inspector__links">
        <button
          v-for="id in [edge.from, edge.to]"
          :key="id"
          type="button"
          @click="$emit('follow', id)"
        >
          <UiIcon :name="id === edge.from ? 'arrow-left' : 'arrow-right'" :size="16" />
          <span>{{ label(id) }}</span>
          <UiIcon name="chevron-right" :size="14" />
        </button>
      </div>
      <details v-else-if="connections.length">
        <summary>{{ $t("boards.connections") }} · {{ connections.length }}</summary>
        <div class="s-inspector__links">
          <button
            v-for="link in connections"
            :key="link.id"
            type="button"
            @click="$emit('follow', link.id)"
          >
            <UiIcon :name="item.id === link.from ? 'arrow-right' : 'arrow-left'" :size="16" />
            <span
              >{{ label(link.from === item.id ? link.to : link.from)
              }}<small>{{ link.content.label }}</small></span
            >
            <UiIcon name="chevron-right" :size="14" />
          </button>
        </div>
      </details>
      <template v-if="allowNote">
        <UiButton
          v-if="detailsFailed"
          size="sm"
          variant="ghost"
          icon="info"
          @click="$emit('note')"
          >{{ $t("common.retry") }}</UiButton
        >
        <button
          v-else
          type="button"
          class="s-inspector__note"
          :aria-expanded="!!details"
          @click="$emit('note')"
        >
          <UiIcon name="lock" :size="15" />{{ $t("boards.privateNote") }}
        </button>
        <p v-if="details" class="s-inspector__body">{{ details.presenterNote }}</p>
      </template>
    </template>
  </div>
</template>
<style scoped>
.s-inspector__kind,
.s-inspector__note,
.s-inspector__subtitle,
.s-inspector summary,
.s-inspector__links button {
  font: 510 12px/1.4 var(--s-font-mono);
}
.s-inspector__kind {
  text-transform: uppercase;
  letter-spacing: 0.024em;
  margin: 0 var(--s-6) 10px 0;
  color: var(--s-copper);
}
.s-inspector__kind:has(+ .s-inspector__edit) {
  margin-right: calc(2 * var(--s-control-sm));
}
.s-inspector__edit {
  position: absolute;
  top: 10px;
  right: calc(10px + var(--s-control-sm));
  color: var(--s-muted);
}
.s-inspector__close {
  position: absolute;
  top: 10px;
  right: 10px;
  color: var(--s-muted);
}
.s-inspector h2 {
  font: 650 24px/1.3 var(--s-font-read);
  letter-spacing: -0.03em;
  padding-right: 6px;
}
.s-inspector.is-step h2 {
  line-height: 1.18;
  padding-right: calc(var(--s-control-sm) - 6px);
}
.s-inspector__lead {
  white-space: pre-wrap;
  border-left: 3px solid var(--s-copper);
  padding-left: 14px;
  font: 500 17px/1.5 var(--s-font-read);
  margin: var(--s-4) 0;
}
.s-inspector__body {
  white-space: pre-wrap;
  color: var(--s-muted);
  font: 420 16px/1.55 var(--s-font-read);
  margin-bottom: var(--s-3);
}
.s-inspector summary {
  cursor: pointer;
  color: var(--s-muted);
  padding-block: var(--s-2);
}
.s-inspector__links button {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--s-2);
  width: 100%;
  min-height: var(--s-control-lg);
  padding: var(--s-2) 0;
  border-radius: var(--s-radius-sm);
  color: var(--s-stone);
  text-align: left;
}
.s-inspector__links button:hover {
  color: var(--s-copper);
  background: var(--s-hover);
}
.s-inspector__links small {
  display: block;
  font: 420 14px/1.45 var(--s-font-read);
  color: var(--s-muted);
  margin-top: 2px;
}

.s-inspector__subtitle {
  color: var(--s-muted);
  margin-top: var(--s-2);
}
.s-inspector__note {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-muted);
  min-height: var(--s-control-sm);
}
.s-inspector__note:hover,
.s-inspector summary:hover {
  color: var(--s-copper);
  text-decoration: underline;
}
.s-inspector:not(.is-step) .s-inspector__copy {
  display: contents;
}
/* Replace only the page body. Rapid turns never leave a second copy in the live region. */
@media (prefers-reduced-motion: no-preference) {
  .s-inspector__copy:is(.is-forward, .is-backward) {
    animation: focus-turn var(--s-motion-standard) var(--s-ease);
  }
  .s-inspector__copy.is-backward {
    --turn-direction: -1;
  }
}
@keyframes focus-turn {
  from {
    transform: translateX(calc(var(--turn-direction, 1) * min(4%, var(--s-6))));
    opacity: 0.55;
  }
}
.s-inspector > p:last-child,
.s-inspector__copy:last-child > p:last-child {
  margin-bottom: 0;
}
@media (width > 49rem) and (height > 32rem) {
  .s-inspector.is-step h2 {
    font-size: clamp(28px, 2.5vw, 44px);
  }
  .s-inspector.is-step :is(.s-inspector__lead, .s-inspector__body) {
    font-size: clamp(19px, 1.7vw, 28px);
    line-height: 1.42;
  }
}
@media (width <= 49rem) {
  .s-inspector h2 {
    font-size: 21px;
  }
  .s-inspector__lead,
  .s-inspector__body {
    font-size: 16px;
    line-height: 1.45;
    margin-block: 10px;
  }
}
@media (width > 49rem) and (height <= 32rem) {
  .s-inspector.is-step h2 {
    font-size: 21px;
  }
  .s-inspector.is-step :is(.s-inspector__lead, .s-inspector__body) {
    font-size: 16px;
    line-height: 1.45;
    margin-block: 10px;
  }
}
</style>
