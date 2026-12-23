<script setup lang="ts">
const props = withDefaults(
  defineProps<{ name: string; src?: string | null; size?: number; round?: boolean }>(),
  {
    size: 28,
  },
);
const image = useTemplateRef("image");
const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);
// An image can fail before hydration installs the error handler.
onMounted(() => {
  if (image.value?.complete && !image.value.naturalWidth) failed.value = true;
});
const initials = computed(() =>
  props.name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join(""),
);
</script>
<template>
  <span class="s-avatar" :class="{ 's-avatar--round': round }" :style="{ '--_size': size + 'px' }">
    <img
      v-if="src && !failed"
      ref="image"
      :src="src"
      alt=""
      :width="size"
      :height="size"
      @error="failed = true"
    />
    <span v-else aria-hidden="true">{{ initials }}</span>
  </span>
</template>
<style scoped>
.s-avatar {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: var(--_size);
  height: var(--_size);
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  background: var(--s-well);
  color: var(--s-muted);
  font: 600 max(var(--s-text-xs), calc(var(--_size) * 0.38)) / 1 var(--s-font-mono);
  overflow: hidden;
}
.s-avatar--round {
  border: 0;
  border-radius: var(--s-radius-pill);
  background: var(--s-selected);
  color: var(--s-copper);
}
.s-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
