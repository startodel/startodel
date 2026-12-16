<script setup lang="ts">
import { SliderRange, SliderRoot, SliderThumb, SliderTrack } from "reka-ui";
import { useLearningRadioSession } from "../../radio/session";
import { createLearningRadio, loudness } from "../../radio/station";

const props = defineProps<{ preview?: boolean }>();
const session = useLearningRadioSession();
const radio = props.preview ? undefined : session?.activate(createLearningRadio);
const { t } = useI18n();
const styles = computed(() => [
  { value: "cafe" as const, label: t("radio.style.cafe") },
  { value: "pocket" as const, label: t("radio.style.pocket") },
  { value: "daylight" as const, label: t("radio.style.daylight") },
  { value: "ambient" as const, label: t("radio.style.ambient") },
  { value: "downtempo" as const, label: t("radio.style.downtempo") },
]);
const genres = computed(() => (props.preview ? ["pocket"] : (radio?.genres.value ?? ["pocket"])));
const volume = computed(() => (props.preview ? 20 : (radio?.volume.value ?? 20)));
const phase = computed(() => (props.preview ? "off" : (radio?.phase.value ?? "off")));
const running = computed(() => ["preparing", "playing", "paused"].includes(phase.value));
const action = computed(() => {
  if (phase.value === "playing") return t("radio.pause");
  if (phase.value === "paused") return t("radio.resume");
  return t("radio.play");
});
const status = computed(() => {
  switch (phase.value) {
    case "playing":
      return volume.value ? t("radio.state.playing") : t("radio.state.silent");
    case "paused":
      return t("radio.state.paused");
    case "preparing":
      return t("radio.state.preparing");
    case "error":
      return t("radio.state.error");
    default:
      return t("radio.state.off");
  }
});
const transport = ref<HTMLElement>();

function play() {
  if (props.preview || !radio || phase.value === "preparing") return;
  if (running.value) void radio.toggle();
  else void radio.start();
}

function stop() {
  radio?.stop();
  transport.value
    ?.querySelector<HTMLButtonElement>(".s-learning-radio-station__play")
    ?.focus({ preventScroll: true });
}

function setLevel(levels?: number[]) {
  if (props.preview || levels?.[0] === undefined) return;
  const level = loudness[levels[0]];
  if (level !== undefined) radio?.setVolume(level);
}
</script>

<template>
  <section class="s-learning-radio-station" :aria-label="$t('radio.title')">
    <div class="s-learning-radio-station__deck">
      <div ref="transport" class="s-learning-radio-station__transport">
        <UiButton
          class="s-learning-radio-station__play"
          variant="primary"
          :icon="phase === 'playing' ? 'pause' : 'play'"
          :loading="phase === 'preparing'"
          :disabled="preview"
          :label="action"
          :title="action"
          @click="play"
        />
        <div class="s-learning-radio-station__station">
          <strong>{{ $t("radio.title") }}</strong>
          <p class="s-label" role="status">
            <span
              v-if="phase === 'playing' && volume"
              class="s-learning-radio-station__signal"
              aria-hidden="true"
            >
              <i /><i /><i /><i /><i />
            </span>
            {{ status }}
          </p>
        </div>
        <UiButton
          v-if="running"
          class="s-learning-radio-station__stop"
          size="sm"
          variant="ghost"
          icon="stop"
          :label="$t('radio.stop')"
          :title="$t('radio.stop')"
          @click="stop"
        />
      </div>
      <div class="s-learning-radio-station__volume s-label">
        <UiIcon :name="volume ? 'volume' : 'muted'" />
        <SliderRoot
          class="s-learning-radio-station__slider"
          :model-value="[loudness.findIndex((value) => value === volume)]"
          :max="loudness.length - 1"
          :disabled="preview"
          @update:model-value="setLevel"
        >
          <SliderTrack class="s-learning-radio-station__track">
            <SliderRange class="s-learning-radio-station__fill" />
          </SliderTrack>
          <!-- Six uneven gain steps. Announce real percentages even when AT ignores valuetext. -->
          <SliderThumb as-child>
            <span
              class="s-learning-radio-station__thumb"
              :aria-label="$t('radio.volume')"
              :aria-valuenow="volume"
              :aria-valuemax="loudness.at(-1)"
              :aria-valuetext="volume + '%'"
            />
          </SliderThumb>
        </SliderRoot>
        <span aria-hidden="true">{{ volume }}%</span>
      </div>
      <UiCollapsible :title="$t('radio.sound')" class="s-learning-radio-station__genres">
        <template #meta>
          <template v-if="genres.length === 1">
            {{ styles.find((item) => item.value === genres[0])?.label }}
          </template>
          <template v-else>
            <UiIcon name="shuffle" :size="14" />
            {{ $t("radio.shuffle", { count: genres.length }) }}
          </template>
        </template>
        <div class="s-learning-radio-station__choices">
          <UiCheckbox
            v-for="item in styles"
            :key="item.value"
            :model-value="genres.includes(item.value)"
            :disabled="preview || (genres.length === 1 && genres.includes(item.value))"
            @update:model-value="radio?.setGenre(item.value, $event)"
            >{{ item.label }}</UiCheckbox
          >
        </div>
      </UiCollapsible>
    </div>
  </section>
</template>

<style scoped>
.s-learning-radio-station__deck {
  max-width: 20rem;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-surface);
}
.s-learning-radio-station__transport,
.s-learning-radio-station__volume {
  display: grid;
  align-items: center;
  gap: var(--s-2);
}
.s-learning-radio-station__transport {
  grid-template-columns: auto minmax(0, 1fr) auto;
  column-gap: 0;
  padding: var(--s-3) 0 0 var(--s-3);
}
.s-learning-radio-station__play.s-button {
  --_h: 2.75rem;
  box-shadow:
    var(--s-shadow-contact),
    0 0 0 3px var(--s-surface),
    0 0 0 4px var(--s-divider);
}
.s-learning-radio-station__play :deep(.s-icon) {
  width: 1.25rem;
  height: 1.25rem;
}
.s-learning-radio-station__station {
  display: grid;
  gap: var(--s-1);
  padding-left: var(--s-3);
}
.s-learning-radio-station__stop.s-button {
  --_h: 2.75rem;
  position: relative;
}
.s-learning-radio-station__stop::before {
  content: "";
  position: absolute;
  inset: var(--s-2);
  border: 1px solid var(--s-divider);
  border-radius: inherit;
}
.s-learning-radio-station__station strong {
  font-size: var(--s-text-sm);
  color: var(--s-ink);
  line-height: 1.3;
  letter-spacing: -0.02em;
  text-wrap: balance;
}
.s-learning-radio-station__station p {
  margin: 0;
  display: flex;
  gap: var(--s-2);
  align-items: center;
}
.s-learning-radio-station__signal {
  display: flex;
  gap: 2px;
  align-items: center;
  color: var(--s-copper);
}
.s-learning-radio-station__signal i {
  height: 0.875rem;
  width: 2px;
  border-radius: var(--s-radius-pill);
  background: currentColor;
  transform: scaleY(0.45);
}
.s-learning-radio-station__signal i:nth-child(2) {
  transform: scaleY(0.85);
  animation-delay: -0.55s;
}
.s-learning-radio-station__signal i:nth-child(3) {
  transform: scaleY(0.65);
  animation-delay: -0.25s;
}
.s-learning-radio-station__signal i:nth-child(4) {
  transform: scaleY(1);
  animation-delay: -0.45s;
}
.s-learning-radio-station__signal i:nth-child(5) {
  animation-delay: -0.15s;
}
@media (prefers-reduced-motion: no-preference) {
  .s-learning-radio-station__signal i {
    animation-name: s-learning-radio-station-meter;
    animation-duration: 0.66s;
    animation-iteration-count: infinite;
    animation-direction: alternate;
  }
}
@keyframes s-learning-radio-station-meter {
  from {
    transform: scaleY(0.25);
  }
  to {
    transform: scaleY(1);
  }
}
.s-learning-radio-station__volume {
  padding: var(--s-1) var(--s-3) 0;
  grid-template-columns: auto minmax(0, 1fr) 3ch;
  text-align: end;
}
.s-learning-radio-station__slider {
  display: flex;
  align-items: center;
  height: var(--s-control-sm);
  position: relative;
  user-select: none;
  touch-action: none;
}
.s-learning-radio-station__slider:not([data-disabled]) {
  cursor: pointer;
}
.s-learning-radio-station__track {
  flex: 1;
  position: relative;
  height: 4px;
  border-radius: var(--s-radius-pill);
  background: var(--s-divider);
}
.s-learning-radio-station__fill {
  position: absolute;
  height: 100%;
  border-radius: inherit;
  background: var(--s-copper);
}
.s-learning-radio-station__thumb {
  width: 0.875rem;
  height: 0.875rem;
  background: var(--s-copper);
  border-radius: var(--s-radius-pill);
  box-shadow: var(--s-shadow-contact);
}
.s-learning-radio-station__deck .s-learning-radio-station__genres {
  border: none;
  border-top: 1px solid var(--s-line);
  border-radius: 0 0 var(--s-radius-md) var(--s-radius-md);
  background: transparent;
}
.s-learning-radio-station__genres :deep(.s-collapsible__trigger) {
  border-radius: inherit;
  text-align: start;
}
.s-learning-radio-station__genres :deep(.s-collapsible__trigger:focus-visible) {
  outline-offset: -3px;
}
.s-learning-radio-station__genres :deep(.s-collapsible__caret) {
  order: 1;
  rotate: 90deg;
}
.s-learning-radio-station__genres
  :deep(.s-collapsible__trigger[data-state="open"] .s-collapsible__caret) {
  rotate: -90deg;
}
.s-learning-radio-station__genres :deep(.s-collapsible__meta) {
  display: flex;
  align-items: center;
  gap: var(--s-1);
}
.s-learning-radio-station__genres :deep(.s-collapsible__inner) {
  padding: var(--s-1) var(--s-3);
}
.s-learning-radio-station__choices {
  display: grid;
  font-size: var(--s-text-sm);
}
.s-learning-radio-station__choices :deep(.s-check) {
  min-height: var(--s-control-sm);
  align-items: center;
}
.s-learning-radio-station__choices :deep(.s-check__box) {
  margin-top: 0;
}
</style>
