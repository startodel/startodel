# Trace a worker message

A learner expects the sum to print as soon as the worker computes it. Give both files to one runnable Code Block. Ask about message order once for the group. The Code Notes follow the work in each tab.

```json
{
  "type": "code",
  "title": "Worker threads",
  "language": "js",
  "runnable": true,
  "runtime": "node-26",
  "prediction": "Which prints first, ready or sum?",
  "explanation": "The main thread prints ready before handling the worker’s message.",
  "entry": "worker-main.mjs",
  "files": [
    {
      "path": "calc-worker.mjs",
      "code": "import { parentPort } from 'node:worker_threads';\nconst sum = 3 + 5;\nparentPort.postMessage(sum);",
      "notes": [
        { "from": 2, "to": 3, "text": "The worker sends the **sum** back to the main thread." }
      ]
    },
    {
      "path": "worker-main.mjs",
      "code": "import { Worker } from 'node:worker_threads';\nconst job = new Worker('./calc-worker.mjs');\njob.once('message', sum => {\n  console.log('sum', sum);\n});\nconsole.log('ready');",
      "notes": [
        { "line": 2, "text": "The new worker loads `calc-worker.mjs` on a separate thread." },
        { "from": 3, "to": 5, "text": "The handler prints the first message from the worker." },
        { "line": 6, "text": "The main thread prints `ready` before it can handle the message." }
      ]
    }
  ]
}
```

**Theory**. Each thread runs its own JavaScript. A message can arrive while the main thread is busy. Its handler waits until the main thread finishes the current work. That explains why even a fast calculation leaves `ready` ahead of `sum 8`.
