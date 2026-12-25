# One timer, two audiences

The same two lines can answer different questions. Choose the explanation and the check that fit this Track Audience. Keep the reason visible outside the code dialog. Track Source [Node.js 26, scheduling a timer](https://nodejs.org/docs/latest-v26.x/api/timers.html#settimeoutcallback-delay-args).

**For a beginner who can read a JavaScript function.** You asked for a reminder with a delay of zero. Can the reminder interrupt the message you are printing now? Use the Prediction below if both orders seem plausible. Follow it with the beginner explanation in the Lesson feed so the reader can reason about another message without opening the code dialog.

**For a senior developer investigating a late reminder.** Use the same source with `mode: "run-only"` and omit `prediction`. The two labels show order. Can they tell you whether the timer was late? Node.js uses a one-millisecond delay for the requested zero. The callback still waits for the current work to release the event loop. Compare timestamps for scheduling, the end of synchronous work and the callback. If that work lasts twenty milliseconds, the late log alone cannot establish a timer fault. Use this diagnosis in place of a Quiz on basic order.

## Shared Code Block

```json
{
  "type": "code",
  "runnable": true,
  "mode": "predict-output",
  "runtime": "node-26",
  "title": "reminder.mjs",
  "expectedOutput": "now\nreminder\n",
  "prediction": "Which message prints first, reminder or now?",
  "explanation": "The immediate message prints before the timer callback runs.",
  "language": "js",
  "code": "setTimeout(() => console.log('reminder'), 0);\nconsole.log('now');",
  "notes": [
    {
      "line": 1,
      "text": "The timer receives a function to print `reminder` later. Requesting a delay of zero still leaves your current work to finish."
    },
    {
      "line": 2,
      "text": "This call prints `now` while the current code has control. The timer can print `reminder` afterward."
    }
  ]
}
```

## Beginner Theory Block

```json
{
  "type": "theory",
  "title": "Can the reminder interrupt?",
  "markdown": "Suppose a program sets a timer with a delay of zero to print `reminder`, then immediately prints `now`. The function that prints `reminder` is a **callback** you pass to `setTimeout`. The timer can call it only after the current code finishes, so `now` comes first.\n\nSuppose the current code also prints `ready` immediately after `now`. Could the reminder come between them? Explain why.\n\nBoth messages belong to the same stretch of code. The timer has to wait for both, so the reminder still comes last."
}
```

## Beginner Quiz Block

```json
{
  "type": "quiz",
  "questions": [
    {
      "prompt": "You schedule a zero-delay reminder, then immediately print a message. Which message appears first?",
      "options": [
        {
          "text": "The reminder",
          "feedback": "The timer function waits while the current code finishes."
        },
        {
          "text": "The immediate message",
          "feedback": "Yes. The current code still has control."
        }
      ],
      "correctIndex": 1,
      "explanation": "The timer cannot interrupt the current code.",
      "variants": [
        {
          "prompt": "A function schedules a zero-delay reminder. Just before returning it prints one last message. Which appears first?"
        }
      ]
    },
    {
      "prompt": "Where should you put a message that must print when the reminder runs?",
      "options": [
        {
          "text": "Inside the timer function",
          "feedback": "Yes. That function runs when the timer gets its turn."
        },
        {
          "text": "Just after scheduling the timer",
          "feedback": "That line runs while the timer is still waiting."
        }
      ],
      "correctIndex": 0,
      "explanation": "Scheduling the reminder and running it are separate steps.",
      "variants": [
        {
          "prompt": "A reminder prints a message when its timer fires. Where should a second message go if it must wait for that same timer?"
        }
      ]
    }
  ]
}
```

## Optional Track Exercise

For learners who can edit a function and pass functions as arguments, try a parcel counter. Pass this `body`, the Track id and the saved Lesson id in `unlockedBy` to `create_track_exercise`. Call `validate_exercise` with the returned `exerciseId`.

The visible test controls the timer. It records both calls, so counting immediately and saving later fails even if the printed number looks right. The Hidden Test changes the total while the timer waits. A fixed answer of one would miss those arrivals.

```json
{
  "type": "exercise",
  "title": "Count a parcel on arrival",
  "introduction": "A warehouse counts a parcel when its timer fires. The starter saves zero before the parcel arrives. The supplied `increment()` adds one to the current total and returns the new count. `save(n)` records that number. The example starts at zero and prints the saved count.",
  "statement": {
    "goal": "Fix `saveLater(increment, save)` in `main.cjs` so it records the count at arrival.",
    "requirements": [
      "Wait for the timer before calling either function.",
      "Call `increment()` once, then call `save` once with the number it returns."
    ],
    "examples": [
      {
        "input": "",
        "output": "1\n"
      }
    ],
    "constraints": ["Other parcels can arrive while the timer waits."],
    "estimatedMinutes": 5
  },
  "difficulty": "easy",
  "capstone": false,
  "kind": "fix",
  "runtime": "node-26",
  "command": "test",
  "files": [
    {
      "path": "main.cjs",
      "role": "starter",
      "content": "function saveLater(increment, save) {\n  let count = 0;\n  setTimeout(() => {\n    count = increment();\n  }, 0);\n  save(count);\n}\nmodule.exports = saveLater;\nif (require.main === module) {\n  let total = 0;\n  function addParcel() {\n    total += 1;\n    return total;\n  }\n  saveLater(addParcel, console.log);\n}"
    },
    {
      "path": "save.test.mjs",
      "role": "test",
      "content": "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport saveLater from './main.cjs';\ntest('updated', t => {\n  t.mock.timers.enable({ apis: ['setTimeout'] });\n  const calls = [];\n  function increment() {\n    calls.push('increment');\n    return 1;\n  }\n  saveLater(increment, n => calls.push(n));\n  assert.deepEqual(calls, []);\n  t.mock.timers.runAll();\n  assert.deepEqual(calls, ['increment', 1]);\n});"
    },
    {
      "path": "parcels.test.mjs",
      "role": "hiddenTest",
      "content": "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport saveLater from './main.cjs';\ntest('arrivals', t => {\n  const timers = t.mock.timers;\n  timers.enable({ apis: ['setTimeout'] });\n  let total = 4;\n  const saved = [];\n  saveLater(() => ++total, n => saved.push(n));\n  total += 2;\n  timers.runAll();\n  assert.equal(total, 7);\n  assert.deepEqual(saved, [7]);\n});"
    },
    {
      "path": "answer.cjs",
      "role": "solution",
      "content": "function saveLater(increment, save) {\n  setTimeout(() => {\n    const count = increment();\n    save(count);\n  }, 0);\n}\nmodule.exports = saveLater;\nif (require.main === module) {\n  let total = 0;\n  function addParcel() {\n    total += 1;\n    return total;\n  }\n  saveLater(addParcel, console.log);\n}"
    }
  ],
  "checks": [
    {
      "id": "updated",
      "title": "Wait for the timer, then increment and save once",
      "visibility": "visible",
      "onFail": "Which calls have already happened when saveLater returns?"
    },
    {
      "id": "arrivals",
      "title": "Use the current count",
      "visibility": "hidden",
      "onFail": "The total may have changed since the timer was set."
    }
  ],
  "hints": [
    {
      "tier": "nudge",
      "text": "Scheduling a timer lets the current function continue. Even a zero delay leaves the callback for later."
    },
    {
      "tier": "concept",
      "text": "Trace the two calls in `saveLater`. Which one runs while the timer is still waiting?"
    },
    {
      "tier": "near-solution",
      "text": "Start your trace with `count = 0`. Mark the first point where that zero can change. Which value does the starter save?"
    }
  ],
  "explanation": "The starter saves its initial zero before the timer calls `increment`. Moving the increment earlier would count a parcel before it arrives. In the callback, `increment()` reads the current total and adds one. Passing its return value to `save` records that arrival even if other parcels got there first."
}
```
