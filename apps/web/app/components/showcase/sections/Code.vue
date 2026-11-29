<script setup lang="ts">
import { sampleCode } from "../sample";
const token = "stm_4f1c9a7be2d04c6f8a3b5d1e7c9f2a6b";
const prompt =
  "Use the Startodel MCP server. Read my Profile, then create a Track for my goal and write the first Lesson.";
</script>
<template>
  <ShowcaseSection id="code" title="Code and copy" :index="8">
    <template #lead
      >Code is highlighted with the same metals as the interface. Tokens are rendered as text, never
      as markup.</template
    >
    <ShowcaseSpecimen id="specimen-code-block" label="Code block" layout="block">
      <UiCodeBlock :code="sampleCode" language="ts" title="event-loop.ts" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-code-block-plain"
      label="Code block · no title, no line numbers"
      layout="block"
    >
      <UiCodeBlock
        code="pnpm install&#10;pnpm db:migrate&#10;pnpm dev"
        language="bash"
        :line-numbers="false"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-inline"
      label="Inline"
      note="Short text from an agent. Backticks mark code and everything else stays text, markup included"
      layout="stack"
    >
      <p class="s-read">
        <UiInline text="Why does `setTimeout(fn, 0)` run after `Promise.resolve().then(fn)`?" />
      </p>
      <p>
        <UiInline text="A tag such as <b>bold</b> is shown as written, and `<script>` is code." />
      </p>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-copy-field" label="Copy field" layout="stack">
      <UiCopyField label="MCP server URL" value="https://startodel.ru/mcp" />
      <UiCopyField
        label="MCP Token"
        :value="token"
        secret
        hint="Shown once. Store it in your agent’s configuration."
      />
      <UiCopyField label="Prompt for your agent" :value="prompt" multiline />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
