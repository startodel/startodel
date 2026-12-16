<script setup lang="ts">
import { useLearningRadioSession } from "../../radio/session";

const props = defineProps<{ topBar?: boolean; preview?: boolean }>();
const session = useLearningRadioSession();
const { t } = useI18n();
const station = computed(() => (props.preview ? undefined : session?.radio.value));
const playing = computed(() => station.value?.phase.value === "playing");
const audible = computed(() => playing.value && Boolean(station.value?.volume.value));
const label = computed(() => {
  const title = t("radio.title");
  if (playing.value)
    return title + ": " + (audible.value ? t("radio.state.playing") : t("radio.state.silent"));
  if (station.value?.phase.value === "paused") return title + ": " + t("radio.state.paused");
  return title;
});
const open = ref(false);
const trigger = useTemplateRef("trigger");
// The rail and the top bar swap at the shell's container breakpoint. Never
// leave an orphaned portal pointing at a hidden trigger after rotating a device.
watch(open, (visible, _, onCleanup) => {
  if (!visible || !trigger.value) return;
  const observer = new ResizeObserver(([entry]) => {
    if (entry?.contentRect.width === 0) open.value = false;
  });
  observer.observe(trigger.value);
  onCleanup(() => observer.disconnect());
});
</script>

<template>
  <UiPopover v-model:open="open" compact :side="topBar ? 'bottom' : 'right'" align="end">
    <template #trigger>
      <button
        ref="trigger"
        class="s-nav-radio"
        :class="{ 'is-playing': playing }"
        type="button"
        :aria-label="label"
        :title="label"
      >
        <span v-if="audible" class="s-nav-radio__signal" aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
        <UiIcon v-else :name="playing ? 'muted' : 'headphones'" :size="20" />
      </button>
    </template>
    <LazyUiLearningRadio :preview="preview" />
  </UiPopover>
</template>

<style scoped>
.s-nav-radio {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--s-radius-sm);
  color: var(--s-muted);
  transition:
    background var(--s-dur-1) var(--s-ease),
    color var(--s-dur-1) var(--s-ease);
}
.s-nav-radio:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
.s-nav-radio[aria-expanded="true"] {
  background: var(--s-selected);
  color: var(--s-stone);
}
.s-nav-radio.is-playing {
  color: var(--s-copper);
}
.s-nav-radio__signal {
  display: flex;
  gap: 2px;
  align-items: center;
}
.s-nav-radio__signal i {
  height: 1.25rem;
  width: 2px;
  border-radius: var(--s-radius-pill);
  background: currentColor;
  transform: scaleY(0.35);
}
.s-nav-radio__signal i:nth-child(2) {
  transform: scaleY(0.7);
  animation-delay: -0.61s;
}
.s-nav-radio__signal i:nth-child(3) {
  transform: scaleY(1);
  animation-delay: -0.38s;
}
.s-nav-radio__signal i:nth-child(4) {
  transform: scaleY(0.55);
  animation-delay: -0.95s;
}
.s-nav-radio__signal i:nth-child(5) {
  animation-delay: -0.15s;
}
@media (prefers-reduced-motion: no-preference) {
  .s-nav-radio__signal i {
    animation-name: s-radio-wave;
    animation-duration: 1.35s;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
  }
}
@keyframes s-radio-wave {
  0%,
  100% {
    transform: scaleY(0.22);
  }
  26% {
    transform: scaleY(0.95);
  }
  57% {
    transform: scaleY(0.38);
  }
  76% {
    transform: scaleY(0.68);
  }
}
</style>
