# Browser tasks and timers

This worked Lesson uses seven Block types for a learner who already writes JavaScript. The snippet runs in a browser console. In Track Sources, cite the WHATWG HTML Living Standard’s event loop processing model (accessed 27 November 2026).

```json
[
  {
    "type": "theory",
    "id": "tasks",
    "title": "Two messages from one click",
    "markdown": "You’re debugging a button that logs two messages on each click. One comes from a timer set for zero milliseconds. The other comes from the last line of the click handler. You can isolate the timing without wiring up a button. The snippet below contains just the body of the handler. Each message has a different label so you can trace it back to the line that printed it."
  },
  {
    "type": "theory",
    "id": "one-task",
    "title": "Finish one job at a time",
    "markdown": "A task is one piece of work the browser runs to completion. Think of a cashier serving one customer at a time. Even if the next customer is ready, the cashier finishes the current sale first. A timer works the same way: its delay says when it can join the line. It cannot interrupt the JavaScript already running."
  },
  {
    "type": "code",
    "id": "order",
    "title": "timers.js",
    "language": "js",
    "code": "function report() {\n  console.log('timer');\n}\nsetTimeout(report, 0);\nconsole.log('sync');"
  },
  {
    "type": "theory",
    "id": "order-trace",
    "title": "Trace the two log calls",
    "markdown": "The console shows `sync` first. The first three lines define `report`: when called, it prints `timer`. Defining it prints nothing. The fourth line, `setTimeout(report, 0)`, asks the browser to call it later. The browser finishes its current piece of work, called a *task*. That includes the last line, which prints `sync`. Even if the delay has already passed, the timer waits for this task to finish. The browser can then call `report`, which prints `timer`."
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
        "prompt": "When does the body of a JavaScript function declaration run?",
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
    "title": "Move the save",
    "prompt": "A counter starts at 0. A timer adds 1 to it. The line just after `setTimeout` saves the counter. Where would you move the save so it always records 1? Trace both versions.",
    "solution": "At first the save runs in the current task, while the counter is still 0. Move the save inside the timer function, just after it adds 1. Whenever the timer runs, the counter now changes before the save reads it.",
    "hints": ["Which line first has the value you want to save?"]
  },
  {
    "type": "theory",
    "id": "recap",
    "title": "What to remember",
    "markdown": "- Your current task runs to the end.\n- A timer delay sets the earliest time its work can run.\n- Code that needs the timer’s result belongs after that result is available.\n\nIn the next Lesson you will trace what happens when two timers are waiting."
  }
]
```
