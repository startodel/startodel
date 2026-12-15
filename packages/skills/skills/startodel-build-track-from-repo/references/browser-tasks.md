# Browser tasks and timers

This is the confident-learner example for intermediate JavaScript developers. For beginner pacing, read [stream roles](stream-roles-beginner.md) or [a running total](array-reduce-beginner.md). Glossary entry for `terms`: **task**, one piece of work the browser runs to completion. The snippet runs in a browser console. In Track Sources, cite the WHATWG HTML Living Standard’s event loop processing model (accessed 27 November 2026).

```json
[
  {
    "type": "theory",
    "id": "tasks",
    "title": "Two messages from one click",
    "markdown": "You’re debugging a button that logs two messages on each click. One comes from a timer set for zero milliseconds. The other comes from the last line of the click handler. You can isolate the timing without wiring up a button. Each message has a different label so you can trace it back to the line that printed it."
  },
  {
    "type": "exercise",
    "kind": "predict",
    "id": "one-task",
    "title": "Predict the order",
    "prompt": "Put the two messages in the order you expect. Can a zero-delay timer interrupt the handler?",
    "language": "js",
    "starterCode": "function report() {\n  console.log('timer');\n}\nsetTimeout(report, 0);\nconsole.log('sync');",
    "solution": "The handler prints `sync` before the timer can call `report` and print `timer`."
  },
  {
    "type": "code",
    "runnable": true,
    "runtime": "node-26",
    "id": "order",
    "title": "timers.js",
    "language": "js",
    "code": "function report() {\n  console.log('timer');\n}\nsetTimeout(report, 0);\nconsole.log('sync');",
    "explanation": "Node.js and the browser give the same order for these two messages.",
    "notes": [
      {
        "from": 1,
        "to": 3,
        "text": "Defining `report` prints nothing. Calling it prints `timer`."
      },
      {
        "line": 4,
        "text": "The timer receives the function to call later. Even when the delay has passed, the timer waits for the current work to finish."
      },
      {
        "line": 5,
        "text": "The console shows `sync` first. Only after this task ends can the browser call `report` and print `timer`."
      }
    ]
  },
  {
    "type": "theory",
    "id": "order-trace",
    "title": "One task at a time",
    "markdown": "A **task** is one piece of work the browser runs to completion. The click handler and the timer callback belong to separate tasks. A shorter timer delay cannot interrupt the handler."
  },
  {
    "type": "callout",
    "id": "latency",
    "title": "When the timer is late",
    "variant": "production",
    "markdown": "A progress indicator stops moving while the page parses a large file in one task. Its timer has to wait. Record the import in the browser’s Performance panel and look for a task that lasts as long as the pause. Try parsing a smaller chunk per task, then record the same import again."
  },
  {
    "type": "link",
    "id": "docs",
    "title": "WHATWG HTML Living Standard: Event loop processing model",
    "url": "https://html.spec.whatwg.org/multipage/webappapis.html#event-loop-processing-model",
    "note": "In the processing steps, find where the browser runs the task it just selected. Follow the loop back to where it chooses the next one."
  },
  {
    "type": "video",
    "id": "talk",
    "title": "What the heck is the event loop anyway?",
    "url": "https://www.youtube.com/watch?v=8aGhZQkoFbQ",
    "note": "Watch how Philip Roberts draws a timer waiting while other code runs. Identify the task that must finish before the timer callback can run."
  },
  {
    "type": "quiz",
    "id": "prediction",
    "questions": [
      {
        "prompt": "Which message does this code print first?",
        "code": {
          "language": "js",
          "source": "function report() {\n  console.log('timer');\n}\nsetTimeout(report, 0);\nconsole.log('sync');"
        },
        "options": [
          {
            "text": "The message from the timer",
            "feedback": "A zero delay schedules a later task. It cannot interrupt synchronous code."
          },
          { "text": "The message from the last line" }
        ],
        "correctIndex": 1,
        "explanation": "The last line prints first because it belongs to the current task. A zero delay makes the timer eligible to run later. It cannot move the timer ahead of the current task."
      },
      {
        "prompt": "When does the body of a function declaration run?",
        "options": [
          { "text": "When the function is called" },
          {
            "text": "When the function is declared",
            "feedback": "Declaring the function creates it. A call runs its body."
          }
        ],
        "correctIndex": 0,
        "explanation": "A declaration defines what the function will do. Calling the function runs its body."
      }
    ]
  },
  {
    "type": "quiz",
    "id": "timers",
    "questions": [
      {
        "prompt": "What will this print?",
        "code": {
          "language": "js",
          "source": "let phase = \"sync\";\nsetTimeout(() => { phase = \"timer\"; }, 10);\nconst start = performance.now();\nwhile (performance.now() - start < 80) {\n  // Simulate synchronous parsing.\n}\nconsole.log(phase);"
        },
        "options": [
          { "text": "timer", "feedback": "An expired timer waits for the current task to finish." },
          { "text": "sync" }
        ],
        "correctIndex": 1,
        "explanation": "The 10 milliseconds pass during the loop. The current task prints `sync` before the timer callback gets a turn to change the value."
      },
      {
        "prompt": "A browser timer becomes eligible while a synchronous loop is running. When can its callback run?",
        "options": [
          { "text": "After the current task ends" },
          {
            "text": "Inside the running loop",
            "feedback": "The delay controls eligibility. The running task keeps control."
          }
        ],
        "correctIndex": 0,
        "explanation": "The timer can run after the task finishes. Reaching the delay during the loop does not interrupt that task."
      }
    ]
  },
  {
    "type": "exercise",
    "id": "trace",
    "kind": "explain",
    "title": "Move the save",
    "prompt": "Where would you move the save so it always records 1? Trace both versions.",
    "language": "js",
    "starterCode": "const snapshots = [];\nlet count = 0;\nsetTimeout(() => { count += 1; }, 0);\nsnapshots.push(count);",
    "solution": "At first the save runs in the current task, while the counter is still 0. Move the save inside the timer function, just after it adds 1. Whenever the timer runs, the counter now changes before the save reads it.",
    "hints": ["Which line first has the value you want to save?"]
  },
  {
    "type": "callout",
    "id": "trace-tip",
    "title": "Label both messages",
    "variant": "tip",
    "markdown": "Give the handler and the timer distinct log labels before measuring a delay. Check which label appears during the handler."
  },
  {
    "type": "theory",
    "id": "recap",
    "title": "What to remember",
    "markdown": "- Your current task runs to the end.\n- A timer delay sets the earliest time its work can run.\n- Code that needs the timer’s result belongs after that result is available.\n\nIn the next Lesson you will trace what happens when two timers are waiting."
  }
]
```
