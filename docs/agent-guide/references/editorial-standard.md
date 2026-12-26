# Editorial standard for Track text

Use this standard when planning, writing or proofreading a Track. The examples cover reading historical evidence and exporting orders as CSV with Node.js. Adapt the problem and vocabulary to your readers.

## Check a claim against a source

For readers studying Ancient Greece, ask “Did the Assembly approve the repair?” Give the reader an imaginary agenda listing the proposal. Edit “The Assembly approved the repair” to “The agenda lists the repair.” Ask what evidence would justify the stronger verb. Keep the question, source and claim together. Identify the translation and distinguish a practice case from a historical record.

For optional written practice, ask readers to edit a new label. Use an `explain` rubric: does the revision state only what the record shows, explain the gap and identify evidence that would close it? Accept different wordings that meet the criteria. Call `read_guide` with `name: "reference-topic"` for the worked Lesson and rubric.

## Voice and terminology

Write like a colleague helping one person reason through a real task. Keep the tone calm, direct and precise. Address the learner as “you” and use concrete verbs for actions. “Compare the queue length with the ten-byte threshold.” When explaining behavior, name the component doing the work.

- Use natural phrasing in the language of the Track or Translation. Keep one form of address throughout, including hints and feedback. In a Russian Track, use informal singular address by default. Preserve an author’s established choice when editing.
- Start with a concrete situation. Cut welcomes, sales claims, praise, scolding and remarks about difficulty such as “obviously” or “just”. Give the missing step instead. Keep drafting notes, audit results and instructions to the agent out of learner text.
- Write connected explanatory paragraphs with natural sentence rhythm. State the condition, what happens and why it matters. Show how one fact follows from another rather than placing fact after fact. Replace ambiguous “this” or “it” with the actor when two operations are in play. Use a list for steps or independent checks. Keep a causal explanation together in prose.
- Pick one name per concept. Define it where the reader first needs it, then use it in the diagram, practice and ending. Add useful spellings and inflections as Term aliases. A chunk can contain half a row or several rows. Substituting “row” for “chunk” to vary the wording would change the meaning.
- Use the full official name of each product or technology in titles, prose, Diagrams, Exercises and Quizzes. If you need an abbreviation, introduce it alongside the full name unless your readers already know it. Write “Node.js” throughout. Keep the command `node`, the module name `node:fs` and the runtime ID `node-26` intact.
- Prefer familiar words in the learner’s language to borrowed jargon and literal translations. For code, preserve exact API names, capitalization, filenames, units and literal output. Use inline code for identifiers and values where the field supports Markdown.

### From a list of facts to an explanation

A reader who knows JavaScript functions but not Node.js internals wants to understand why an order-status request can be served before a report is ready. Both passages below use the same hypothetical timing and mechanism.

**Fact-list draft**

> The handler calls `readFile`. The handler returns at 1 ms. The report is ready at 40 ms. A status request becomes ready at 8 ms. Its status is in memory. Node.js can run its handler before 40 ms. A synchronous calculation occupies the main JavaScript thread until 30 ms, in which case the status handler cannot start before 30 ms. Readiness is not a guarantee of immediate execution.

**Connected explanation**

> Imagine that a report handler starts reading a file with `readFile` and returns at 1 ms. The report will not be ready until 40 ms. In the meantime, at 8 ms, a customer asks whether their order has shipped. We already have that status in memory, so the status handler does not need the file. And since the report handler has returned, Node.js can run the status handler before the file is ready. It need not run at exactly 8 ms.
>
> Now change one detail. After starting the read, the report handler spends until 30 ms doing a synchronous calculation instead of returning. The customer's request still becomes ready at 8 ms, but its handler cannot interrupt the running JavaScript. It cannot start before 30 ms, even though its answer is already available in memory. The file is not what makes the status request wait. The occupied main thread is. This is what we mean by blocking the main JavaScript thread.

The second passage keeps the condition, timestamps and limits of the inference intact. It gives the reader a reason to compare the two cases before naming blocking. Neither version proves an exact response time. Keep incidental API details out of the way until they help solve this question. Do not achieve conversational tone by omitting a condition, softening an API guarantee or substituting a catchy metaphor for the mechanism.

## Write the outline: a Node.js example

| Field                    | Editorial decision                                                                           | Example                                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Track title and opening  | Name the subject and the result the learner can demonstrate.                                 | **Streaming CSV with Node.js**. Build an HTTP export and check that a slow client receives every row exactly once. |
| Track Audience           | State what readers already know and what you will introduce.                                 | For developers familiar with JavaScript functions and promises who are new to streams.                             |
| Topic Summary            | State the problem or mental model in one plain-text sentence.                                | A fast producer can queue data faster than a slow client can receive it.                                           |
| Topic Objectives         | Give each action a checkable result. This is one item in the list.                           | Measure how many bytes are queued after each write.                                                                |
| Lesson title and summary | Pose one question or name a task. Use the summary to say how to answer it.                   | **When should the writer pause?** Compare the return value of each write with the number of queued bytes.          |
| Block title              | Help a reader find the exact step again. Keep the answer to a prediction out of the heading. | Measure the queue after two writes                                                                                 |

Read the titles in order. Then read each closing paragraph beside the next opening. Carry over a result, a file or a remaining question. For example, “The export now sends every row. What happens if the client disconnects halfway through?” Close the final Lesson with a way to verify the result promised at the start of the Track.

## Edit for technical meaning in code

| Draft                                                       | Revision                                                                                                                                                        | Why                                                             |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Obviously, the callback fires as soon as the file is ready. | The file can finish loading while your function is still running. Node.js waits for the JavaScript call stack to clear before it calls the `readFile` callback. | Separate completion of the read from execution of the callback. |
| A timer runs after exactly 10 ms.                           | The timer becomes eligible to run after 10 ms. A busy JavaScript thread can delay its callback.                                                                 | Distinguish a timing threshold from a guarantee.                |
| Handle backpressure correctly.                              | The second call to `write()` returned `false`. If the stream stays open and healthy, which event lets you send the next chunk?                                  | Give the reader an observation and a decision.                  |

Read learner-facing code at a narrow width. Use one statement per line; break nested callbacks and chains across lines. Aim for 72 characters, at most 80, in Lesson Code files, Quiz snippets and variants, Exercise Markdown fences and starter or readonly files.

Name the version and files when they matter. For a fragment, say where it belongs and which variables already exist. When the Runner supports the example, use a runnable Code Block. Include any other modules and inputs as files in the same group. Omit local setup and run commands for runnable examples. If the comparison needs a startup setting the Runner cannot supply, explain why and show the local command in the Callout immediately after the read-only group. See `lessons-and-blocks` in `read_guide`.

For readers who already know how a queue works, use this Node.js 26 program as a fixed `run-only` demonstration. Use the lead `explanation` to direct attention to the result. “Watch the queue grow while the first write is still pending.”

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

Set `expectedOutput` to `"true 6\nfalse 12\n"`. Use `notes` for line-level help. In the Lesson feed, tell the reader why the second result matters even if they never open the dialog.

| Anchor           | Code Note                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| `from: 1, to: 3` | The writable stream has a ten-byte threshold.                                                                       |
| `from: 4, to: 7` | Deferring the completion callback keeps the first chunk in the queue during both writes.                            |
| `line: 8`        | Six bytes fit below the threshold, so `write()` returns `true`.                                                     |
| `line: 9`        | The stream accepts six more bytes. Twelve exceeds ten, so `write()` returns `false`. Retrying would duplicate data. |
| `line: 10`       | Calling `end()` signals that the producer has finished sending data.                                                |

A visible explanation might read as follows.

> Suppose a writer asks you to pause when its queue reaches ten bytes. You send six bytes, then six more while the first six are still waiting. The writer accepts both pieces, so the queue now holds twelve bytes. The second call to `write()` returns `false` to ask you to pause. Sending the second piece again would duplicate it. This signal is called **backpressure**. If you have more data, wait for `drain` before writing again. Stop waiting if the stream fails or closes early.

Choose extra support only when it helps this audience.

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

Keep an optional Track Exercise independent. Give it its own context and one observable goal. For a programming task, “Handle backpressure” leaves the stopping point unclear. “Pause the export after a write returns false until the stream drains” gives the learner a result to test. Show an input and expected output. Let the learner inspect a visible test, including what happens if the stream closes early. First remind the learner what backpressure means without applying it. Then point to the return value of `write()` in the example. For a starting edit, suggest branching on that value. Save the complete implementation and reasoning for the solution.

## Proofread in context

1. Read the Lesson aloud in order, first skipping optional examples and then including them. Check what the Track has already taught and keep names consistent. Try removing a passage that repeats a point. Can the reader still explain why the next step follows on both passes? Keep a restatement that bridges a gap, a contrasting example that exposes a mistake or a question that asks the reader to recall and apply the idea. Merge or cut passages that do the same work. Preserve the natural rhythm of the explanation.
2. Read the prompt, example, trace, answers and ending side by side. Does the conclusion follow from the evidence? For code, do conditions, outputs and failure cases agree? Check the sources before changing a claim. A prose edit should preserve code, answer keys, test expectations and practice requirements. Report technical corrections separately.
3. Reread the saved passage with its neighbors. For a Content Audit, identify the exact phrase, the likely misunderstanding and a concrete correction. Use `clarity` for ambiguous wording, `fluff` for empty prose, `gaps` for a missing essential step and `facts` or `code` for errors. Judge each explanation by what the learner can now explain. For example, if a trace skips the meaning of a `false` return from `write()`, ask the author to show which chunk entered the queue. Avoid requests to add words. Report which examples you ran and which you traced. A clean `check_track` result alone cannot establish clarity. Read without the options. “The total printed 8” reports the run. “Add the next price to the total so far” tells the reader how to total another receipt.

**A worked edit**

**Before.** “The shuttle seats eight, so a group of eight fits.” After the Code Block, “As you saw in the output, the shuttle can take eight people.”

**After.** Give each part a different job.

- **Theory.** “An empty shuttle has eight seats. Eight people fit exactly, so the booking test `group <= 8` includes equality.”
- **Optional experiment.** Use `experiment.instructions` for the test. “Run the example with `group` set to `8`. Change `<=` to `<`, run it again and compare the two booking decisions.” In `experiment.interpretation`, explain the difference. “The stricter test turns away a group that fits exactly. A group of seven would pass both tests and hide the mistake.”
- **Next paragraph.** “Suppose two seats are already booked. Now we need to count the seats left. Can a group of seven still travel together?”

Ask a reader who has not seen your plan to skip the example and explain how the next decision follows. If they had to scroll back, find the missing connection. Then include the example and ask which passages, if any, did the same work. Compare the exact lines before revising.
