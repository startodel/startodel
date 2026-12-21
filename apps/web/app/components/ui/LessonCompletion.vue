<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";

defineProps<{
  title: string;
  next: { to: LinkTarget; title: string; label: string };
  exercise?: { id: string; title: string };
  quizPending: boolean;
}>();
const emit = defineEmits<{ dismiss: [] }>();
const dialog = useTemplateRef("dialog");
const heading = useTemplateRef("heading");
const headingId = useId();
const summaryId = useId();

onMounted(() => {
  dialog.value?.showModal();
  heading.value?.focus({ preventScroll: true });
});

function dismiss() {
  dialog.value?.close();
  emit("dismiss");
}

function keepFocus(event: KeyboardEvent) {
  if (event.key !== "Tab") return;
  const items = [...(dialog.value?.querySelectorAll<HTMLElement>("button, a[href]") ?? [])];
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (!items.length || (index !== -1 && (event.shiftKey ? index > 0 : index < items.length - 1)))
    return;
  event.preventDefault();
  items[event.shiftKey ? items.length - 1 : 0]?.focus({ preventScroll: true });
}
</script>
<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="gift"
      :aria-labelledby="headingId"
      :aria-describedby="summaryId"
      @cancel.prevent="dismiss"
      @keydown="keepFocus"
    >
      <div class="gift-body">
        <button
          type="button"
          class="close"
          :aria-label="$t('lesson.completionDismiss')"
          @click="dismiss"
        >
          <UiIcon name="x" />
        </button>
        <div class="badge-stage" aria-hidden="true">
          <svg class="seal" viewBox="0 0 240 110">
            <g class="guide-grid">
              <path d="M56 17V93M88 8V101M152 8V101M184 17V93M40 31H200M40 79H200" />
              <path d="M35 55H202M120 4V106" class="register" />
              <path d="M53 28v6m-3-3h6m128 45v6m-3-3h6M80 76v6m-3-3h6m83-51v6m-3-3h6" />
            </g>
            <path class="orbit-base" d="M29 79h18c10 0 11-22 24-22h99c13 0 14-26 24-26h17" />
            <path
              class="orbit-draw"
              pathLength="100"
              d="M29 79h18c10 0 11-22 24-22h99c13 0 14-26 24-26h17"
            />
            <circle class="terminal" cx="29" cy="79" r="3.1" />
            <circle class="terminal far-terminal" cx="211" cy="31" r="3.1" />
            <g class="medallion">
              <path class="seal-paper" d="M98 22h44l12 12v42l-12 12H98L86 76V34z" />
              <path class="seal-corner" d="M91 46v-9l10-10h9m38 37v10l-9 9h-10" />
              <path class="seal-print" d="m105 56 10 10 20-23" pathLength="1" />
              <path class="seal-notches" d="M109 76h22m-18 4h14" />
            </g>
            <path class="strike" d="M72 38l7 6m88 25 7 6M94 14l3 9m47 65 4 9" />
          </svg>
        </div>
        <h2 :id="headingId" ref="heading" tabindex="-1">{{ $t("lesson.read") }}</h2>
        <p :id="summaryId" class="sub">{{ title }}</p>
        <p v-if="quizPending" class="quiz-note">{{ $t("lesson.quizPending") }}</p>
      </div>
      <div class="gift-foot">
        <div class="destination-actions">
          <NuxtLinkLocale class="destination-main" :to="next.to" @click="dismiss">
            <span class="action-copy">
              <span class="action-caption">{{ next.label }}</span>
              <strong>{{ next.title }}</strong>
            </span>
            <UiIcon name="arrow-right" />
          </NuxtLinkLocale>
          <NuxtLinkLocale
            v-if="exercise"
            class="destination-task"
            :to="'/exercises/' + exercise.id"
            @click="dismiss"
          >
            <span class="task-icon"><UiIcon name="code" /></span>
            <span class="action-copy">
              <span class="action-caption">{{ $t("lesson.completionTask") }}</span>
              <strong>{{ exercise.title }}</strong>
            </span>
            <UiIcon name="arrow-right" />
          </NuxtLinkLocale>
        </div>
        <button type="button" class="stay" @click="dismiss">
          {{ $t("lesson.completionClose") }}
        </button>
      </div>
    </dialog>
  </Teleport>
</template>
<style scoped>
.gift {
  box-sizing: border-box;
  inline-size: min(592px, calc(100% - 32px));
  max-inline-size: none;
  max-block-size: calc(100dvh - 26px);
  padding: 0;
  color: var(--s-ink);
  overflow: auto;
  overscroll-behavior: contain;
  border-style: solid;
  border-width: 1px;
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  border-color: var(--s-line);
  box-shadow: var(--s-shadow-float);
}
.gift[open] {
  animation: arrive 0.24s cubic-bezier(0.15, 0.83, 0.25, 1) both;
}
.gift::backdrop {
  background: var(--s-scrim);
  animation: veil 0.19s ease-out both;
}
.gift-body {
  position: relative;
  text-align: center;
  padding: 21px 34px 26px;
}
.close {
  position: absolute;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  z-index: 1;
  border: 0;
  border-radius: var(--s-radius-pill);
  background: transparent;
  color: var(--s-muted);
  inset-inline-end: 11px;
  inset-block-start: 11px;
}
.close:hover,
.stay:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
.close :deep(.s-icon) {
  width: 17px;
  height: 17px;
}
.badge-stage {
  height: 110px;
  width: 240px;
  max-width: 100%;
  margin: 0 auto 5px;
}
.badge-stage .seal {
  display: block;
  fill: none;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.seal .guide-grid {
  stroke: var(--s-divider);
  stroke-width: 1;
}
.seal .register {
  stroke-dasharray: 1.6 4;
}
.seal .orbit-base {
  stroke: var(--s-bar);
  stroke-width: 1.5;
  opacity: 0.5;
}
.seal .orbit-draw {
  stroke: var(--s-copper);
  stroke-width: 1.7;
  opacity: 0.86;
  stroke-dasharray: 100;
  stroke-dashoffset: 0;
}
.seal .terminal {
  stroke: var(--s-copper);
  fill: var(--s-raised);
  stroke-width: 1.5;
}
.seal .far-terminal {
  stroke: var(--s-sage);
}
.seal .medallion {
  display: inline;
  filter: none;
  background: none;
  outline: 0;
  border: 0;
  box-shadow: none;
  transform: none;
  transform-box: fill-box;
  transform-origin: center;
}
.seal .medallion:after {
  content: none;
}
.seal-paper {
  fill: var(--s-copper);
  stroke: var(--s-copper);
  stroke-width: 1;
}
.seal-corner,
.seal-notches {
  stroke: var(--s-on-copper);
  stroke-width: 1;
  opacity: 0.42;
}
.seal-print {
  stroke: var(--s-on-copper);
  stroke-width: 3.1;
  stroke-dasharray: 1;
  stroke-dashoffset: 0;
}
.seal .strike {
  opacity: 0;
  stroke: var(--s-copper);
  stroke-width: 1.4;
  transform-origin: 120px 55px;
}
.gift[open] .seal .orbit-draw {
  animation: etch-orbit 0.54s 0.035s cubic-bezier(0.22, 0.45, 0.32, 1) both;
}
.gift[open] .seal .medallion {
  animation: stamp-press 0.44s 0.125s cubic-bezier(0.18, 0.67, 0.29, 1.1) both;
}
.gift[open] .seal .seal-print {
  animation: stamp-ink 0.28s 0.31s cubic-bezier(0.43, 0, 0.26, 1) both;
}
.gift[open] .seal .strike {
  animation: stamp-strike 0.44s 0.27s ease-out both;
}
.gift[open] .seal .far-terminal {
  animation: terminal-signal 0.36s 0.39s ease-out both;
}
.gift h2 {
  margin: 0;
  outline: none;
  font: 565 clamp(34px, 5vw, 47px)/1.02 var(--s-font-read);
  letter-spacing: -0.05em;
}
.gift .sub {
  color: var(--s-muted);
  text-wrap: pretty;
  font-size: 16px;
  line-height: 1.45;
  margin: 10px auto 0;
  max-width: 34ch;
}
.gift .quiz-note {
  color: var(--s-muted);
  font: 400 var(--s-text-xs) / 1.4 var(--s-font-mono);
  margin: 9px 0 0;
}
.gift-foot {
  text-align: left;
  padding: 0 34px 14px;
  border: 0;
  background: transparent;
}
.destination-actions {
  display: grid;
  gap: 8px;
}
/* Teleport places these links outside the app shell reset. */
.destination-main,
.destination-task {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  width: 100%;
  min-height: 70px;
  padding: 12px 15px;
  text-align: left;
  overflow-wrap: anywhere;
  text-decoration: none;
  border-radius: var(--s-radius-sm);
}
.destination-main {
  justify-content: space-between;
  border: 1px solid transparent;
  background: var(--s-copper);
  color: var(--s-on-copper);
}
.destination-main:hover {
  background: var(--s-copper-hover);
}
.destination-main :deep(.s-icon) {
  width: 20px;
  height: 20px;
}
.action-copy {
  display: grid;
  min-width: 0;
  gap: 3px;
  flex: 1;
}
.action-caption {
  font: 600 10px/1.35 var(--s-font-mono);
  text-transform: uppercase;
  letter-spacing: 0.075em;
}
.action-copy strong {
  font: 550 17px/1.27 var(--s-font-read);
  letter-spacing: -0.013em;
  text-wrap: pretty;
}
.destination-task {
  min-height: 60px;
  background: var(--s-surface);
  border: 1px solid var(--s-line);
  color: var(--s-ink);
}
.destination-task .action-caption {
  color: var(--s-sage);
}
.destination-task .action-copy strong {
  font-size: 16px;
}
.destination-task > :deep(.s-icon) {
  width: 17px;
  height: 17px;
  color: var(--s-muted);
}
.destination-task:hover {
  background: var(--s-hover);
  border-color: var(--s-divider);
}
.task-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  color: var(--s-sage);
  background: var(--s-success);
}
.task-icon :deep(.s-icon) {
  width: 17px;
  height: 17px;
}
.stay {
  display: flex;
  align-items: center;
  margin: 8px auto 0;
  min-height: 44px;
  padding: 0 var(--s-2);
  border: 0;
  border-radius: var(--s-radius-xs);
  background: transparent;
  color: var(--s-muted);
  font: 400 0.875rem / 1.25 var(--s-font-read);
}
.gift :where(a, button):focus-visible {
  outline: 2px solid var(--s-copper);
  outline-offset: 3px;
}
@keyframes arrive {
  from {
    transform: translateY(12px) scale(0.978);
    opacity: 0;
  }
  to {
    transform: none;
    opacity: 1;
  }
}
@keyframes veil {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes etch-orbit {
  from {
    stroke-dashoffset: 100;
    opacity: 0.4;
  }
  to {
    stroke-dashoffset: 0;
    opacity: 0.86;
  }
}
@keyframes stamp-press {
  0% {
    opacity: 0;
    transform: translateY(-13px) rotate(7deg) scale(1.13);
  }
  46% {
    opacity: 1;
  }
  72% {
    transform: translateY(1px) scale(0.97);
  }
  100% {
    opacity: 1;
    transform: none;
  }
}
@keyframes stamp-ink {
  from {
    stroke-dashoffset: 1;
    opacity: 0.2;
  }
  to {
    stroke-dashoffset: 0;
    opacity: 1;
  }
}
@keyframes stamp-strike {
  0% {
    opacity: 0;
    transform: scale(0.8);
  }
  34% {
    opacity: 0.82;
  }
  100% {
    opacity: 0;
    transform: scale(1.25);
  }
}
@keyframes terminal-signal {
  0% {
    fill: var(--s-raised);
  }
  38% {
    fill: var(--s-sage);
  }
  100% {
    fill: var(--s-raised);
  }
}
@media (max-width: 620px) {
  .gift {
    inline-size: calc(100% - 22px);
    border-radius: 17px;
  }
  .gift-body {
    padding: 14px 18px 22px;
  }
  .gift-foot {
    padding: 0 16px 9px;
  }
  .badge-stage {
    width: 207px;
    height: 96px;
    margin-bottom: 3px;
  }
  .gift h2 {
    font-size: 36px;
  }
  .gift .sub {
    font-size: 14px;
    margin-top: 8px;
  }
  .destination-main,
  .destination-task {
    gap: 9px;
    padding: 10px 12px;
  }
  .action-copy strong {
    font-size: 16px;
  }
  .destination-task .action-copy strong {
    font-size: 15px;
  }
  .destination-task > :deep(.s-icon) {
    width: 15px;
    height: 15px;
  }
  .task-icon {
    width: 29px;
    height: 29px;
  }
}

@media (max-width: 350px) {
  .gift {
    inline-size: calc(100% - 18px);
  }
  .gift h2 {
    font-size: 32px;
  }
  .gift-foot {
    padding-inline: 12px;
  }
  .close {
    inset-inline-end: 6px;
    inset-block-start: 6px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .gift[open],
  .gift::backdrop,
  .gift[open] .seal .orbit-draw,
  .gift[open] .seal .medallion,
  .gift[open] .seal .seal-print,
  .gift[open] .seal .strike,
  .gift[open] .seal .far-terminal {
    animation: none;
  }
}
</style>
