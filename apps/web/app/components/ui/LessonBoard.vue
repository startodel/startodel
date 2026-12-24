<script setup lang="ts">
import type { loadLessonBoard } from "../../utils/lesson-board";

const props = defineProps<{
  title: string;
  versionId: string;
  load: typeof loadLessonBoard;
}>();
const host = ref<HTMLElement>();
const preview = shallowRef<Awaited<ReturnType<typeof loadLessonBoard>>>();
const failed = ref(false);
const nearby = ref(false);
const visible = ref(false);
const retry = ref(0);
const { locale } = useI18n();

watch([nearby, visible, () => props.versionId, retry], async ([near, shown, id], _, cleanup) => {
  preview.value = undefined;
  failed.value = false;
  if (!near || !shown) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  try {
    const result = await props.load(id, controller.signal);
    if (!controller.signal.aborted) preview.value = result;
  } catch {
    if (!controller.signal.aborted) failed.value = true;
  }
});

function visibility() {
  visible.value = !document.hidden;
}
function hide() {
  visible.value = false;
}
let observer: IntersectionObserver | undefined;
onMounted(() => {
  visibility();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", visibility);
  observer = new IntersectionObserver(
    (entries) => {
      nearby.value = entries.at(-1)!.isIntersecting;
    },
    { rootMargin: "400px" },
  );
  observer.observe(host.value!);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  document.removeEventListener("visibilitychange", visibility);
  window.removeEventListener("pagehide", hide);
  window.removeEventListener("pageshow", visibility);
});
</script>
<template>
  <div ref="host" class="s-lesson-board">
    <strong class="s-lesson-board__title">{{ title }}</strong>
    <slot />
    <NuxtLinkLocale
      v-if="preview"
      class="s-lesson-board__open"
      :to="preview.to"
      :aria-label="$t('lessonBoard.openTitle', { title })"
      target="_blank"
      rel="noopener noreferrer nofollow"
      no-prefetch
      :lang="locale"
    >
      <span class="s-lesson-board__map s-grid" aria-hidden="true">
        <svg :viewBox="preview.viewBox" fill="none" stroke="currentColor">
          <path v-for="(path, i) of preview.paths" :key="i" :d="path" stroke-width="12" />
          <g v-for="box of preview.boxes" :key="box.id" :transform="`translate(${box.x} ${box.y})`">
            <rect :width="box.width" :height="box.height" rx="18" stroke-width="9" />
            <path d="M32 36h108M32 66h68" stroke-width="12" stroke-linecap="round" />
          </g>
        </svg>
      </span>
      <span>{{ $t("lessonBoard.open") }} <UiIcon name="external" :size="14" /></span>
    </NuxtLinkLocale>
    <UiNotice v-else-if="failed" tone="warning" :title="$t('lessonBoard.failed')" :lang="locale">
      <template #actions>
        <UiButton size="sm" @click="retry++">{{ $t("common.retry") }}</UiButton>
      </template>
    </UiNotice>
    <UiNotice
      v-else-if="preview === null"
      icon="link-off"
      :title="$t('lessonBoard.unavailable')"
      :lang="locale"
    />
    <div v-else class="s-lesson-board__wait" :lang="locale">
      <UiPending :label="$t('lessonBoard.loading')" />
    </div>
  </div>
</template>
<style scoped>
.s-lesson-board {
  display: grid;
  gap: var(--s-3);
  grid-template-columns: minmax(0, 1fr);
}
.s-lesson-board__title {
  font-size: var(--s-text-lg);
  line-height: 1.35;
}
.s-lesson-board__open,
.s-lesson-board__wait {
  display: flex;
  align-items: center;
  gap: var(--s-4);
  min-height: 5rem;
  padding-inline-end: var(--s-3);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  overflow: hidden;
  color: var(--s-stone);
  background: var(--s-surface);
  font: 550 var(--s-text-sm) / 1.5 var(--s-font-mono);
}
.s-lesson-board__wait {
  justify-content: center;
}
.s-lesson-board__open:hover {
  border-color: currentColor;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.s-lesson-board__map {
  flex: 0 0 min(38%, 9rem);
  border-inline-end: 1px solid var(--s-line);
  padding: var(--s-2);
}
.s-lesson-board__map svg {
  display: block;
  width: 100%;
  height: 4rem;
}
.s-lesson-board__map rect {
  fill: var(--s-raised);
}
</style>
