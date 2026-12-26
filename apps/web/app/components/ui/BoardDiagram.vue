<script setup lang="ts">
import { boardPipelineRoles, type BoardVisual } from "@startodel/core";

const props = defineProps<{ block: Extract<BoardVisual, { type: "sequence" | "relation" }> }>();
const { role } = useBoardVisualReading();
const stages = computed(() => {
  const { block } = props;
  if (block.variant === "timeline")
    return block.events.map(({ at, label }) => ({ at, label, text: undefined }));
  if (block.variant === "steps")
    return block.items.map(({ label, text }) => ({ at: undefined, label, text }));
  return [];
});
</script>

<template>
  <div class="s-board-diagram" :class="'is-' + block.variant">
    <template v-if="block.type === 'sequence'">
      <div v-if="block.variant === 'timeline'" class="s-board-diagram__ordinal s-label">
        {{ role("ordinal") }}
      </div>
      <ol class="s-board-diagram__stages" role="list">
        <li v-for="(stage, i) in stages" :key="i" :style="{ '--row': i }">
          <span v-if="i + 1 < stages.length" aria-hidden="true" class="s-board-diagram__rail" />
          <span v-if="stage.at" class="s-board-diagram__point" aria-hidden="true" />
          <span v-else class="s-board-diagram__point">{{ i + 1 }}</span>
          <div class="s-board-diagram__copy">
            <time v-if="stage.at" :datetime="stage.at">{{ stage.at }}</time>
            <strong>{{ stage.label }}</strong>
            <div v-if="stage.text">{{ stage.text }}</div>
          </div>
        </li>
      </ol>
    </template>
    <div v-else-if="block.variant === 'decision'" class="s-board-diagram__fork">
      <strong>{{ block.question }}</strong>
      <dl>
        <div v-for="branch in block.branches" :key="branch.label">
          <dt><span class="s-board-diagram__wire" aria-hidden="true" />{{ branch.label }}</dt>
          <dd>{{ branch.text }}</dd>
        </div>
      </dl>
    </div>
    <dl v-else-if="block.variant === 'pipeline'" class="s-board-diagram__path">
      <div v-for="(key, i) in boardPipelineRoles" :key="key">
        <dt class="s-eyebrow">
          <UiIcon v-if="i" class="s-board-diagram__wire" name="arrow-right" :size="20" />{{
            role(key)
          }}
        </dt>
        <dd>{{ block[key] }}</dd>
      </div>
    </dl>
    <div v-else-if="block.variant === 'group'" class="s-board-diagram__group">
      <span class="s-eyebrow">{{ role("group") }}</span>
      <strong>{{ block.category }}</strong>
      <ul role="list">
        <li v-for="member in block.members" :key="member">{{ member }}</li>
      </ul>
    </div>
    <div v-else class="s-board-diagram__tree">
      <div>
        <span class="s-eyebrow">{{ role("parent") }}</span><strong>{{ block.parent }}</strong>
      </div>
      <ul role="list" :aria-label="role('children')">
        <li v-for="child in block.children" :key="child">
          <span aria-hidden="true" class="s-board-diagram__wire" />
          <span>{{ child }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.s-board-diagram {
  --joint: var(--s-4);
  line-height: 1.35;
  white-space: pre-wrap;
}
.s-root .s-board-diagram :is(ol, ul) {
  padding: 0;
  list-style: none;
}
.s-root .s-board-diagram li + li {
  margin-top: 0;
}
.s-board-diagram strong {
  display: block;
  font-weight: 650;
}
.s-board-diagram__ordinal {
  margin-bottom: var(--s-3);
  color: var(--s-muted);
}
.s-board-diagram__stages {
  --point: 1.625rem;
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
}
.s-board-diagram__stages li {
  position: relative;
  display: grid;
  grid-template-columns: var(--point) minmax(0, 1fr);
  gap: var(--s-3);
}
.s-board-diagram__stages li:not(:last-child) {
  padding-bottom: var(--s-3);
}
.s-board-diagram__rail {
  position: absolute;
  inset: var(--point) auto 0 calc(var(--point) / 2);
  border-left: 2px solid var(--s-divider);
}
.s-board-diagram__point {
  display: grid;
  place-items: center;
  width: var(--point);
  height: var(--point);
  border-radius: 50%;
  background: var(--s-copper);
  color: var(--s-raised);
  font: 560 var(--s-text-sm)/1 var(--s-font-mono);
}
.is-timeline :is(.s-board-diagram__point, .s-board-diagram__rail) {
  translate: 0 var(--s-1);
}
.s-board-diagram__copy strong + div {
  margin-top: var(--s-1);
  color: var(--s-muted);
}
.is-timeline .s-board-diagram__stages {
  --point: 0.75rem;
}
.s-board-diagram time {
  display: block;
  color: var(--s-copper);
  font: 550 0.875rem/1.5 var(--s-font-mono);
  margin-bottom: var(--s-1);
}
/* Four dated events need a full line each in a focus card. */
@container (width >= 25rem) {
  .is-steps,
  .is-timeline:not(:has(li:nth-child(4))) {
    & .s-board-diagram__stages {
      grid-auto-flow: column;
    }
    & .s-board-diagram__stages li {
      display: block;
      padding: 0 var(--s-2) 0 0;
    }
    & .s-board-diagram__copy {
      margin-top: var(--s-2);
    }
    & :is(.s-board-diagram__point, .s-board-diagram__rail) {
      translate: none;
    }
    & .s-board-diagram__rail {
      inset: calc(var(--point) / 2) 0 auto var(--point);
      border: 0;
      border-top: 2px solid var(--s-divider);
    }
  }
}
.s-board-diagram__wire {
  color: var(--s-copper);
  pointer-events: none;
}
.s-board-diagram__fork {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  align-items: center;
}
.s-board-diagram__fork > strong,
.s-board-diagram__tree > div,
.s-board-diagram__path > div:nth-child(2) {
  border-radius: var(--s-radius-sm);
  padding: var(--s-3);
  background: var(--s-selected);
}
.s-board-diagram__fork dl {
  position: relative;
  padding-left: calc(2 * var(--joint));
}
.s-board-diagram__fork dl::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  width: var(--joint);
  border-top: 1px solid var(--s-copper);
}
.s-board-diagram__fork dl > div {
  position: relative;
  padding: var(--s-1) 0;
}
.s-board-diagram__fork :where(dt, dd) {
  padding: var(--s-1) var(--s-2) 0;
  background: var(--s-surface);
  border-radius: var(--s-radius-xs) var(--s-radius-xs) 0 0;
}
.s-board-diagram__fork dd {
  padding-block: 0 var(--s-1);
  border-radius: 0 0 var(--s-radius-xs) var(--s-radius-xs);
}
.s-board-diagram__fork dt {
  color: var(--s-copper);
  font-weight: 650;
}
.s-board-diagram__fork .s-board-diagram__wire {
  position: absolute;
  inset: 0 100% 0 calc(-1 * var(--joint));
  border-left: 1px solid;
}
.s-board-diagram__fork div:first-child > dt > .s-board-diagram__wire {
  top: 50%;
}
.s-board-diagram__fork div:last-child > dt > .s-board-diagram__wire {
  bottom: 50%;
}
.s-board-diagram__fork .s-board-diagram__wire::before {
  content: "";
  position: absolute;
  width: 100%;
  top: 50%;
  border-top: 1px solid;
}
.s-board-diagram__fork div:first-child > dt > .s-board-diagram__wire::before {
  top: 0;
}
.s-board-diagram__fork div:last-child > dt > .s-board-diagram__wire::before {
  top: 100%;
}
.s-board-diagram__path {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-8);
  text-align: center;
}
.s-board-diagram__path > div {
  position: relative;
  display: grid;
  align-content: center;
  gap: var(--s-1);
}
.s-board-diagram__path > div:not(:nth-child(2)) {
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
  padding: var(--s-2);
}
.s-board-diagram__path .s-board-diagram__wire {
  position: absolute;
  top: 50%;
  left: calc(-1 * var(--s-4));
  translate: -50% -50%;
}
.s-board-diagram__group {
  border: 1px dashed var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  padding: var(--s-3);
}
.s-board-diagram__group ul {
  display: flex;
  gap: var(--s-2);
  flex-wrap: wrap;
  margin-top: var(--s-3);
}
.s-board-diagram__group li,
.s-board-diagram__tree li > span:last-child {
  padding: var(--s-2) var(--s-3);
  background: var(--s-surface);
  border-radius: var(--s-radius-xs);
}
.s-board-diagram__tree ul {
  display: grid;
  margin: 0;
}
.s-board-diagram__tree li {
  grid-template-columns: var(--joint) minmax(0, 1fr);
  display: grid;
  margin-left: var(--joint);
}
.s-board-diagram__tree li > span:last-child {
  margin: var(--s-2) var(--s-1) 0;
}
.s-board-diagram__tree li .s-board-diagram__wire {
  position: relative;
  border-left: 1px solid;
}
.s-board-diagram__tree li:last-child .s-board-diagram__wire {
  height: calc(50% + var(--s-1));
}
.s-board-diagram__tree li .s-board-diagram__wire::after {
  content: "";
  position: absolute;
  top: calc(50% + var(--s-1));
  left: 0;
  width: 100%;
  border-top: 1px solid;
}
.s-board-diagram__tree li:last-child .s-board-diagram__wire::after {
  top: 100%;
}
@container (width >= 24rem) {
  .s-board-diagram__tree:not(:has(li:nth-child(4))) {
    text-align: center;
    & > div {
      width: fit-content;
      max-width: 100%;
      margin-inline: auto;
    }
    & ul {
      grid-auto-columns: minmax(0, 1fr);
      grid-auto-flow: column;
      position: relative;
      margin-top: var(--joint);
    }
    & ul::before {
      content: "";
      position: absolute;
      height: var(--joint);
      bottom: 100%;
      left: 50%;
      border-left: 1px solid var(--s-copper);
    }
    & li {
      grid-template-columns: auto;
      margin: 0;
      grid-template-rows: var(--joint) 1fr;
    }
    & li > span:last-child {
      margin: 0 var(--s-1);
    }
    & .s-board-diagram__wire {
      border-left: 0;
      border-top: 1px solid;
    }
    & .s-board-diagram__wire::after {
      width: 0;
      border-top: 0;
      top: 0;
      height: 100%;
      left: 50%;
      border-left: 1px solid;
    }

    & li:first-child .s-board-diagram__wire {
      margin-left: 50%;
    }
    & li:last-child .s-board-diagram__wire {
      height: auto;
      margin-right: 50%;
    }
    & li:first-child .s-board-diagram__wire::after {
      left: 0;
    }
    & li:last-child .s-board-diagram__wire::after {
      left: 100%;
    }
  }
}
@container (width < 24rem) {
  .s-board-diagram__path {
    grid-template-columns: 1fr;
    gap: var(--s-6);
  }
  .s-board-diagram__path .s-board-diagram__wire {
    top: calc(-1 * var(--s-3));
    left: 50%;
    rotate: 90deg;
  }
  .s-board-diagram__fork {
    grid-template-columns: minmax(0, 1fr);
  }
  .s-board-diagram__fork dl::before {
    left: var(--joint);
    top: 0;
    height: 50%;
    width: 0;
    border-left: 1px solid var(--s-copper);
  }
}
</style>
