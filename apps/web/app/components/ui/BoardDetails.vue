<script setup lang="ts">
import { isBoardVisual } from "@startodel/core";
import type { FocusDetail } from "../../ui-types/board-focus-pages";
import type { CodeToken } from "../../utils/code-tokens";

const props = defineProps<{ blocks: FocusDetail[]; focused?: boolean }>();
const tokens = shallowRef<(CodeToken[] | undefined)[]>([]);

async function highlight(block: FocusDetail) {
  if (block.type !== "code" || !block.language) return;
  const { text, language, codeRange } = block;
  try {
    const { inlineCodeTokens } = await import("../../utils/code-tokens");
    return await inlineCodeTokens(text, language, codeRange);
  } catch {
    // A missing grammar must never interrupt a presentation.
    return undefined;
  }
}

onMounted(() =>
  watchEffect(async (onCleanup) => {
    // A step or continuation can change while its grammar is loading.
    let current = true;
    onCleanup(() => (current = false));
    tokens.value = [];
    const result = await Promise.all(props.blocks.map(highlight));
    if (current) tokens.value = result;
  }),
);
</script>
<template>
  <div class="s-board-details s-prose" :class="{ 'is-focused': focused }">
    <template v-for="(block, index) in blocks" :key="index">
      <p v-if="block.type === 'paragraph'">{{ block.text }}</p>
      <component
        v-else-if="block.type === 'list'"
        :is="block.ordered ? 'ol' : 'ul'"
        :start="block.ordered ? block.start : undefined"
      >
        <li v-for="(item, i) in block.items" :key="i">{{ item }}</li>
      </component>
      <UiBoardVisual v-else-if="isBoardVisual(block)" :block="block" :focused="focused" />
      <figure v-else>
        <figcaption v-if="block.language" class="s-label">{{ block.language }}</figcaption>
        <pre><code><template v-if="tokens[index]"><span v-for="(token, i) in tokens[index]" :key="i" :style="{ color: token.color }">{{ token.content }}</span></template><template v-else>{{ block.text }}</template></code></pre>
      </figure>
    </template>
  </div>
</template>
<style scoped>
.s-board-details {
  --s-read-size: 1rem;
  margin-block: var(--s-3);
}
.s-board-details > :deep(p),
.s-board-details li {
  white-space: pre-wrap;
}
.s-board-details figcaption {
  margin-bottom: var(--s-1);
}
/* Let code wrap rather than hiding a long line off the side of the paper. */
.s-root .s-board-details.s-prose pre code {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 2;
}
.s-root .s-board-details.is-focused {
  line-height: 1.65;
}
/* A wider paper for long headings must not enlarge container-scaled metrics. */
.s-board-details.is-focused > :deep(.s-board-visual) {
  max-width: var(--focus-visual-width, none);
}
.s-root .s-board-details.is-focused > * + * {
  margin-top: 1.05em;
}
.s-root .s-board-details.is-focused pre {
  font-size: 14px;
  line-height: 1.65;
  padding: var(--s-4);
  overflow: clip;
}
@media (width > 49rem) and (height > 32rem) {
  .s-board-details.is-focused {
    --s-read-size: clamp(18px, 1.4vw, 24px);
  }
  .s-root .s-board-details.is-focused pre {
    font-size: clamp(14px, 1.1vw, 18px);
  }
}
@media (height <= 36rem) {
  .s-root .s-board-details.is-focused {
    margin-block: var(--s-2);
  }
  .s-root .s-board-details.is-focused pre {
    padding: var(--s-2);
  }
}
</style>
