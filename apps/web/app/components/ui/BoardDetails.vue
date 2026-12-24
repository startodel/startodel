<script setup lang="ts">
import type { BoardDetail } from "@startodel/core";

defineProps<{ blocks: BoardDetail[]; focused?: boolean }>();
</script>
<template>
  <div class="s-board-details s-prose" :class="{ 'is-focused': focused }">
    <template v-for="(block, index) in blocks" :key="index">
      <p v-if="block.type === 'paragraph'">{{ block.text }}</p>
      <component v-else-if="block.type === 'list'" :is="block.ordered ? 'ol' : 'ul'">
        <li v-for="(item, i) in block.items" :key="i">{{ item }}</li>
      </component>
      <figure v-else>
        <figcaption v-if="block.language" class="s-label">{{ block.language }}</figcaption>
        <pre><code>{{ block.text }}</code></pre>
      </figure>
    </template>
  </div>
</template>
<style scoped>
.s-board-details {
  --s-read-size: 1rem;
  margin-block: var(--s-3);
}
.s-board-details :is(p, li) {
  white-space: pre-wrap;
}
.s-board-details figcaption {
  margin-bottom: var(--s-1);
}
/* Keep one scroll area for the entire explanation, even on a phone. */
.s-board-details.s-prose pre code {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 2;
}
@media (width > 49rem) {
  .s-board-details.is-focused {
    --s-read-size: clamp(18px, 1.4vw, 24px);
  }
  .s-board-details.is-focused pre {
    font-size: clamp(14px, 1.1vw, 18px);
  }
}
</style>
