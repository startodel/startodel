# One timer, two audiences

Both columns are the Lesson **When does the reminder print?** Read one column top to bottom, inserting the shared Code and Quiz Blocks at their indicated beats. Use the `prediction` prompt for the chosen audience on the shared Code Block. Track Source: [Node.js 26, scheduling a timer](https://nodejs.org/docs/latest-v26.x/api/timers.html#settimeoutcallback-delay-args).

| Beat and Block                     | Beginner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Senior                                                                                                                                                                                                                                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Track `audience`                   | For developers who can read a JavaScript function and have never scheduled a timer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | For senior Node.js developers who use timers and need to diagnose a late reminder.                                                                                                                                                                                                                                   |
| Problem · theory                   | You just printed a reminder directly. Now you want to show two messages, one as soon as the program starts and one when the timer runs. You ask the timer for a wait of zero. You want to know whether the timer can interrupt the current work.                                                                                                                                                                                                                                                                                                                | Your last trace logged a reminder inline. A change moves that log into a timer with a zero delay and leaves the other log in place. A teammate expects the logs to appear in the same order as before. Check that assumption with a two-line trace.                                                                  |
| Predict · code                     | Which message prints first, reminder or now?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | In what order will the two labels print with a zero-delay timer?                                                                                                                                                                                                                                                     |
| Smallest example · code            | Check the prediction with the shared two-line program.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Trace both labels in the same program.                                                                                                                                                                                                                                                                               |
| Trace · Code Notes                 | Line 1 gives the timer a function that can print `reminder`. Look at the parentheses: the timer receives the function itself. It has a job to do when that function gets a turn. Asking for a delay of zero still leaves the rest of your current work to finish. Line 2 is part of that work, so it prints `now`. At this point only one label is on the screen. Once the current code has finished, the function you gave the timer can run. It prints `reminder` on a second line. Try reading your prediction from top to bottom alongside those two lines. | Line 1 registers the callback. Node sets a delay below one millisecond to one millisecond. Line 2 logs `now` while the current code still has control. The timer can run afterward and logs `reminder`. Order alone tells you nothing about elapsed time.                                                            |
| Name the idea · theory and `terms` | A **callback** is a function you give another operation to call. The timer can call yours only after the current work finishes.                                                                                                                                                                                                                                                                                                                                                                                                                                 | The **timer delay** sets the earliest point at which the callback can become eligible. Node uses one millisecond for the requested zero in this example. If synchronous work occupies the event loop past that point, the callback still waits for a turn. A timestamp taken inside the callback includes that wait. |
| Additional Callout                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **Gotcha.** A timestamp more than a millisecond late does not by itself identify a timer fault. Measure how long the synchronous work occupied the event loop.                                                                                                                                                       |
| Practice · quiz                    | Use the shared Quiz below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Use the shared Quiz below.                                                                                                                                                                                                                                                                                           |
| Practical tip · callout (`tip`)    | Give the immediate message and the timer message different labels so you can tell who printed each.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Log the scheduled time and the callback time separately when investigating a late reminder.                                                                                                                                                                                                                          |
| Recap · theory                     | (1) A timer takes a callback. (2) Scheduling leaves the current work in control. (3) A zero delay still lets that work finish. In the next Lesson you will cancel a reminder you have scheduled.                                                                                                                                                                                                                                                                                                                                                                | (1) The requested zero becomes a one-millisecond delay. (2) The synchronous log precedes the callback. (3) Neither log records a timestamp. In the next Lesson you will trace cancellation before a callback runs.                                                                                                   |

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

## Shared Quiz Block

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
