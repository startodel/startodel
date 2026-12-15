# Migrate a Node.js notification Exercise

This fictional Lesson teaches microtasks. A caller registers a callback, then prints `returned`. The callback must print `ready` afterward, even when the result is already available.

## Before

The original Owner reads this legacy Exercise with `get_lesson`. The report flags `notify` with `exercise_legacy_format`. The stored compatibility flag is present, so `hasRequiredForPracticeCompletion` is true.

```json
{
  "type": "exercise",
  "id": "notify",
  "title": "Defer a notification",
  "kind": "write",
  "language": "cjs",
  "requiredForPracticeCompletion": false,
  "prompt": "Defer the ready notification to a microtask.\n\n- Implement `notify(send)` so it calls `send('ready')` exactly once after returning.\n- Queue one microtask per call in the order the calls arrive.\n\n~~~input\n~~~\n\n~~~output\nreturned\nready\n~~~",
  "starterCode": "function notify(send) {\n  // TODO: schedule the notification\n}\n\nmodule.exports = notify\nif (require.main === module) {\n  notify(console.log)\n  console.log('returned')\n}\n",
  "solution": "The caller prints `returned` while the callback waits in the microtask queue. Once the current code finishes, the callback prints `ready`.\n\n~~~cjs\nfunction notify(send) {\n  queueMicrotask(() => send('ready'))\n}\n\nmodule.exports = notify\nif (require.main === module) {\n  notify(console.log)\n  console.log('returned')\n}\n~~~",
  "hints": [
    "Which line must run before the callback?",
    "A microtask waits until the current synchronous code finishes.",
    "Pass an arrow function to `queueMicrotask` and call `send` inside it."
  ]
}
```

## Review the draft

Call `draft_exercise_migration` with the Lesson’s `lessonId` and `blockId` of `notify`. Compare `draft` and `notes` with the original.

- The opening sentence becomes the goal and both bullets become requirements. The input fence is empty. The output ends in a newline.
- The draft moves the starter to `main.cjs` and the fenced answer to `solution.cjs`. It keeps the prose as `explanation`, assigns the three Hint tiers and drops the ignored flag.
- Confirm the proposed `node-26` runtime, `test` command, empty constraints and `capstone: false`. Replace the four TODO objects in `introduction`, `statement.estimatedMinutes`, `difficulty` and `checks`. The starter comment is for the learner.
- Add visible tests for delivery after return and repeated requests, plus a Hidden Test for queue order. Each test name matches its Check id. All three import `main.cjs` because the Runner substitutes the solution at the starter path.

## After

The task still asks for the same callback behavior, so keep `notify`. Pass this whole Block as `exercise` to `validate_exercise`.

```json
{
  "type": "exercise",
  "id": "notify",
  "title": "Defer a notification",
  "kind": "write",
  "introduction": "Use a microtask to let the caller finish before the notification arrives.",
  "statement": {
    "goal": "Defer the ready notification to a microtask.",
    "requirements": [
      "Implement `notify(send)` so it calls `send('ready')` exactly once after returning.",
      "Queue one microtask per call in the order the calls arrive."
    ],
    "examples": [{ "input": "", "output": "returned\nready\n" }],
    "constraints": [],
    "estimatedMinutes": 7
  },
  "difficulty": "easy",
  "capstone": false,
  "runtime": "node-26",
  "command": "test",
  "files": [
    {
      "role": "starter",
      "path": "main.cjs",
      "content": "function notify(send) {\n  // TODO: schedule the notification\n}\n\nmodule.exports = notify\nif (require.main === module) {\n  notify(console.log)\n  console.log('returned')\n}\n"
    },
    {
      "role": "solution",
      "path": "solution.cjs",
      "content": "function notify(send) {\n  queueMicrotask(() => send('ready'))\n}\n\nmodule.exports = notify\nif (require.main === module) {\n  notify(console.log)\n  console.log('returned')\n}\n"
    },
    {
      "role": "test",
      "path": "notify.test.mjs",
      "content": "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport notify from './main.cjs'\n\ntest('deferred', async () => {\n  const messages = []\n  notify(value => messages.push(value))\n  assert.deepEqual(messages, [])\n  await Promise.resolve()\n  assert.deepEqual(messages, ['ready'])\n})\n"
    },
    {
      "role": "test",
      "path": "repeat.test.mjs",
      "content": "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport notify from './main.cjs'\n\ntest('repeat', async () => {\n  const messages = []\n  const send = value => messages.push(value)\n  notify(send)\n  notify(send)\n  await Promise.resolve()\n  assert.deepEqual(messages, ['ready', 'ready'])\n})\n"
    },
    {
      "role": "hiddenTest",
      "path": "order.test.mjs",
      "content": "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport notify from './main.cjs'\n\ntest('order', async () => {\n  const seen = []\n  notify(() => seen.push(1))\n  queueMicrotask(() => seen.push(2))\n  notify(() => seen.push(3))\n  await Promise.resolve()\n  assert.deepEqual(seen, [1, 2, 3])\n})\n"
    }
  ],
  "checks": [
    {
      "id": "deferred",
      "title": "Delivers ready once after returning",
      "visibility": "visible",
      "onFail": "Check when you call `send` and what value it receives."
    },
    {
      "id": "repeat",
      "title": "Delivers each request to the same callback",
      "visibility": "visible",
      "onFail": "Queue a separate notification for each call, even when the callback is the same."
    },
    {
      "id": "order",
      "title": "Preserves microtask order",
      "visibility": "hidden",
      "onFail": "Schedule each notification as soon as its request arrives."
    }
  ],
  "hints": [
    { "tier": "nudge", "text": "Which line must run before the callback?" },
    { "tier": "concept", "text": "A microtask waits until the current synchronous code finishes." },
    {
      "tier": "near-solution",
      "text": "Pass an arrow function to `queueMicrotask` and call `send` inside it."
    }
  ],
  "explanation": "The caller prints `returned` while the callback waits in the microtask queue. Once the current code finishes, the callback prints `ready`."
}
```

All three Checks fail on the empty starter and pass on the solution. Running the solution directly prints the two lines in the example. With empty `findings`, save via `update_lesson_block`, refresh any Translations and run `check_track` again. The warning for `notify` changes to `exercise_block_not_migrated`.

## Move the Exercise to its Tracks

As the original Owner, call `migrate_lesson_exercises` with the source `lessonId` and `dryRun: true`. Review the preview for every Track sharing the Lesson. Repeat with the same `lessonId` and `dryRun: false`. Run `check_track` again to confirm the warning for `notify` is gone.
