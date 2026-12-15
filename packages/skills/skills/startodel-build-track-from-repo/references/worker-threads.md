# Trace a worker message

**Before.** In the Node.js `worker_threads` Lesson, B02 asks learners to write down the output order and compare it later. B03 and B05 tell the learner to save and run separate files. B06 retells each line and leaves the risk of a double callback for self-study.

**After.** Group both files in one runnable Code Block with a tab for each file. **Run** shows the actual output beside the learner’s Prediction and reveals the lead and Code Notes.

<!-- prettier-ignore -->
```json
{
  "type": "code", "language": "js", "runnable": true, "runtime": "node-26",
  "mode": "predict-output",
  "prediction": "What prints first, ready or sum?", "expectedOutput": "ready\nsum 8\n",
  "explanation": "The main thread prints ready before handling the worker’s message.",
  "entry": "worker-main.mjs",
  "files": [
    { "path": "calc-worker.mjs", "code": "import { parentPort } from 'node:worker_threads';\nparentPort.postMessage(3 + 5);",
      "notes": [{ "line": 2, "text": "The worker sends the sum to the main thread." }] },
    { "path": "worker-main.mjs", "code": "import { Worker } from 'node:worker_threads';\nconst job = new Worker('./calc-worker.mjs');\njob.once('message', sum => console.log('sum', sum));\nconsole.log('ready');",
      "notes": [{ "from": 2, "to": 3, "text": "Start the worker and listen for its first message." },
                { "line": 4, "text": "This synchronous call prints `ready` before the message handler can run." }] }
  ]
}
```

**Theory** names the idea. Message delivery is asynchronous. A message can arrive while the main thread is busy, but its handler waits for the current work to finish.

Offer an optional **Exercise v2** card with `difficulty: "medium"` and `statement.estimatedMinutes` set to 7. Use “Invoke the callback exactly once even if the worker emits both error and exit” as `statement.goal`. Give the `fix` task a visible test that emits both events and counts calls. The learner can choose **Solve** or **Later**.
