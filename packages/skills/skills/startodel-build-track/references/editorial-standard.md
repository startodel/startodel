# Editorial standard for Track text

Use this standard when planning, writing or proofreading a Track. The examples assume a Track Audience of JavaScript developers learning to export orders as CSV with Node.js. Adapt the problem and vocabulary to your readers.

## Voice and terminology

Write like a colleague helping one person reason through a real task. Keep the tone calm, direct and precise. Address the learner as “you” and use concrete verbs for actions. “Run the file twice. Which message appears first?” When explaining behavior, name the component doing the work.

- Use natural phrasing in the language of the Track or Translation. Keep one form of address throughout, including hints and feedback. In a Russian Track, use informal singular address by default. Preserve an author’s established choice when editing.
- Start with a concrete situation. Cut welcomes, sales claims, praise, scolding and remarks about difficulty such as “obviously” or “just”. Give the missing step instead. Keep drafting notes, audit results and instructions to the agent out of learner text.
- Use short, connected sentences. State the condition, what happens and why it matters. Replace ambiguous “this” or “it” with the actor when two operations are in play. Use a list for steps or independent checks. Keep a causal explanation together in prose.
- Pick one name per concept. Define it where the reader first needs it, then use it in the diagram, practice and recap. Add useful spellings and inflections as Term aliases. A chunk can contain half a row or several rows. Substituting “row” for “chunk” to vary the wording would change the meaning.
- Prefer familiar words in the learner’s language to borrowed jargon and literal translations. Preserve exact API names, capitalization, filenames, units and literal output. Use inline code for identifiers and values where the field supports Markdown.

## Write the outline

| Field                    | Editorial decision                                                                           | Example                                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Track title and opening  | Name the subject and the result the learner can demonstrate.                                 | **Streaming CSV with Node.js**. Build an HTTP export and check that a slow client receives every row exactly once. |
| Track Audience           | State what readers already know and what you will introduce.                                 | For developers familiar with JavaScript functions and promises who are new to streams.                             |
| Topic Summary            | State the problem or mental model in one plain-text sentence.                                | A fast producer can queue data faster than a slow client can receive it.                                           |
| Topic Objectives         | Give each action a checkable result. This is one item in the list.                           | Measure how many bytes are queued after each write.                                                                |
| Lesson title and summary | Pose one question or name a task. Use the summary to say how to answer it.                   | **When should the writer pause?** Compare the return value of each write with the number of queued bytes.          |
| Block title              | Help a reader find the exact step again. Keep the answer to a prediction out of the heading. | Measure the queue after two writes                                                                                 |

Read the titles in order. Then read each closing paragraph beside the next opening. Carry over a result, a file or a remaining question. For example, “The export now sends every row. What happens if the client disconnects halfway through?” Close the final Lesson with a way to verify the result promised at the start of the Track.

## Edit for technical meaning

| Draft                                                       | Revision                                                                                                                                                             | Why                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Obviously, the callback fires as soon as the file is ready. | The file can finish loading while your function is still running. Node waits for the current JavaScript call stack to clear before it calls the `readFile` callback. | Separate completion of the read from execution of the callback. |
| A timer runs after exactly 10 ms.                           | The timer becomes eligible to run after 10 ms. A busy JavaScript thread can delay its callback.                                                                      | Distinguish a timing threshold from a guarantee.                |
| Handle backpressure correctly.                              | The second call to `write()` returned `false`. If the stream stays open and healthy, which event lets you send the next chunk?                                       | Give the reader an observation and a decision.                  |

Name the version and files when they matter. For a fragment, say where it belongs and which variables already exist. Put one nontrivial output question in `prediction` on the runnable Code Block. Keep it out of Theory and separate Exercises. Include its inputs in a Code Block group and omit local setup and run commands. Give the example a one-sentence lead. Anchor the walkthrough to the source with Code Notes. Use Theory to explain the mental model.

For this Node.js 26 program use `"prediction": "Which return value and queue length will each write print?"`.

```js
import { Writable } from "node:stream";
const output = new Writable({
  highWaterMark: 10,
  write(chunk, encoding, done) {
    setImmediate(done);
  },
});
console.log(output.write(Buffer.alloc(6)), output.writableLength);
console.log(output.write(Buffer.alloc(6)), output.writableLength);
output.end();
```

With `runnable: true` and `runtime: "node-26"`, **Run** shows these two lines.

```text
true 6
false 12
```

Lines 1 to 3 create a writable stream with a ten-byte threshold. Lines 4 to 7 defer each completion callback, so both writes happen before the first chunk finishes. Line 8 queues six bytes, still below the threshold, so `write()` returns `true`. Line 9 adds six more. The queue now holds twelve bytes, so `write()` returns `false`. The stream accepted both chunks. Retrying the second would duplicate data. Line 10 signals that the producer has finished sending data.

This trace shows why the queue can exceed the threshold. If you have more data, pause after `false` and resume on `drain`. Stop waiting if the stream fails or closes prematurely.

- Use the Diagram caption to explain a relationship, such as how a slow client can make the queue grow.
- Give a Link a reading task. “Find the condition under which [Node.js 26 writable.write](https://nodejs.org/docs/latest-v26.x/api/stream.html#writablewritechunk-encoding-callback) returns `false`.”
- Make a tip an action the learner can try. “Log `writableLength` immediately after each write so you can see the queue before the callbacks run.”

## Write practice that stands on its own

Read each Quiz question without the surrounding Lesson and with its options shuffled. Include any code the answer depends on. Use plausible alternatives of similar length. Explain the specific misconception in each wrong option’s feedback and the deciding fact in the question’s explanation. Check every Question Variant against the same answers.

```json
{
  "type": "quiz",
  "questions": [
    {
      "prompt": "A call to `write()` on a healthy Node.js stream returns `false` during a CSV export. What should the producer do?",
      "options": [
        {
          "text": "Resend the last row when the queue drains.",
          "feedback": "Sending the same row again would duplicate it in the export."
        },
        {
          "text": "Wait for `drain` before sending the next row.",
          "feedback": "The writer signals when it can take more data."
        },
        {
          "text": "Send the next row immediately.",
          "feedback": "Continuing while the writer is busy can grow the queue."
        }
      ],
      "correctIndex": 1,
      "explanation": "A return value of `false` asks the producer to pause further writes."
    },
    {
      "prompt": "A CSV export stream closes prematurely while the producer waits for `drain`. How should the producer respond?",
      "options": [
        {
          "text": "Stop writing and report the incomplete export.",
          "feedback": "The remaining rows cannot reach the client through this stream."
        },
        {
          "text": "Keep waiting until the queue drains.",
          "feedback": "The closed stream may never emit `drain`."
        }
      ],
      "correctIndex": 0,
      "explanation": "Premature closure ends the transfer before all the rows have been sent."
    }
  ]
}
```

For an Exercise, state what to produce, what inputs and constraints apply and how to verify success. Include relevant failure cases. Give a hint that points to the next observation. Keep the worked answer and its reasoning in the solution. If the objective is implementation, ask the learner to write and test code. A prediction alone cannot demonstrate that skill.

## Proofread in context

1. Read the Track in teaching order. Can this audience follow each step using what has already been taught? Look for missing transitions, repeated introductions and a change of name for the same object.
2. Read the prompt, example, trace, answers and recap side by side. Do their conditions, outputs and failure cases agree? Check the code and sources before changing a claim. A prose edit should preserve code, answer keys, test expectations and practice requirements. Report technical corrections separately.
3. Reread the saved passage with its neighbors. For a Content Audit, identify the exact phrase, the likely misunderstanding and a concrete correction. Use `clarity` for ambiguous wording, `fluff` for empty prose, `gaps` for a missing essential step and `facts` or `code` for errors. Judge each explanation by what the learner can now explain. For example, if a trace skips the meaning of a `false` return from `write()`, ask the author to show which chunk entered the queue. Avoid requests to add words. Report which examples you ran and which you traced. A clean `check_track` result alone cannot establish clarity.
