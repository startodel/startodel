<script setup lang="ts">
import { sampleCode } from "../sample";
import type { LessonOutput } from "../../../composables/useLessonRunner";
const files = [
  {
    path: "main.js",
    code: "import { Worker } from 'node:worker_threads';\nnew Worker('./worker.js');",
  },
  { path: "worker.js", code: "console.log('Worker ready');" },
];
const mathFiles = [
  {
    path: "main.ts",
    code: "import { twice } from './math.ts';\nconst total = twice(21);\nconsole.log(total);",
  },
  {
    path: "math.ts",
    code: "/** Double the input. */\nexport function twice(n: number) { return n * 2; }",
  },
];
const annotatedFiles = [
  {
    path: "calc-worker.mjs",
    code: "import { parentPort } from 'node:worker_threads';\nconst sum = 3 + 5;\nparentPort.postMessage(sum);",
    notes: [{ from: 2, to: 3, text: "The worker sends the **sum** back to the main thread." }],
  },
  {
    path: "worker-main.mjs",
    code: "import { Worker } from 'node:worker_threads';\nconst job = new Worker('./calc-worker.mjs');\njob.once('message', sum => {\n  console.log('sum', sum);\n});\nconsole.log('ready');",
    notes: [
      { line: 2, text: "The new worker loads `calc-worker.mjs` on a separate thread." },
      { from: 3, to: 5, text: "The handler prints the first message from the worker." },
      { line: 6, text: "The main thread prints `ready` before it can handle the message." },
    ],
  },
];
const complete: LessonOutput = {
  status: "ok",
  exitCode: 0,
  signal: null,
  stdout: "Worker ready\n",
  stderr: "",
  stdoutTruncated: false,
  stderrTruncated: false,
  time: { cpu: 23, wall: 41 },
};
const outputs: LessonOutput[] = [
  complete,
  { ...complete, exitCode: 1, stdout: "", stderr: "Missing input" },
  {
    ...complete,
    status: "timeout",
    exitCode: null,
    signal: "SIGKILL",
    time: { wall: 5000, cpu: 15 },
  },
  { ...complete, status: "memory_limit", exitCode: null, signal: "SIGKILL", stdout: "" },
  {
    ...complete,
    status: "output_limit",
    exitCode: null,
    stdout: "1 2 3 4 5",
    stdoutTruncated: true,
  },
  { ...complete, status: "error", exitCode: null, stdout: "" },
];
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
      <UiCodeViewer
        code="pnpm install&#10;pnpm db:migrate&#10;pnpm dev"
        language="bash"
        :line-numbers="false"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-code-run"
      label="Runnable Code Block"
      note="Run shows a sample result."
      layout="block"
    >
      <UiCodeBlock
        block-id="sum"
        title="sum.ts"
        language="ts"
        code="const n: number = 6;&#10;console.log(n * 7);"
        runnable
        mode="edit-code"
        :runner="async () => ({ ...complete, stdout: '42\n' })"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-code-python"
      :label="$t('showcase.pythonExample')"
      :note="$t('showcase.sampleOutput')"
      layout="block"
    >
      <UiCodeBlock
        block-id="squares"
        title="main.py"
        language="python"
        code="squares = [n * n for n in range(4)]&#10;print(squares)"
        runnable
        :runner="async () => ({ ...complete, stdout: '[0, 1, 4, 9]\n' })"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-code-group"
      label="Code Block group"
      note="Run shows a sample result for both files."
      layout="block"
    >
      <UiCodeBlock
        block-id="workers"
        title="Worker threads"
        language="js"
        :files="files"
        entry="main.js"
        runnable
        :runner="async () => complete"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-editor-intelligence"
      label="Language Intelligence"
      note="Inspect the function call, type a dot after total for completions, or pass a string to see a diagnostic."
      layout="block"
    >
      <UiCodeBlock
        block-id="math"
        language="ts"
        :files="mathFiles"
        entry="main.ts"
        runnable
        :runner="async () => ({ ...complete, stdout: '42\n' })"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-code-notes" label="Annotated Code Block" layout="block">
      <UiCodeBlock
        title="receipt.js"
        language="js"
        lead="Follow the running total for two prices."
        code="const prices = [3, 5];&#10;let total = 0;&#10;for (const price of prices) {&#10;  total += price;&#10;}&#10;console.log(total);"
        :notes="[
          {
            from: 3,
            to: 5,
            text: 'Each price increases the total, first to **3**, then to **8**.',
          },
          { line: 6, text: 'The loop has finished, so the log prints the final total once.' },
        ]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-code-file-notes"
      label="Annotated Code Block group"
      layout="block"
    >
      <UiCodeBlock
        block-id="sum-worker"
        title="Worker threads"
        language="js"
        lead="Compare the order of the messages on the main thread."
        :files="annotatedFiles"
        entry="worker-main.mjs"
        runnable
        mode="run-only"
        :runner="async () => ({ ...complete, stdout: 'ready\nsum 8\n' })"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-code-prediction"
      label="Predict the output"
      note="Run shows sample output alongside your prediction and reveals the notes."
      layout="block"
    >
      <UiCodeBlock
        block-id="timer"
        title="timer.js"
        language="js"
        mode="predict-output"
        prediction="In what order will the two messages appear?"
        lead="The timer waits for the current work to finish."
        code="setTimeout(() => console.log('timer'), 0);&#10;console.log('now');"
        :notes="[
          { line: 1, text: 'A delay of zero schedules the callback for a later turn.' },
          { line: 2, text: 'This call prints `now` before the callback can print `timer`.' },
        ]"
        runnable
        :runner="async () => ({ ...complete, stdout: 'now\ntimer\n' })"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-code-output" label="Run results" layout="stack">
      <UiRunOutput v-for="(result, index) in outputs" :key="index" :result="result" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-code-unavailable" label="Runner unavailable" layout="block">
      <UiCodeBlock language="js" code="console.log('Ready');" runnable runner="unavailable" />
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
