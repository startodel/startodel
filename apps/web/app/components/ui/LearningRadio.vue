<script setup lang="ts">
import { useLearningRadio } from "../../radio/station";

const props = defineProps<{ preview?: boolean }>();
const radio = useLearningRadio();
const { t } = useI18n();
const styles = computed(() => [
  { value: "cafe" as const, label: t("radio.style.cafe") },
  { value: "pocket" as const, label: t("radio.style.pocket") },
  { value: "daylight" as const, label: t("radio.style.daylight") },
  { value: "ambient" as const, label: t("radio.style.ambient") },
  { value: "downtempo" as const, label: t("radio.style.downtempo") },
]);
const genres = computed(() => (props.preview ? ["pocket"] : (radio?.genres.value ?? ["pocket"])));
const volumes = [0, 10, 20, 35, 50, 70].map((n) => ({ value: String(n), label: n + "%" }));
const volume = computed({
  get: () => String(radio?.volume.value ?? 20),
  set: (value: string) => radio?.setVolume(Number(value)),
});
const phase = computed(() => (props.preview ? "off" : (radio?.phase.value ?? "off")));
const running = computed(() => ["preparing", "playing", "paused"].includes(phase.value));

function play() {
  if (props.preview || !radio) return;
  if (running.value) void radio.toggle();
  else void radio.start();
}
</script>

<template>
  <section
    class="s-radio"
    :data-phase="phase"
    :data-next="!preview && radio?.nextReady.value"
    :aria-label="$t('radio.title')"
  >
    <p class="s-eyebrow">{{ $t("radio.title") }}</p>
    <div class="s-radio__actions">
      <UiButton
        size="sm"
        :variant="running ? 'secondary' : 'primary'"
        :icon="phase === 'playing' ? 'pause' : 'play'"
        :disabled="phase === 'preparing' || preview"
        @click="play"
      >
        {{
          phase === "playing"
            ? $t("radio.pause")
            : phase === "paused"
              ? $t("radio.resume")
              : $t("radio.play")
        }}
      </UiButton>
      <UiButton v-if="running" size="sm" variant="ghost" icon="stop" @click="radio?.stop()">{{
        $t("radio.stop")
      }}</UiButton>
    </div>
    <p v-if="phase === 'preparing' || phase === 'error'" class="s-radio__caption" role="status">
      {{ phase === "error" ? $t("radio.state.error") : $t("radio.state.preparing") }}
    </p>
    <UiField :label="$t('radio.volume')">
      <UiSelect v-model="volume" :options="volumes" :disabled="preview" size="sm" />
    </UiField>
    <UiCollapsible :title="$t('radio.sound')" class="s-radio__genres">
      <template #meta>
        {{
          genres.length === 1
            ? styles.find((item) => item.value === genres[0])?.label
            : $t("radio.shuffle", { count: genres.length })
        }}
      </template>
      <div class="s-radio__choices">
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
  </section>
</template>

<style scoped>
.s-radio {
  display: grid;
  gap: var(--s-2);
}
.s-radio p {
  margin: 0;
}
.s-radio__caption {
  color: var(--s-muted);
  font-size: var(--s-text-sm);
}
.s-radio__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-1);
}
.s-radio__genres :deep(.s-collapsible__inner) {
  padding: var(--s-2) var(--s-3);
}
.s-radio__genres :deep(.s-collapsible__trigger) {
  text-align: start;
}
.s-radio__choices {
  display: grid;
  gap: var(--s-1);
  font-size: var(--s-text-sm);
}
</style>
