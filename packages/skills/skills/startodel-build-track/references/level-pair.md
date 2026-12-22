# One timer, two audiences

The same two lines can answer different questions. Choose the explanation and the check that fit this Track Audience. Keep the reason visible outside the code dialog. Track Source [Node.js 26, scheduling a timer](https://nodejs.org/docs/latest-v26.x/api/timers.html#settimeoutcallback-delay-args).

**For a beginner who can read a JavaScript function.** You asked for a reminder with a delay of zero. Can the reminder interrupt the message you are printing now? Use the Prediction below if both orders seem plausible. The timer receives a function to call later, called a **callback**. Your program finishes its current work first, so you see `now` before `reminder`. What if you print one more line immediately after `now`? It belongs to the same work, so it too appears before the reminder. The Quiz checks this distinction.

**For a senior developer investigating a late reminder.** Use the same source with `mode: "run-only"` and omit `prediction`. The two labels show order. Can they tell you whether the timer was late? Node uses a one-millisecond delay for the requested zero. The callback still waits for the current work to release the event loop. Compare timestamps for scheduling, the end of synchronous work and the callback. If that work lasts twenty milliseconds, the late log alone cannot establish a timer fault. Use this diagnosis in place of a Quiz on basic order.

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
      "explanation": "The timer cannot interrupt the current code."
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
      "explanation": "Scheduling the reminder and running it are separate steps."
    }
  ]
}
```

## Optional Track Exercise

Pass this `body` to `create_track_exercise` with the saved Lesson id in `unlockedBy`. For learners who can edit a function, change the reminder from printing a label to saving a count. The visible test checks the value before and after the timer fires.

```json
{
  "type": "exercise",
  "title": "Save the reminder count",
  "introduction": "A timer increments the reminder count, but the saved value is stale.",
  "statement": {
    "goal": "Save the updated count when the timer fires.",
    "requirements": ["Call save once with the new count."],
    "examples": [
      {
        "input": "",
        "output": "1\n"
      }
    ],
    "constraints": ["Keep the update inside the timer."],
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
      "content": "function saveLater(save) {\n  let count = 0;\n  setTimeout(() => { count += 1; }, 0);\n  save(count);\n}\nmodule.exports = saveLater;\nif (require.main === module) saveLater(console.log);"
    },
    {
      "path": "save.test.mjs",
      "role": "test",
      "content": "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport saveLater from './main.cjs';\ntest('updated', t => {\n  t.mock.timers.enable({ apis: ['setTimeout'] });\n  const saved = [];\n  saveLater(n => saved.push(n));\n  assert.deepEqual(saved, []);\n  t.mock.timers.runAll();\n  assert.deepEqual(saved, [1]);\n});"
    },
    {
      "path": "answer.cjs",
      "role": "solution",
      "content": "function saveLater(save) {\n  let count = 0;\n  setTimeout(() => {\n    count += 1;\n    save(count);\n  }, 0);\n}\nmodule.exports = saveLater;\nif (require.main === module) saveLater(console.log);"
    }
  ],
  "checks": [
    {
      "id": "updated",
      "title": "Save the updated value",
      "visibility": "visible",
      "onFail": "Check when the timer callback gets a turn."
    }
  ],
  "hints": [
    {
      "tier": "nudge",
      "text": "What value does save receive now?"
    },
    {
      "tier": "concept",
      "text": "The current task finishes before the timer callback runs."
    },
    {
      "tier": "near-solution",
      "text": "Move save(count) just below the increment inside the callback."
    }
  ],
  "explanation": "The timer callback is the first place the new value is available. Saving immediately after the increment records 1."
}
```
