<script setup lang="ts">
import { mermaidImage } from "../../utils/mermaid-image";
const props = defineProps<{
  title: string;
  caption: string;
  source: string;
  stageHeight?: string;
}>();
const host = useTemplateRef("host");
const visible = ref(false);
const themeRevision = ref(0);
const state = ref<"loading" | "failed" | "ready">("loading");
const image = ref("");

onMounted(() => {
  const element = host.value!;
  const observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) {
      visible.value = true;
      observer.disconnect();
    }
  });
  observer.observe(element);
  const themeChanged = () => themeRevision.value++;
  const themes = new MutationObserver(themeChanged);
  for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
    themes.observe(parent, { attributes: true, attributeFilter: ["data-theme"] });
  }
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  scheme.addEventListener("change", themeChanged);
  onBeforeUnmount(() => {
    observer.disconnect();
    themes.disconnect();
    scheme.removeEventListener("change", themeChanged);
  });
});
watch([visible, () => props.source, themeRevision], async ([seen, source], _, onCleanup) => {
  if (!seen || !host.value) return;
  const controller = new AbortController();
  let url: string | undefined;
  onCleanup(() => {
    controller.abort();
    if (url) URL.revokeObjectURL(url);
  });
  state.value = "loading";
  try {
    url = await mermaidImage(source, host.value, controller.signal);
    if (controller.signal.aborted) URL.revokeObjectURL(url);
    else {
      image.value = url;
      state.value = "ready";
    }
  } catch {
    if (!controller.signal.aborted) state.value = "failed";
  }
});
</script>
<template>
  <div ref="host" class="s-mermaid">
    <UiLessonDiagram
      :title="title"
      :description="caption"
      :state="state"
      :stage-height="stageHeight"
    >
      <template v-if="$slots.caption" #caption><slot name="caption" /></template>
      <img class="s-mermaid__image" :src="image" alt="" @error="state = 'failed'" />
    </UiLessonDiagram>
  </div>
</template>
<style scoped>
.s-mermaid {
  min-width: 0;
}
/* The isolated renderer samples its palette in the theme that surrounds this diagram. */
.s-mermaid :deep(iframe) {
  color: var(--s-ink);
  background-color: var(--s-surface);
  border-color: var(--s-copper);
}
/* Natural size, centered. Only a diagram wider or taller than the block scales down. */
.s-mermaid__image {
  display: block;
  width: auto;
  max-width: 100%;
  height: auto;
  max-height: 40rem;
  margin-inline: auto;
}
.s-diagram__stage--expanded .s-mermaid__image {
  max-width: none;
  max-height: none;
}
</style>
