<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
const learningId = useId();
const boardsId = useId();
const sharedId = useId();

withDefaults(
  defineProps<{
    hasTrack?: boolean;
    connected?: boolean;
    boardsAvailable?: boolean;
    latestBoard?: { title: string; to: LinkTarget };
    learningTo?: LinkTarget;
    boardsTo?: LinkTarget;
    settingsTo?: LinkTarget;
    connectTo?: LinkTarget;
    connectionsTo?: LinkTarget;
  }>(),
  {
    learningTo: "/dashboard",
    boardsTo: "/boards",
    settingsTo: "/settings",
    connectTo: "/settings/connect",
    connectionsTo: "/settings#connections",
    hasTrack: undefined,
    connected: undefined,
  },
);
</script>

<template>
  <div class="s-product-hub">
    <header class="s-hub__header">
      <h1 class="s-display">{{ $t("platformEntry.title") }}</h1>
      <p class="s-read">{{ $t("platformEntry.lead") }}</p>
    </header>
    <div class="s-hub__products">
      <article class="s-hub__product" :aria-labelledby="learningId">
        <div class="s-hub__visual s-hub__visual--learning" aria-hidden="true">
          <div class="s-hub__pages">
            <UiIcon name="lesson" :size="28" />
            <span class="s-hub__lines"><i /><i /><i /></span>
          </div>
          <div class="s-hub__trace"></div>
          <UiIcon name="quiz" :size="26" />
          <div class="s-hub__trace"></div>
          <UiIcon name="review" :size="26" />
        </div>
        <div class="s-hub__body">
          <h2 :id="learningId" class="s-heading">{{ $t("platformEntry.learning") }}</h2>
          <p>{{ $t("platformEntry.learningDescription") }}</p>
          <UiButton variant="primary" size="lg" :to="learningTo" icon-right="arrow-right" block>{{
            $t("platformEntry.openLearning")
          }}</UiButton>
        </div>
        <div class="s-hub__foot">
          <span>{{
            hasTrack === undefined
              ? $t("platformEntry.unknown")
              : hasTrack
                ? $t("platformEntry.returnLearning")
                : $t("platformEntry.newLearning")
          }}</span>
        </div>
      </article>
      <article class="s-hub__product" :aria-labelledby="boardsId">
        <div class="s-hub__visual s-hub__visual--boards s-grid" aria-hidden="true">
          <div class="s-hub__board-diagram">
            <span class="s-hub__node s-hub__node--start"><i /><i /></span>
            <svg viewBox="0 0 80 96" preserveAspectRatio="none" fill="none">
              <path d="M0 48H18C39 48 36 24 61 24H80" />
              <path d="M0 48H18C39 48 36 72 61 72H80" />
            </svg>
            <div class="s-hub__branches">
              <span class="s-hub__node"><i /><i /></span>
              <span class="s-hub__node s-hub__node--end"><i /><i /></span>
            </div>
          </div>
        </div>
        <div class="s-hub__body">
          <h2 :id="boardsId" class="s-heading">{{ $t("platformEntry.boards") }}</h2>
          <p>{{ $t("platformEntry.boardsDescription") }}</p>
          <UiButton variant="primary" size="lg" :to="boardsTo" icon-right="arrow-right" block>{{
            $t("platformEntry.openBoards")
          }}</UiButton>
        </div>
        <div class="s-hub__foot">
          <NuxtLinkLocale v-if="latestBoard" class="s-hub__latest" :to="latestBoard.to">
            <span
              ><span class="s-label">{{ $t("platformEntry.recentBoard") }}</span
              ><bdi>{{ latestBoard.title }}</bdi></span
            >
            <UiIcon name="chevron-right" />
          </NuxtLinkLocale>
          <span v-else>{{
            boardsAvailable ? $t("platformEntry.newBoards") : $t("platformEntry.unknown")
          }}</span>
        </div>
      </article>
    </div>
    <section class="s-hub__shared" :aria-labelledby="sharedId">
      <h2 :id="sharedId" class="s-label">{{ $t("platformEntry.shared") }}</h2>
      <div class="s-hub__account-links">
        <UiButton v-if="connected === false" variant="ghost" :to="connectTo" icon="plus">{{
          $t("dashboard.connect")
        }}</UiButton>
        <UiButton
          v-else
          variant="ghost"
          :to="connectionsTo"
          :icon="connected ? 'check' : 'diagram'"
          >{{ connected ? $t("agent.connected") : $t("platformEntry.manageAgents") }}</UiButton
        >
        <UiButton variant="ghost" :to="settingsTo" icon="settings">{{
          $t("nav.settings")
        }}</UiButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.s-product-hub {
  display: grid;
  gap: var(--s-8);
  padding-block: clamp(0rem, 3cqi, var(--s-8));
}
.s-hub__header {
  display: grid;
  gap: var(--s-3);
}
.s-hub__header h1 {
  font-size: clamp(2.2rem, 6cqi, 4.1rem);
  font-weight: 525;
  letter-spacing: -0.05em;
  line-height: 1.12;
}
.s-hub__header .s-read {
  color: var(--s-muted);
  max-width: 62ch;
}
.s-hub__products {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-5);
}
.s-hub__product {
  display: grid;
  grid-template-rows: auto 1fr auto;
  min-width: 0;
  background: var(--s-raised);
  border: 1px solid var(--s-divider);
  border-radius: var(--s-radius-md);
  overflow: hidden;
  box-shadow: var(--s-shadow-contact);
}
.s-hub__visual {
  min-height: 9.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--s-4) var(--s-8);
  border-bottom: 1px solid var(--s-line);
  background-color: var(--s-surface);
  color: var(--s-stone);
}
.s-hub__visual--learning {
  --_icon-width: 2rem;
  gap: var(--s-3);
}
.s-hub__visual--learning > .s-icon {
  flex: none;
  box-sizing: content-box;
  width: var(--_icon-width);
  height: var(--_icon-width);
  padding: var(--s-3);
  border-radius: 50%;
  border: 1px solid var(--s-line-strong);
  background: var(--s-raised);
}
.s-hub__pages {
  display: grid;
  flex: none;
  grid-template-columns: auto auto;
  align-items: center;
  gap: var(--s-2);
  width: 7rem;
  padding: var(--s-3);
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  background: var(--s-raised);
  box-shadow:
    3px 3px 0 -1px var(--s-well),
    6px 6px 0 -2px var(--s-divider);
  color: var(--s-copper);
}
.s-hub__lines,
.s-hub__node {
  display: grid;
  gap: var(--s-2);
}
.s-hub__lines i,
.s-hub__node i {
  height: 2px;
  background: var(--s-divider);
  border-radius: var(--s-radius-pill);
}
.s-hub__lines i:last-child,
.s-hub__node i:last-child {
  width: 65%;
}
.s-hub__trace {
  flex: 1;
  max-width: 3.5rem;
  min-width: 0.5rem;
  height: 1px;
  background: var(--s-line-strong);
}
.s-hub__board-diagram {
  display: grid;
  grid-template-columns: 6rem minmax(1.5rem, 5rem) 6rem;
  align-items: center;
  width: max-content;
  max-width: 100%;
}
.s-hub__board-diagram svg {
  height: 6rem;
  width: 100%;
  stroke: var(--s-line-strong);
  stroke-width: 1.5px;
}
.s-hub__board-diagram path {
  vector-effect: non-scaling-stroke;
}
.s-hub__branches {
  display: grid;
  grid-template-rows: 1fr 1fr;
  align-items: center;
  height: 6rem;
}
.s-hub__node {
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-xs);
  padding: var(--s-3) var(--s-4);
  background: var(--s-raised);
}
.s-hub__node--start {
  border-radius: var(--s-radius-pill);
  border-color: var(--s-copper);
  background: var(--s-selected);
}
.s-hub__node--end {
  border-color: var(--s-sage);
  background: var(--s-success);
}
.s-hub__body {
  display: grid;
  grid-template-rows: auto 1fr auto;
  padding: var(--s-6);
  gap: var(--s-3);
}
.s-hub__body h2 {
  font-size: clamp(1.55rem, 3.5cqi, 2.45rem);
  letter-spacing: -0.035em;
}
.s-hub__body p {
  color: var(--s-muted);
}
.s-hub__body :deep(.s-button) {
  margin-top: var(--s-2);
}
.s-hub__foot {
  display: flex;
  align-items: center;
  min-height: 4.5rem;
  padding: var(--s-3) var(--s-6);
  gap: var(--s-2);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
  color: var(--s-muted);
}
.s-hub__latest {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2);
  min-height: 2.75rem;
  min-width: 0;
  color: var(--s-stone);
}
.s-hub__latest:hover bdi {
  text-decoration: underline;
}
.s-hub__latest > span {
  display: grid;
  gap: var(--s-1);
  min-width: 0;
}
.s-hub__latest bdi {
  overflow-wrap: anywhere;
  font-size: var(--s-text-md);
  color: var(--s-ink);
}
.s-hub__shared {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-3);
  flex-wrap: wrap;
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-3);
}
.s-hub__account-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-3);
}
@container s-main (width < 44rem) {
  .s-product-hub {
    gap: var(--s-5);
  }
  .s-hub__products {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-4);
  }
  .s-hub__visual {
    min-height: 5.5rem;
    padding: var(--s-2) var(--s-5);
  }
  .s-hub__visual--learning {
    --_icon-width: 1.5rem;
  }
  .s-hub__pages {
    width: 6rem;
    padding: var(--s-2);
  }
  .s-hub__board-diagram svg,
  .s-hub__branches {
    height: 4.6rem;
  }
  .s-hub__body {
    padding: var(--s-4);
    gap: var(--s-2);
  }
  .s-hub__body :deep(.s-button) {
    margin-top: var(--s-1);
  }
  .s-hub__foot {
    min-height: 2.75rem;
    padding: var(--s-2) var(--s-4);
  }
}
@container s-main (width < 19rem) {
  .s-hub__visual {
    padding-inline: var(--s-2);
  }
  .s-hub__visual--learning {
    gap: var(--s-2);
  }
  .s-hub__board-diagram {
    grid-template-columns: 4.8rem minmax(1.5rem, 3.5rem) 4.8rem;
  }
}
</style>
