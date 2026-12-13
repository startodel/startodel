<script setup lang="ts">
import { sampleCode } from "../sample";
const token = "stm_4f1c9a7be2d04c6f8a3b5d1e7c9f2a6b";
const prompt =
  "Use the Startodel MCP server. Read my Profile, then create a Track for my goal and write the first Lesson.";
</script>
<template>
  <ShowcaseSection id="code" title="Code and copy" :index="8">
    <template #lead
      >Functions, keywords, strings and numbers each have a high-contrast colour on the code
      surface. Tokens render as text.</template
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
      note="Single-line Quiz prompts and options support inline code, bold and italic."
      layout="stack"
    >
      <p class="s-read">
        <UiInline text="Which callback does **not** run in the *current* task?" />
      </p>
      <p>
        <UiInline text="The callback passed to `setTimeout(fn, 0)`." />
      </p>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-copy-field" label="Copy field" layout="stack">
      <UiCopyField label="MCP server URL" value="https://startodel.com/mcp" />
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
