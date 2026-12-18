<script setup lang="ts">
import type { OverlayEvent, OverlayEventKind, PublicOverlay } from "@startodel/core";
import type { IconName } from "../../ui-types/icons";
const props = defineProps<{ snapshot?: PublicOverlay | null; demo?: boolean }>();
const { t } = useI18n();
const symbols = {
  lesson_read: "lesson",
  exercise_solved: "exercise",
  quiz_passed: "quiz",
  track_joined: "track",
  new_learner: "user",
} satisfies Record<OverlayEventKind, IconName>;
const metricKeys = ["onlineNow", "newcomers24h", "completions24h"] as const;
const metricLabels = computed(() => ({
  onlineNow: t("overlay.onlineNow"),
  newcomers24h: t("overlay.newcomers24h"),
  completions24h: t("overlay.completions24h"),
}));
const verbs = computed(
  () =>
    ({
      lesson_read: t("overlay.lesson_read"),
      exercise_solved: t("overlay.exercise_solved"),
      quiz_passed: t("overlay.quiz_passed"),
      track_joined: t("overlay.track_joined"),
      new_learner: t("overlay.new_learner"),
    }) satisfies Record<OverlayEventKind, string>,
);
const previewKinds: OverlayEventKind[] = [
  "exercise_solved",
  "track_joined",
  "lesson_read",
  "quiz_passed",
  "new_learner",
  "lesson_read",
];
// A deterministic first demo frame for SSR and hydration; introduce one new
// event every poll interval, without pretending that preview learners are live.
const demoStart = useState("overlay-demo-clock", () => Date.now());
const clock = ref<number>();
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  clock.value = Date.now();
  timer = setInterval(() => {
    clock.value = Date.now();
  }, 5000);
});
onBeforeUnmount(() => clearInterval(timer));
const now = computed(
  () =>
    clock.value ?? (props.demo ? demoStart.value : Date.parse(props.snapshot?.generatedAt ?? "")),
);
const demoTurn = computed(() => Math.max(0, Math.floor((now.value - demoStart.value) / 10000)));
const preview = computed<PublicOverlay>(() => {
  const turn = demoTurn.value;
  const feed = Array.from({ length: 6 }, (_, index): OverlayEvent => {
    const n = turn - index;
    const slot = ((-n % 6) + 6) % 6;
    const kind = previewKinds[slot]!;
    return {
      id: "demo-" + n,
      kind,
      handle: [null, "mira", "lex", null, "nika", null][slot] ?? null,
      trackTitle:
        kind === "new_learner"
          ? null
          : slot === 1 || slot === 3
            ? t("overlay.demoPhoto")
            : t("overlay.demoNode"),
      itemTitle:
        kind === "exercise_solved"
          ? t("overlay.demoExercise")
          : kind === "quiz_passed"
            ? t("overlay.demoQuiz")
            : kind === "lesson_read"
              ? t("overlay.demoLesson")
              : null,
      detail: kind === "quiz_passed" ? "4/4" : null,
      at: new Date(demoStart.value + (n < 0 ? n * 93000 : n * 10000)).toISOString(),
    };
  });
  return {
    generatedAt: feed[0]!.at,
    metrics: { onlineNow: 12, newcomers24h: 4, completions24h: 38 + turn },
    feed,
  };
});
const data = computed(() => (props.demo ? preview.value : props.snapshot));
function ago(at: string) {
  const minutes = Math.max(0, Math.floor((now.value - Date.parse(at)) / 60000));
  if (!minutes) return t("overlay.justNow");
  if (minutes < 60) return t("overlay.minutesAgo", { n: minutes });
  if (minutes < 1440) return t("overlay.hoursAgo", { n: Math.floor(minutes / 60) });
  return t("overlay.daysAgo", { n: Math.floor(minutes / 1440) });
}
</script>
<template>
  <section class="s-overlay" data-theme="dark" :aria-label="$t('overlay.title')">
    <div class="s-overlay__column">
      <header class="s-overlay__header">
        <UiLogo variant="tile" :size="32" />
        <h1 class="s-overlay__brand">{{ $t("overlay.brand") }}</h1>
        <span class="s-overlay__signal"
          ><i aria-hidden="true" />{{ demo ? $t("overlay.demo") : $t("overlay.live") }}</span
        >
      </header>
      <dl class="s-overlay__metrics">
        <div v-for="key in metricKeys" :key="key">
          <dt>
            <span>{{ metricLabels[key] }}</span>
            <span>{{
              key === "onlineNow" ? $t("overlay.window30m") : $t("overlay.window24h")
            }}</span>
          </dt>
          <dd>{{ data?.metrics[key] ?? "…" }}</dd>
        </div>
      </dl>
      <div class="s-overlay__feed">
        <h2 class="s-overlay__caption">{{ $t("overlay.activity") }}</h2>
        <TransitionGroup
          v-if="data?.feed.length"
          tag="ol"
          name="s-overlay-event"
          class="s-overlay__events"
        >
          <li
            v-for="item in data.feed.slice(0, 6)"
            :key="item.id"
            class="s-overlay__event"
            :data-kind="item.kind"
          >
            <span class="s-overlay__icon" aria-hidden="true"
              ><UiIcon :name="symbols[item.kind]" :size="16"
            /></span>
            <div class="s-overlay__copy">
              <div class="s-overlay__byline">
                <span>{{ item.handle ? "@" + item.handle : $t("overlay.learner") }}</span
                ><time :datetime="item.at">{{ ago(item.at) }}</time>
              </div>
              <p class="s-overlay__action">
                {{ verbs[item.kind] }}<template v-if="item.detail"> · {{ item.detail }}</template>
              </p>
              <p v-if="item.kind !== 'new_learner'" class="s-overlay__subject">
                {{ item.itemTitle ?? item.trackTitle ?? $t("overlay.personalTrack") }}
              </p>
            </div>
          </li>
        </TransitionGroup>
        <p v-else class="s-overlay__empty">{{ $t("overlay.empty") }}</p>
      </div>
    </div>
  </section>
</template>
<style scoped>
.s-overlay {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: flex-end;
  height: 100dvh;
  overflow: hidden;
  padding: var(--s-2);
  background: transparent;
  color: var(--s-ink);
  color-scheme: dark;
}
.s-overlay__column {
  width: 100%;
  max-width: 24rem;
  display: grid;
  gap: var(--s-1);
}
.s-overlay__header,
.s-overlay__metrics,
.s-overlay__feed {
  border: 1px solid var(--s-line);
  background: var(--s-surface);
  border-radius: var(--s-radius-md);
}
.s-overlay__header {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  padding: var(--s-3);
  background: var(--s-raised);
}
.s-overlay__brand {
  margin: 0;
  font-size: var(--s-text-xl);
  line-height: 1;
  letter-spacing: -0.03em;
}
.s-overlay__signal,
.s-overlay__metrics,
.s-overlay__caption,
.s-overlay__byline,
.s-overlay__action {
  font-family: var(--s-font-mono);
}
.s-overlay__signal {
  margin-inline-start: auto;
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-sage);
  font-size: var(--s-text-xs);
}
.s-overlay__signal i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: currentColor;
  animation: s-overlay-pulse 2.4s ease-in-out infinite;
}
@keyframes s-overlay-pulse {
  50% {
    opacity: 0.55;
  }
}
.s-overlay__metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  padding: var(--s-3) 0;
  margin: 0;
}
.s-overlay__metrics > div {
  display: flex;
  flex-direction: column-reverse;
  gap: var(--s-1);
  padding-inline: var(--s-3);
}
.s-overlay__metrics > div + div {
  border-inline-start: 1px solid var(--s-line);
}
.s-overlay__metrics dt {
  color: var(--s-muted);
  font-size: var(--s-text-xs);
  line-height: 1.35;
}
.s-overlay__metrics dt span {
  display: block;
  white-space: nowrap;
}
.s-overlay__metrics dd {
  margin: 0;
  font-size: var(--s-text-2xl);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.s-overlay__metrics > div:first-child dd {
  color: var(--s-copper);
}
.s-overlay__feed {
  overflow: hidden;
}
.s-overlay__caption {
  margin: 0;
  padding: var(--s-3);
  font-size: var(--s-text-xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--s-stone);
}
.s-overlay__events {
  padding: 0;
  margin: 0;
  position: relative;
}
.s-overlay__event {
  /* Align every kind to the same three-line slot. A signup has no subject;
     replacing it must not shift the bottom-anchored header or statistics. */
  --overlay-row-padding: var(--s-2);
  min-block-size: calc(
    1px + 2 * var(--overlay-row-padding) + 2.9 * var(--s-text-xs) + 1.45 * var(--s-text-md)
  );
  display: flex;
  align-items: flex-start;
  gap: var(--s-3);
  border-top: 1px solid var(--s-line);
  padding: var(--overlay-row-padding) var(--s-3);
  background: var(--s-surface);
}
.s-overlay__icon {
  margin-top: 0.125rem;
  color: var(--s-stone);
}
[data-kind="exercise_solved"] .s-overlay__icon,
[data-kind="quiz_passed"] .s-overlay__icon {
  color: var(--s-sage);
}
[data-kind="new_learner"] .s-overlay__icon {
  color: var(--s-copper);
}
.s-overlay__copy {
  min-width: 0;
  flex: 1;
}
.s-overlay__byline {
  display: flex;
  align-items: baseline;
  gap: var(--s-2);
  justify-content: space-between;
  color: var(--s-muted);
  font-size: var(--s-text-xs);
  line-height: 1.4;
}
.s-overlay__byline span,
.s-overlay__subject,
.s-overlay__action {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.s-overlay__byline time {
  flex: none;
  font-variant-numeric: tabular-nums;
}
.s-overlay__subject,
.s-overlay__action {
  margin: 0;
}
.s-overlay__subject {
  font-size: var(--s-text-md);
  line-height: 1.45;
}
.s-overlay__action {
  font-size: var(--s-text-xs);
  color: var(--s-stone);
  line-height: 1.5;
}
.s-overlay__empty {
  margin: 0;
  padding: var(--s-2) var(--s-3) var(--s-4);
  color: var(--s-muted);
}
/* Vue retains a leaving row until the next frame. It must not temporarily
   become a seventh grid row, moving the entire overlay up and back. */
.s-overlay-event-leave-active {
  position: absolute;
  inset-inline: 0;
  visibility: hidden;
}
.s-overlay-event-enter-active,
.s-overlay-event-move {
  transition:
    transform var(--s-dur-3) var(--s-ease),
    opacity var(--s-dur-3) var(--s-ease);
}
.s-overlay-event-enter-from {
  opacity: 0;
  transform: translateY(-0.5rem);
}
@media (max-height: 39rem) {
  .s-overlay__event:nth-child(n + 6) {
    display: none;
  }
}
@media (max-height: 35rem) {
  .s-overlay__header,
  .s-overlay__caption {
    padding-block: var(--s-2);
  }
  .s-overlay__metrics {
    padding-block: var(--s-2);
  }
  .s-overlay__event {
    --overlay-row-padding: calc(var(--s-1) / 2);
  }
}
@media (prefers-reduced-motion: reduce) {
  .s-overlay__signal i {
    animation: none;
  }
  .s-overlay-event-enter-active,
  .s-overlay-event-move {
    transition: none;
  }
}
</style>
<style>
/* Used only by the OBS layout; the same component is also embedded in the design showcase. */
html.s-overlay-canvas:root:has(.s-root),
html.s-overlay-canvas body,
html.s-overlay-canvas .s-root {
  background: transparent;
}
html.s-overlay-canvas:root:has(.s-root) {
  color-scheme: only light;
}
</style>
