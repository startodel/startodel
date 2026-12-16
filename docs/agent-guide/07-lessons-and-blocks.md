---
id: lessons-and-blocks
title: Write a Lesson with Blocks
order: 7
---

# Write a Lesson with Blocks

Inspect `list_lessons` and `get_lesson` for the Topic, then use `create_lesson` or `update_lesson` once the content meets the criteria below. For a small fix, prefer `update_lesson_block`, `insert_lesson_block`, `delete_lesson_block` or `move_lesson_block` so the other Blocks stay as they are. For several Block changes in one Lesson, prefer `edit_lesson_blocks` so they apply together or not at all. When splitting a Lesson, pass `afterLessonId` to `create_lesson`, or call `move_lesson`, so each Lesson keeps its id and progress. When a Topic has too many Lessons, move some into another Topic with `move_lesson`, or remove one with `delete_lesson`.

For a new Track, start Lesson writing as soon as its full roadmap and Track Sources are saved. Write Lessons for every Topic in Track order until the scoped `get_guide` or `create_lesson` reports `authoring.emptyTopics` is 0. Finish the current Topic before moving to the next. If interrupted, report the count and slugs of Topics without Lessons and give a ready-to-paste prompt to continue. On create, `language` defaults to the Topic’s original language. In `create_lesson` and `list_lessons`, `id` identifies the parent Topic. In `get_lesson`, `update_lesson`, `delete_lesson`, `move_lesson`, the Block Tools, `mark_lesson_read`, `record_quiz_result`, `submit_exercise_attempt` and `assess_exercise_attempt`, either `id` or `lessonId` identifies the Lesson itself.

Use `create_track_exercise` for all new Exercise practice after saving the required Lessons. In-Lesson Exercise Blocks are deprecated and read-only for new content. You can still edit, translate, move or delete an existing Block. Keep its original id in the same Lesson, including when converting a Legacy Exercise to v2. Once removed, an Exercise Block cannot be reinserted.

## Lesson contract

Follow the [editorial standard](references/editorial-standard.md) when writing or revising learner text. Use a calm, direct voice. Name the actor, the condition and the observable result. Keep the same vocabulary in the explanation, practice and feedback.

Use one running scenario and address the learner as “you”. Introduce at most one new idea and one new term per Block. Avoid forward references in teaching text. Teach what the example needs now or leave it out.

1. **Problem.** Open with the learner’s problem in their own terms. Pick up where the previous Lesson ended, or start from the Track’s goal in its first Lesson.
2. **Predict.** When another result seems plausible, ask for an unscored Prediction with `mode: "predict-output"` and `prediction` on the runnable Code Block that shows the program. **Run** shows the output and reveals the explanation in the same Block.
3. **Smallest example.** Use a runnable Code Block whenever the Runner supports the example. Set `runnable: true` and use `runtime: "node-26"` for Node.js or `runtime: "python-3.15"` for Python. Omit local setup and run instructions. Each Code Block may use at most three things the learner has yet to learn. Trace each one.
4. **Trace.** Put the walkthrough inside the Code Block. Describe the example in a one-sentence lead (`explanation`). Anchor Code Notes (`notes`) to the relevant lines. Explain every unfamiliar operation and connect it to its effect. For example, attach “Calling `write` queues this chunk for the file” to the call.
5. **Name the idea.** Use Theory to name the idea and explain the mental model. Never retell the code line by line. Define the term in plain words and add it to `terms`.
6. **Practice.** Ask 2 to 4 Quiz questions about what this Lesson taught, using its scenario or a close one already shown. Follow the Quiz with one practical `tip` Callout with a command, debugging trick or habit to use today. Close in `theory` with three statements the learner can check and a sentence about the next Lesson.

## Lesson Terms

Define each term as you use it in the prose. When you first introduce a term of art, also add it to the Lesson’s `terms` with a plain definition of one or two sentences. Include the original spelling and the inflected forms you use in the Lesson. The reader matches the spellings you supply. In languages with grammatical case, check which forms appear after prepositions and as objects of verbs.

For example, in a Lesson on trees, define `child` as “A node directly below another node in a tree.” Use `aliases: ["children", "child’s", "children’s"]` for the irregular plural and the two possessive forms. If the first instruction is “Compare the children’s labels”, the learner can open the definition of `child` from `children’s`.

Pass up to 20 entries to `create_lesson` or `update_lesson`. Each name and alias fits in 80 characters, each definition in 400. Term names are case-insensitively unique. Each Term accepts up to eight aliases. A new Term may omit its id. The write assigns a stable id with the same format as a Block id. `get_lesson` returns the ordered glossary. Omit `terms` on update to keep it. Send the full list to replace it, retaining existing ids through reordering and renaming. An empty list clears it.

The first matching name or alias in teaching prose opens the definition. The Lesson also lists every Term for reference. `check_track` warns with `lesson_term_unused` if no spelling occurs in that prose. Inline code in teaching prose counts. For example, `queueMicrotask(fn)` can introduce the Term `queueMicrotask`. The scan skips headings, link labels, images, fenced and indented code, code samples in Code or Comparison Blocks, Diagram sources and all Quiz and Exercise fields.

## Match the learner’s level

Read the Track’s `audience`. For an older Track with this field empty, check the description for an Audience line. The Profile and `learnerContext.levelHint` describe the person talking to you. When writing for other learners, use their stated experience with the subject. Ask the author if the audience is unclear.

At every level, show observable behavior first, then the one mechanism that explains it. Even in a beginner Track on internals, trace what the learner can see. For beginners, show the starting state, what changes at each step and how to check the result. Stop when the learner can explain the observation. Reserve deeper internals and additional `production` or `gotcha` Callouts for a Track Audience naming intermediate or senior learners. Beginners get `tip` Callouts.

## Plan the Topic

Use the Topic summary to introduce its problem or mental model. Group the 3–6 verifiable outcomes from `objectives` into Lessons, one per cluster. Check the resulting count against the recommended 2–6 Lessons. For every objective, locate its explanation, example, practice and Quiz question. Offer a Track Exercise where practice helps. A Topic may have no Exercises. Choose a first example worth predicting when the subject allows it. Include a small, captioned Mermaid Diagram Block of the Topic’s mental model and at least one Link Block to a primary documentation section. Its note gives the learner a task.

## Draft and check the Lesson

1. **Choose a question.** Pick a question from the learner’s project or domain that they can test in the Track’s technology and their preferred language. Teach one concept per Lesson. Aim for 5–10 minutes. Keep a Lesson within 12 Blocks, 6000 characters of learner-facing text, 6000 characters of code and 3 Code Blocks. The schema still accepts up to 200 Blocks. Use a minimal runnable or traceable example. Before writing the Lesson, use your own web and repository tools to verify the behavior against a current primary source. Record its version or date and the passage, test or implementation that supports the answer.
2. **Check the trace.** Run the example or trace it against the primary source. Identify the line that explains a surprising result.
3. **Edit the prose.** Explain jargon in plain language on first use. Choose a familiar analogy when it clarifies the mechanism. With confident learners you can write like a colleague at a whiteboard. Use short, direct sentences. Cut one-line stubs, filler, stock introductions and strings of em dashes.
4. **Check the Callout.** For a production caveat, name the non-obvious condition and how to detect or address it. Never put prediction questions, Quiz prompts or Exercise prompts in a Callout.
5. **Keep sources accessible.** Keep all citations and background reading in Track Sources with the version or date used. A Video Block can add a demonstration to follow. Label an inline Markdown link for an activity with the publisher and page title. Remove unlinked parenthetical titles.
6. **Test understanding.** Write each option as `{ text, feedback? }`. Only Quizzes can raise Mastery to 2 automatically. A Topic with Lessons and no Quiz gets a `topic_without_quiz` warning in `check_track`. Reading all the Lessons completes the Topic regardless of Quiz or Exercise results. For an optional transfer Exercise, change one constraint from the worked example. Create a Track Exercise after saving the Lesson and check it with `validate_exercise`.
7. **Check the saved Lesson.** Omit read-only `summaryHash`, `summaryAudit`, `flowHash` and `flowAudit` from Lesson writes and `hash` and `audit` from Terms and Blocks. When replacing Blocks, retain the content and stable IDs the learner still needs. `create_lesson` returns a summary with the new `id`, `blockIds`, `url` and any warnings. `update_lesson` returns the Lesson and its `url`. Write responses omit private Exercise v2 fields. If `warnings` is present, inspect the named field for tags in prose, broken backticks, missing fences in Exercise solutions, or a Lesson over the recommended Block count, text length, code length or Code Block count. A size warning does not block the save. Pass `dryRun: true` on `edit_lesson_blocks` or a single-Block Tool to preview `charCount`, `textChars`, `codeChars`, `blockCount`, `codeBlockCount` and limit warnings without saving. `charCount` equals `textChars`. `textChars` counts learner-facing prose, including a Code Block title, Prediction prompt, lead and Code Notes, Quiz text, and legacy Exercise `prompt` and `hints`. `codeChars` counts Code Block `code` (including comments), Quiz question and variant snippets, visible Exercise v2 files, legacy Exercise `starterCode` and `solution`, and Comparison `before` and `after` for code languages. A Comparison with `language: "text"`, diagram source and Markdown fences in prose count toward `textChars`. Pass `failOnWarning: true` to reject a dry run or write that crosses a limit or increases a metric already above its limit. An existing excess that stays the same or shrinks still appears in the warnings. Markdown warnings are advisory. Put literal tags in code and use longer backtick delimiters around code containing backticks. Read the Lesson back with `get_lesson`. Check the saved order against the Lesson contract and the Track Audience. To correct one Block, call `update_lesson_block` with its `id` instead of sending the whole Lesson again. To change one field, such as a single Quiz option, call `edit_lesson_blocks` with a `patch` op. To change several Blocks, call `edit_lesson_blocks` once.

## Worked references

Read each reference with `resources/read` at `startodel://guide/references/<name>` or call `read_guide` with its bare name, for example `stream-roles-beginner`.

- [Stream roles for beginners](references/stream-roles-beginner.md) splits a crowded Lesson into two traces.
- [A running total for beginners](references/array-reduce-beginner.md) teaches one operation from a receipt.
- [One Lesson at two levels](references/level-pair.md) compares two traces of the same timer and includes a `fix` Track Exercise with a visible test and tiered hints.
- [Browser tasks for confident learners](references/browser-tasks.md) pairs a production observation with a documentation activity.
- [An annotated Topic](references/reference-topic.md) maps objectives to practice, a Diagram, a Link and a Capstone with Steps.
- [Roadmap skeleton](references/roadmap-skeleton.md) groups objectives into Lessons and identifies prerequisites.

## Editor support

Match file extensions to the language in Code Block groups and Exercise v2. For legacy Exercises set `language`. Learners can use the editor without an agent.

- **TypeScript and JavaScript, including Node.js 26.** In an Exercise editor or the editable copy of a Runnable Code Block, Language Intelligence loads when the learner first focuses, taps or hovers over the code. It shows types, signatures, documentation, completions and diagnostics. Hover or tap an identifier to inspect it. Use **Go to definition** or F12 to follow an import across a Code Block group. Include the extension in relative imports, for example `./math.ts`. Node built-ins such as `node:fs` and `fs` have bundled types. JavaScript infers types and checks syntax by default. Add `// @ts-check` for type diagnostics.
- **Other languages.** Expect syntax highlighting only where supported, including Python and SQL. Unsupported Exercise languages open as plain text.

Editor feedback stays in the browser. Use **Run** to observe the program’s behavior. `check_track` can flag a JavaScript, TypeScript or Python example left non-runnable, but it does not type-check the learner’s edits.

## Runnable Code Blocks

Every Code Block starts with a copyable preview of the authored code or the entry file of a group. The Prediction prompt introduces the preview in `predict-output` mode. Otherwise the Code Block lead appears there. Keep the introduction short. **Open** shows the highlighted code, file tabs and Code Notes in place. With a Prediction, **Run** reveals the lead and Code Notes inside the panel.

Select a runtime by ID only. The server chooses the version and image. The Runner has no project dependencies or external network access.

| Runtime ID    | Version         | Code Block `language`                                              | Entry                                                                                        |
| ------------- | --------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `node-26`     | Node.js 26.15.0 | `javascript`, `typescript`, `js`, `mjs`, `cjs`, `ts`, `mts`, `cts` | Use the matching file extension and only erasable TypeScript types.                          |
| `python-3.15` | CPython 3.15.3  | `python`, `py`                                                     | A single file runs as `main.py`. Choose a `.py` entry for a group. Use the standard library. |

Configuration, shell commands and fragments that need a browser or another runtime can stay plain. Only `runnable: true` accepts `runtime`, `mode`, `prediction` and `expectedOutput`.

Choose `mode` explicitly for each runnable Code Block or group. The reader never infers it from prose. For a Python example that doubles a number, choose the fields that fit the learner’s task.

| Mode             | When to use it                                                                                                     | Example fields                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `predict-output` | Ask the learner to anticipate stdout before revealing the trace. Keep the code read-only and allow optional stdin. | `{"mode":"predict-output","code":"print(21 * 2)","prediction":"What number prints?"}`                       |
| `run-only`       | Walk through a fixed example line by line. Use no stdin or Prediction.                                             | `{"mode":"run-only","code":"n = 21\nprint(n * 2)"}`                                                         |
| `edit-code`      | Invite the learner to change the multiplier in a copy or try another input. Omit the Prediction.                   | `{"mode":"edit-code","code":"print(int(input()) * 2)","explanation":"Enter 21, then try changing 2 to 3."}` |

For existing Blocks without `mode`, the reader uses `predict-output` with a `prediction` and `edit-code` otherwise. Leave the field absent to preserve the Block Hash. Translations inherit the original mode.

`check_track` warns with `predict_output_without_prediction` when the prompt is missing. Add the question at `prediction`. For `prediction_mode_conflict`, switch `mode` to `predict-output` or remove the prompt hidden by `run-only` or `edit-code`.

See [Python examples](references/python.md) for a runnable Code Block with a Prediction and a complete Track Exercise with a visible Check.

For one file, put the source in `code`. For workers, modules or input files, use one Code Block group. Supply 2 to 8 ordered `files`, each with `path` and `code`, and one `entry` matching exactly one path. Omit top-level `code` and `notes`. Include every input the program needs, as in the [file reader](references/stream-roles-beginner.md).

- Limit source to 12,000 characters per file and 50,000 across the group. Use unique relative paths with forward slashes. Omit drive prefixes, empty segments, `.` and `..`. A file cannot also be a directory. Allow up to 255 UTF-8 bytes per segment and 1,024 per path.
- One **Run** starts the entry file with all files in the working directory. Running requires a Session. In `edit-code` mode learners can edit a copy and reset the selected file or the whole group. If the program needs stdin, give a sample input in the Prediction prompt or, without a Prediction, in the lead. Closing the panel keeps the edits and output. Reloading restores the original.
- A group has one Block id and one Block Hash. All source counts toward `codeChars`. Count the title, Prediction prompt, lead and every Code Note once in `textChars` and `charCount`. The Block Hash covers the mode, prompt, notes, their anchors and file order. Patch a file at `files[0].code`, for example. Use a whole Block update to switch source forms.
- Put an ordered `notes` array beside `code`, inside each file for a group. Use `{ line, text }` for one line or `{ from, to, text }` for an inclusive range. Count from 1 in that file and ignore a final newline. Require `from <= to`. Give each Code Note 1 to 500 characters of nonblank Markdown. Use at most 20 notes across the Block. Notes stay with the original while the learner edits a copy.
- Translate only `title`, `prediction`, `explanation` and Code Note text. Only the original can add a Prediction. Repeat file paths and note anchors in their original order. Omit the source or repeat it exactly. Keep the entry, language and run settings. A changed Block Hash restores the original prompt, lead and notes until you refresh the Translation. Patch one note at `files[0].notes[1].text` or `notes[0].text`.
- `code_without_trace` points to missing notes on a runnable Block or file. `code_retold_in_following_theory` flags repeated line markers in the Theory immediately after code. Move those observations to their lines.
- Review `code_not_runnable_when_runtime_available` for plain JavaScript, TypeScript and Python examples. Check whether each can run independently. `run_instruction_in_prose` flags local directions in Theory and Code explanations, such as “Copy this into your Node.js REPL” or “Run worker-main.mjs from the folder”. Use a runnable Code Block or group and remove the directions.

### Predict the output

Use at most one `prediction` per runnable example, including a group. Write a short, nonblank plain-text question of up to 500 characters naming exactly what to predict. See the [worker threads example](references/worker-threads.md). Keep the answer out of the title. Explain the observed result in the lead and Code Notes. Never defer the reveal to later prose or ask the learner to run the example elsewhere.

Move an introductory output question out of Theory, a Callout or a separate `predict` Exercise and into the Code Block. Patch `mode` and `prediction` together. The advisory `prediction_in_prose` points to `markdown` immediately before or after a runnable Code Block missing this field. Beside plain JavaScript, TypeScript or Python, it also flags directions such as “Write down the expected order and compare it after running”. Make the example runnable and let **Run** show the output.

**Run** commits the learner’s free text and runs the authored program. **Skip and just run** runs it without an answer. Both reveal the lead and notes. The panel shows the Prediction beside the latest stdout so the learner can compare them. The text stays in the browser until reload and is never scored. There is no Quiz Attempt, Exercise Attempt, Mastery or Review effect. Reading can always continue. Guests and readers without a Runner see the explanation when they open the panel.

### Expected Output

Use fixed inputs and set `expectedOutput` on a runnable example or group when its output is deterministic. Supply the entire stdout string, including spaces and newlines, up to 65,536 UTF-8 bytes. For `console.log(42)`, use `"expectedOutput": "42\n"`. Use `""` for silence. The server runs the authored files with empty stdin. Keep timestamps, random values and timing-dependent ordering out of the example unless they are the point of the Lesson. When output can vary, omit the field to skip verification.

Only the Owner reads Expected Output in original Blocks. It affects the Block Hash and contributes to neither `textChars` nor `codeChars`. Patch `expectedOutput` on the original. Omit it from every Translation, which inherits the original program and Expected Output.

Pass `dryRun: true` to `edit_lesson_blocks`, `insert_lesson_block` or `update_lesson_block`. For each insert, update or patch with Expected Output, read `results[i].outputCheck` after the preview rolls back. A save never runs the program.

- `status: "match"` means stdout matches exactly.
- `status: "mismatch"` includes a short `diff` with the first differing line, expected then actual. Check the final newline before changing the example. Both completed statuses include `exitCode` for a nonzero exit.
- `status: "not_verified"` means the Runner was unavailable or the run did not complete within its limits. If `outputCheck.retryAfterSeconds` is present, wait that many seconds before retrying the preview.

`check_track` checks up to 10 original Blocks with Expected Output in Track order, one at a time within 10 seconds total. `expected_output_mismatch` is an advisory warning with `lessonId`, `blockId` and `diff`. Inspect the result before fixing the example or the expectation. `outputChecks.verified` counts matches and mismatches. `outputChecks.notVerified` counts incomplete, unavailable and skipped runs, including Blocks beyond the cap. These produce no warning. Preview individual edits to check the remaining Blocks. The summary is absent when no Block opts in. Publishing and learner progress are independent of these checks.

### Runner limits and retries

`validate_exercise`, `check_track` and Expected Output previews share the author budget. With the Runner configured, the first two Tools return `runnerBudget` after each call. `remaining` counts runs left in the app. For example, checking a starter, its solution and two stdin examples takes four runs. If the next check needs more runs than remain, wait `resetsInSeconds` for the budget to refill.

When `runner_rate_limited` or `runner_busy` stops verification, wait `retryAfterSeconds` before retrying. Read it at the top level of `validate_exercise` or inside `check_track.outputChecks`. For `runner_busy`, try again after two seconds. Treat skipped checks as unverified.

## Comparisons and diagrams

Use a Code Block for one example. Aim to keep each line within about 80 characters. Break long calls at argument boundaries so the indentation shows how the example fits together. Use a Comparison Block when the change between two versions teaches the point. Keep the surrounding lines that locate the change. Choose `before-after` for a refactor and `bad-good` for a mistake and its correction. Use `text` for prose. Each version can contain up to 200 lines and 12,000 characters. Use the optional explanation to say what the change accomplishes.

Use a Diagram Block when a learner needs to trace a lifecycle, follow a request or understand which parts communicate. Keep the Mermaid source small enough to follow in one reading. Use plain labels and omit configuration directives and frontmatter. Always supply a title and a caption that explains the relationships in words. For example, a diagram titled “Job delivery” might use `flowchart LR; Queue --> Worker` with the caption “The worker takes each job from the queue and runs it.”

## Block checklist

1. Give each Block a `type`. You may omit `id`; the write assigns one. Send an existing `id` back to keep it. An `id` is 1–64 letters, digits, underscores or hyphens and is unique in the Lesson. The schema accepts up to 200 ordered Blocks per Lesson. `get_lesson` returns every Block `id`.
2. Help learners scan the sticky Lesson contents sidebar. Set a short, descriptive `title` on major Theory and Callout Blocks. Use the filename for a Code Block when it fits, for example `timers.cjs`. These titles are optional and accept up to 120 characters. Without one, the sidebar falls back to a short phrase from the body. For code it uses the Prediction prompt, then the code explanation, then the entry path for a group or the first line of code for a single file.
3. Give each Link and Video a title naming the resource. A Quiz can take an optional `title` of up to 120 characters, but its sidebar entry always shows the question count and ignores that `title`.

| Type         | Required content                                                                                                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theory`     | `markdown`                                                                                                                                                                                                                                  |
| `code`       | `language` and either `code` or `files` with `entry`. Optional `explanation`, `notes` beside each `code`, `runnable`, `runtime`, `mode`, `prediction` and `expectedOutput`                                                                  |
| `comparison` | `before`, `after`, `language` and `labels`, optionally a short `explanation`                                                                                                                                                                |
| `diagram`    | `title` (120 characters), `caption` (1,000 characters) and Mermaid `source` (4,000 characters maximum)                                                                                                                                      |
| `callout`    | `markdown` and `variant` (`gotcha`, `production` or `tip`)                                                                                                                                                                                  |
| `link`       | `title` and HTTP(S) `url`, optionally `note`                                                                                                                                                                                                |
| `video`      | `title` and a YouTube video `url`, optionally `note`                                                                                                                                                                                        |
| `quiz`       | 1–10 `questions`, each with a `prompt`, 2–6 nonempty `options` and a zero-based `correctIndex` into those options. Optional fields are `explanation`, `code` with `language` and `source`, and up to three Question Variants in `variants`. |

Every distinctive term in a Quiz prompt, Question Variant or option must use wording taught in this Lesson, an earlier Lesson of the same Topic, or any Lesson of a direct or transitive prerequisite Topic in the Track. Glossary terms and aliases in those Lessons count. Question snippets supply wording only within their own Lesson. Teach a new term before asking about it. Reuse the Lesson’s own phrase and avoid near synonyms and more specific variants. If the Lesson says “network socket”, ask about a “network socket”. `check_track` flags unfamiliar spellings with `quiz_term_not_taught` and points to the wording to edit. The wording check skips route paths, standalone file names such as `main.mjs`, and inline code that does not parse as JavaScript, such as `node main.mjs`. In JavaScript examples, string literals and locally declared names need no glossary entry. Teach the APIs those examples use.

Put each wrong option’s misconception in that option’s `feedback`. Keep the question’s `explanation` as the short reason the correct answer is right. Lesson Quizzes keep authored order. Practice shuffles questions and options, and each Re-ask keeps its shuffled option order. Never refer to an option by letter, number or position anywhere in Quiz text.

Aim for one Question Variant per Quiz question. Give a genuinely different example or snippet of the same idea. Check that the shared options, their feedback, correct index and explanation still fit. In `variants`, supply up to three objects with a new `prompt`, `code`, or both. Omitted fields inherit the original wording. Translate each variant’s prompt at its original array position. Its snippet comes from the original variant or, when omitted there, from the primary question. Present the primary wording first and reserve its variant for the delayed Re-ask.

Write each Quiz question to stand alone. A Practice Quiz shuffles all questions from the Topic and shows them without the surrounding Lesson. If a question refers to a program, put its `language` and raw `source` in `questions[i].code`. Both the in-Lesson Quiz and the Practice Quiz show that snippet between the prompt and the options. Refer to it as “this code”. Avoid “in the code above”, “this render”, “this component” and “in the example above”. Conceptual questions that need no program may omit `code`.

Keep each prompt, option text and feedback on one line. Use single backticks for inline code, `**bold**` for strong emphasis and `*italic*` or `_italic_` for emphasis. For example, “Which operation does **not** use the thread pool?” can offer `fs.readFile` as inline code. Links, images, leading list markers, headings, blockquotes, HTML tags, fences and line breaks cause a write error, including in patches and Translations. The error gives `lessonId`, `blockId`, zero-based `questionIndex`, `optionIndex` for an option, and `patchPath`. For stored text, `check_track` returns the same location and identifies the language when the error is in a Translation. During a create, an unassigned id is marked as new.

For “What will this print?”, set `questions[0].code` to `{"language":"js","source":"const n = 6;\nconsole.log(n * 7);"}` and provide the options `[{"text":"13","feedback":"Multiply 6 by 7 to get the product."},{"text":"42"}]` with `correctIndex: 1`.

A plain string option is shorthand for an object with only `text`. Set `questions[0].code` to the whole object when adding a snippet. Once it exists, patch `questions[0].code.source` to edit the source. Its length contributes to the Lesson’s code limit and the dry run’s `codeCharsDelta`. Each question still belongs to one Quiz Block.

`check_track` reports `quiz_question_needs_code` for a question without a snippet if its Quiz immediately follows a Code Block or Comparison Block. It also warns if the prompt, a Question Variant or an option points to a surrounding example. A Question Variant uses its own snippet or inherits the question’s snippet. Only wording shown without a snippet needs this check. In JavaScript and TypeScript examples, including JSX and TSX, it checks for whole, case-sensitive names longer than one character declared at the top level of an earlier Code Block or either side of an earlier Comparison Block in the same Lesson. These include `const`, `let` and `var` bindings (including destructuring), functions and classes. A standalone question can name an imported API or a method. For other languages, only the Quiz position and references to a surrounding example can trigger this warning. Intervening theory or links can separate the question from that example. The warning does not block publishing. If a conceptual question after either Block already stands alone, justify the warning.

## Edit one Block

Read the Lesson with `get_lesson` and use the Block `id`.

- `update_lesson_block` replaces that Block and keeps its `id`. Block ids are immutable on update. Quiz Attempts for that id keep their recorded scores. The Lesson shows the saved choices only while every Question Hash matches the current question at its position in the Original Language. Reordering options can therefore leave a score with only the current prompts and a retry button. Omit `id` on the replacement, or send the same `blockId`. A different id is rejected, and the error names both ids. Lesson Progress, the read time for the whole Lesson, stays.
- `insert_lesson_block` adds one Block. Pass `afterBlockId` to place it after that Block, or omit `afterBlockId` to insert it at the start. Omit `id` to assign one. A supplied `id` must be unique in the Lesson.
- `delete_lesson_block` removes one Block. Lesson Progress stays. Quiz Attempts for that `blockId` remain stored. A deleted Quiz no longer counts toward Mastery, and Mastery is not lowered.
- `move_lesson_block` reorders one Block. Pass `afterBlockId`, or omit it to move the Block to the start. The `id` and content stay the same, so Quiz Attempts still apply.

These Tools validate a Block with the same schema as `update_lesson`. Every other Block keeps its order and content. A missing Lesson, a Lesson owned by someone else, and a missing `blockId` all return the same not-found error. A real write returns the Lesson without private Exercise v2 fields. Pass `dryRun: true` to apply the edit and roll it back. The preview reports `charCount`, `textChars`, `codeChars`, `blockCount`, `codeBlockCount` and any limit warnings, and the Lesson, its revision, `updatedAt` and Translations stay unchanged. `charCount` equals `textChars`. Pass `failOnWarning: true` to reject a dry run or write that crosses a size limit or increases a metric already above its limit.

## Edit several Blocks

Prefer `edit_lesson_blocks` when more than one Block in a Lesson changes, or when one field of a Block changes. Pass `lessonId` and `ops`, at most 50. Each op has `op` of `update`, `insert`, `delete`, `move` or `patch`. `update`, `insert`, `delete` and `move` use the same fields as the matching single-Block Tool. An `update` cannot change the Block id: omit `id`, or send the same `blockId`. A different id is rejected, and the error names both ids and the zero-based op index. Omit `afterBlockId` to insert or move at the start. A `patch` passes `blockId` and either `set` or `replace`. `set` maps each path to a JSON value. Paths run in key order on the current Block, then the Block is validated like `update`. A path is a dotted name with bracket indexes, such as `markdown` or `questions[1].options[2].text`. `id` and `type` cannot change. An array index must already exist. Use `update` to add or remove questions or options. The result reports that `blockId`. Ops run in order. The call checks every op before it writes. If one fails, the Lesson is unchanged and the error names the zero-based index, such as `Op 1`. The result is a summary with ordered `blockIds`, per-op `results`, `charCount`, `textChars`, `codeChars` and the same warnings as `update_lesson`. It does not include Block content. Pass `includeBlocks: true` for the full Blocks. Each result has the zero-based index, `op` and `blockId`. An insert reports the id that was assigned. A patch reports the same `blockId`. Pass `dryRun: true` to apply the ops and roll them back. The preview reports `charCount`, `textChars`, `codeChars`, `blockCount`, `codeBlockCount` and any limit warnings, and nothing is stored. Each dry-run result also reports that Block's `textChars` and `codeChars` before and after the op, and the delta. The preview also reports the Lesson `textChars` and `codeChars` before and after. A move has a delta of 0. An insert counts from 0. A delete counts down to 0. Pass `failOnWarning: true` to reject a dry run or write that crosses a size limit or increases a metric already above its limit. Replacing one whole Block still uses the single-Block Tools. Replacing every Block still uses `update_lesson`.

To change a phrase in a string, pass `replace` with `path`, `find`, `with` and an optional `count`. For example, to replace both mentions of “experimental” in a Quiz explanation, use `{"path": "questions[1].explanation", "find": "experimental", "with": "stable", "count": 2}` as the value of `replace`.

Omit `count` to require one match. Matching is case-sensitive and counts non-overlapping occurrences. The replacement text is literal, including dollar signs. A mismatch reports the op index, path and actual count and rolls back every op. A dry run reports the same character deltas as a `set` patch.

Use `dryRun: true` on `create_lesson` to preview its position, size and warnings. The preview id is not reserved. Only the saved Lesson can be used in a later move.

Pass the Lesson’s `revision` from `get_track_content` as `expectedRevision` on `move_lesson`, `update_lesson`, `edit_lesson_blocks` or any single-Block edit. Preview a move with `dryRun: true`. A move preserves the Lesson revision, so the check detects content changes only. The write and its dry run check the Original Language revision, including when editing a Translation. If another write changed that revision, read the Lesson again and reapply the intended change to its current content.

The warning `quiz_option_position_reference` points to Quiz wording that relies on display order. Rewrite that field using the content of the option. For a Quiz question issue from `check_track`, pass its `lessonId` to `edit_lesson_blocks` and its `blockId` to the patch op. Use its `patchPath` as the key in `set`. For example, `questions[1].options[2].text` addresses the text of the third option of the second question. The structured `questionIndex` and optional `optionIndex` are zero-based. The human message numbers questions from one. An empty Quiz points to the whole `questions` array.

## Exercise v2

Before saving a Track Exercise or updating an existing in-Lesson Exercise v2 Block, follow the [Exercise quality bar and self-review checklist](references/exercise-quality.md). Call `read_guide` with `name: "exercise-quality"` for the checklist and a worked example.

Offer optional practice on one goal in 5 to 10 minutes. A learner can skip every Exercise without affecting Lesson access, completion or Mastery. Design the task so they can solve it without an agent. For [learner practice](04-agent-workflow.md), use `submit_exercise_attempt`. Reserve `validate_exercise` for the author’s dry runs.

**Existing in-Lesson Blocks until migration.** The announcement card shows the goal, introduction, difficulty and estimated minutes. **Solve** opens the Statement and the first unfinished Step. Learners can select any Step, edit starters and read tests. Drafts for the signed-in learner stay in this browser until reset or a change to the original Block Hash. Closing the panel leaves the Review schedule unchanged.

Learners can open one Hint tier at a time or reveal the whole solution before any Check. For `write` and `fix`, **Insert into editor** copies solution files into the starters in authored order. A passing **Check** solves the Step as usual. The panel shows program output, visible Check Results and the learner’s attempt history. Review notes belong to individual attempts. Keep them out of authored Blocks. A change to the original Block Hash starts fresh in **Track progress** while earlier attempts and notes remain in history.

**Shared body.** Use `type: "exercise"` with a structured `statement`. Omit legacy `prompt` and `solution` strings.

- In `introduction`, describe the problem, suggest an approach and show the expected result. Give `statement.goal` one observable outcome. Supply arrays of `requirements`, `constraints` and worked `examples` with string `input` and `output`. Set `statement.estimatedMinutes` for the whole Exercise (an integer from 1 to 120), `difficulty` (`easy`, `medium` or `hard`) and `capstone` (normally `false`).
- For a single task, supply `kind`, `files`, `checks`, `hints`, a worked Markdown `explanation` and optional `instructions` on the body. For longer tasks, move these fields into 1 to 8 ordered `steps` serving the same goal. Each Step needs `instructions` and a stable unique `id` in Block id format. Patches preserve Step ids and order. To reorder, use an update and keep each id.
- A Capstone combines several skills and can exceed the time target. Split it into Steps and set `capstone: true`. The schema requires this flag to be true above 15 minutes.
- Give each Exercise File a `path`, `role` and raw `content`. Use the Code Block group path rules within each Step. Allow up to 8 files per Step, 12,000 characters per file and 50,000 across the Exercise. Only `starter` is editable and may start empty. Show `readonly` and `test` files read-only. Put reference answers in separate `solution` files. Keep `hiddenTest` files on the server.
- For `write`, start with a stub. For `fix`, supply a failing implementation. Include a visible test, a matching visible Check and a reference solution. Set `runtime` to `node-26` or `python-3.15` and `command` to `test` on the body exactly when any `write` or `fix` task has tests. Give each Check a unique `id` within its Step, a short `title`, `visibility` and an `onFail` clue. Use the exact Check id as the test name. Pair `visible` Checks with `test` files and `hidden` Checks with Hidden Tests.
- Reserve `predict` for checked practice. Show one program in a `readonly` or `test` file and put its exact stdout in a solution file. For `explain`, include a nonempty `rubric` of criteria and give the model answer in the explanation. Both use `checks: []`. In Solve, **Check** compares a prediction to exact stdout, including newlines. For an explanation it shows the rubric and lets the learner record a self-assessment.
- Use Markdown and fenced code in Hint text. Order `hints` as `{ tier, text }` entries, at most one per tier. Start with a `nudge` toward an observation, explain the rule in `concept`, then suggest the decisive edit in `near-solution`. Keep Hidden Tests private, including in hints, solutions and failure messages.

**Node.js.** Quote each Check id as the test name. Import `test` from `node:test` and assertions from `node:assert/strict`. Import the starter by relative path. See the [timer Exercise](references/level-pair.md) for a complete example.

**Python.** Name starters with the `.py` extension. Name each visible or hidden test file `test_<name>.py`, using ASCII letters, digits or underscores for the name. Write one `unittest.TestCase` method per Check. The complete method name, including `test_`, is the Check id. Omit `unittest.main()`. The Runner loads each suite in isolated mode with the working directory off its import path. Use `subprocess` to run the learner’s file. For a function, run the import and call in a child with `[sys.executable, "-c", "from calc import add; print(add(1, 2))"]`. Keep the comparison in the test process.

See [the Python Exercise](references/python.md) for a complete Check and its matching unittest method.

Each test file runs in its own process with a fresh copy of the program. Use one named test per Check and include every Check exactly once. Avoid extra, skipped or pending tests. Use separate files when Checks need distinct output. The visible results show Check titles, assertion differences or error diagnostics and up to 500 characters of program output per file. For a hidden Check the learner receives only its title and, on failure, its `onFail` clue. Hidden failures affect the overall result. An incomplete report or errors in every Check leave the attempt unassessed. A completed pass or fail records a server assessment with `test_execution`. Agents cannot submit that method.

Only the Owner reading original JSON receives the complete Block. Public, Session, translated and enrolled Lesson reads, Markdown, previews and write responses omit Hidden Tests, hidden Checks, all `onFail` messages, hints, solutions, explanations and rubrics. Search and `textChars` use the title, introduction, Statement prose, instructions and visible Check titles. Search indexes learner files as code and `codeChars` counts only those files. For edits, read the original first. Patch paths such as `statement.goal`, `steps[0].files[1].content` and `steps[0].checks[0].title` use original indexes.

Translate only the title, introduction, Statement prose including both example strings, instructions, Check titles and failure clues, Hint text, explanation and rubric criteria. Omit files entirely, along with kind, time and runtime settings, difficulty and Capstone flag. Keep counts and order for each translated array. Repeat Step and Check ids and Hint tiers in place. Every authored field except the Block id contributes to the Block Hash. A changed hash restores the original wording until the Translation is refreshed.

`check_track` and `validate_exercise` share these static warnings. Each points to a `patchPath` and, for a named Step, its `stepId`. Saved Exercises include `lessonId` and `blockId` or the Track Exercise’s `exerciseId`. Warnings allow publishing.

- `exercise_too_long` suggests Steps for a single task above the 10-minute target or any Capstone without Steps. The rule for tasks above 15 minutes applies on write.
- `exercise_multiple_goals` flags a single non-Capstone task with several sentences, a semicolon joining actions or more than six requirements.
- `exercise_no_visible_check` flags an executable Step with only hidden Checks. `exercise_without_examples` flags an empty examples array for write, fix or predict.
- For each `write` Step, `exercise_too_few_checks` flags fewer than three Checks, counting visible and hidden Check IDs together. `exercise_no_hints` flags an empty Hint list and `exercise_single_hint_tier` flags exactly one tier. A single task counts as one Step.
- `exercise_hidden_test_leaks` locates a copied Hidden Test line of at least 24 trimmed characters, skipping imports and punctuation. Inspect the field before publishing. The warning never quotes the line.

### Validate a Track Exercise or an in-Lesson Exercise v2 Block

Before publishing, check every new or edited Track Exercise with `validate_exercise` and `exerciseId`. For an existing in-Lesson Exercise v2 Block, pass `lessonId` and `blockId`. Only the original Owner can validate a saved Exercise. To try a draft before saving it, pass the whole body as `exercise`, with or without its id. Add `stepId` to select one Step. Fix the returned `findings` at each `patchPath` and run the Tool again. Then run `check_track` for the whole Track. It leaves Exercise execution to `validate_exercise`.

- For `write` and `fix`, supply one solution file per starter in the same order. The Runner uses the starter paths and the same visible tests and Hidden Tests for both runs. A starter is unfinished if any Check fails or errors in a complete report. For example, the function under test can throw `new Error('TODO')`. If you see `exercise_starter_passes_all_checks`, leave the starter unfinished or strengthen a Check.
- If a `write` or `fix` solution produces `exercise_solution_fails_checks`, inspect `failures` in authored order. Each failed or errored Check has an `id`, `visibility` and a bounded `message`. Node assertions include expected and actual values in the message. A Hidden Test can have an empty message. The finding also lists visible `checkIds` and `hiddenCheckIds`. Keep these diagnostics private.
- For `predict`, provide one visible JavaScript, TypeScript or Python program and one solution containing its exact stdout. The Tool compares an empty prediction and the solution with the same run using empty stdin. For `explain`, only structure and the rubric are checked.
- To test a command-line example, use a single starter named `main.js`, `main.mjs`, `main.cjs`, `main.ts`, `main.mts`, `main.cts` or `main.py`. The Tool runs the solution with its read-only files, or the visible program for `predict`. Each example supplies literal stdin and complete stdout. For a program that prints the next integer, use `{"input":"2\n","output":"3\n"}`. A difference, including a missing newline, gives `exercise_example_mismatch`. Put function calls in Checks. The Tool never evaluates example text as code.

`exercise_not_verified` has `status: "not_verified"` and a `reason`. For `incomplete_report`, inspect `message` and any truncated `stderr` for errors such as a throw during import. Inspect ambiguous examples manually. If multiple Steps could own an example, select the intended Step with `stepId`. A call runs up to 10 programs sequentially within 10 seconds, on the author’s Runner budget, separate from learner Run and Check. Retry skipped runs, outages or incomplete reports before claiming verification. Validation saves no Exercise Attempt and changes no learner progress.

### Track Exercises for the original Owner

**Use Track Exercises for new practice.** Save the Lessons first. Choose the smallest set of required Lessons that teaches the task. Add extra reading to `relatedLessons` without delaying access. Learners see locked Exercises on the Track and can open the dedicated page once they have read every required Lesson. A solve or solution reveal closes the Exercise permanently. Give a different problem a new ID. Keep existing in-Lesson Blocks in place until migration. See [ADR 0056](https://github.com/startodel/startodel/blob/main/docs/adr/0056-track-exercises.md).

- `create_track_exercise` takes `trackId`, a v2 `body` without a Block id and at least one Lesson id in `unlockedBy`. Both Lesson lists must use distinct ids from this Track. `relatedLessons` defaults to `unlockedBy`. Every `write` or `fix` Step requires executable Checks.
- `list_track_exercises` takes `trackId` and returns summaries in Track order. Pass an `id` as `exerciseId` to `get_track_exercise` for the full private body and revision.
- `update_track_exercise` takes `exerciseId` and a replacement body, Lesson lists or zero-based `position`. Pass `expectedRevision` to guard against stale edits.
- `validate_exercise` with `exerciseId` checks the saved Exercise without recording an Exercise Attempt.

### Auto-migrated Track Exercises

A warning `exercise_auto_migrated` with `exerciseId` means the platform already moved that Legacy Exercise. Do not migrate it again. Fetch it with `get_track_exercise`. While `migration` is `legacy`, all kinds take a text answer assessed against the stored reference. Difficulty and estimated minutes are absent, and the original text or files may exceed current authoring limits. Position and Lesson link edits keep the mark.

To replace the body, use `update_track_exercise` with a complete ordinary v2 body and `expectedRevision`. Supply the missing labels and respect current length limits. Add executable Checks to a `write`; a `predict` needs a visible program and an `explain` needs a rubric. Keep Checks empty for the last two. A valid replacement removes the mark and restores normal assessment. Never supply `migration` yourself. Run `validate_exercise` and `check_track` afterward.

## Migrate existing Exercise Blocks

`check_track` reports one migration warning per Exercise Block with `lessonId`, `blockId` and `patchPath`. A v2 Block gets `exercise_block_not_migrated` at `statement.goal`. A Legacy Exercise gets `exercise_legacy_format` at `prompt` instead. Group warnings by Lesson and convert Legacy Exercises to v2 first. See the [worked migration](references/legacy-exercise-migration.md).

### Move existing Exercise v2 Blocks to Track Exercises

Use `migrate_lesson_exercises` when the original Owner wants to move practice out of one Lesson. An Enrollment gives no permission to migrate. Leave the Blocks in place until the Tool moves them.

1. **Preview first.** Pass `lessonId` and `dryRun: true`. Review each Block id, title and every destination Track and zero-based position in `conversions`. A shared Lesson affects all its Tracks. The preview makes no changes.
2. Review each reason in `skipped`. For a legacy Exercise, start with `draft_exercise_migration` and follow the conversion procedure below. If validation fails, fix the reported problem. Every `write` and `fix` needs executable Checks. If there is no destination Track, check the Topic’s Track membership. If a Block id was already migrated, check the destination with `list_track_exercises`. For a different task, use `create_track_exercise`.
3. Check each eligible Block with `validate_exercise` before moving it. Migration checks the schema without running code. Repeat the preview after edits. When ready, pass the same `lessonId` and `dryRun: false`. This uses current content and positions. It appends eligible Exercises in Lesson order, copies v2 Translations, sets both Lesson lists to the source Lesson alone and removes the converted Blocks together. Skipped Blocks stay in place.
4. Check the returned `exerciseId` values with `list_track_exercises` and run `check_track` on every affected Track. If delivery fails, preview again. A retry leaves converted Blocks alone.

The original Block Hash and each learner’s history and private review notes carry over. Only passes on every Step at that hash earn Solved. Earlier solution views remain private and never earn Solved with help. Track Exercises currently display the original language.

### Migrate one legacy Exercise to Exercise v2

1. Run `check_track` with `track` (slug or UUID). Pick an `exercise_legacy_format` warning from `issues` and record its `lessonId` and `blockId`. Its `patchPath` is `prompt`. `hasRequiredForPracticeCompletion` reports whether the ignored `requiredForPracticeCompletion` field is present, even when false. Leave it out of the converted Block.
2. Call `get_lesson` with `lessonId` and no `language`. Find the Block by id and keep the Lesson’s `revision`. Call `draft_exercise_migration` with `lessonId` and `blockId`. It returns `draft` and `notes` without saving or running anything.
3. Compare the draft with the original prompt, starter, hints and solution. Split the prompt into `goal`, `requirements`, `examples` and any `constraints` inside `statement`. Recover omitted details and check final newlines. Name the concept in `introduction` and explain the solution in `explanation`. Replace every TODO object with a value of the expected type.
4. Keep the task’s `kind`.
   - For `write` (the default), supply an editable `starter`, a `solution` and visible `test` files with matching visible Checks. Use each Check id as its test name.
   - For `predict`, show one `readonly` program and put exact stdout in the solution file. Use `checks: []`.
   - For `explain`, supply a nonempty `rubric` and a model answer. Use `checks: []`.
5. Aim for 5 to 10 minutes in `statement.estimatedMinutes`. Choose `difficulty` from `easy`, `medium` or `hard`. Split longer work into Steps. Mark a Capstone with `capstone: true`, required above 15 minutes. Order hints from `nudge` through `concept` to `near-solution`.
6. Pass the whole completed Block inline as `exercise` to `validate_exercise`. Omit `lessonId` and `blockId`. Resolve each finding and repeat until `findings` is empty. A `not_verified` result still needs investigation.
7. Call `update_lesson_block` with `lessonId`, the original `blockId`, the completed `block` and the Lesson’s `revision` as `expectedRevision`. Earlier Exercise Attempts stay linked. The new Block Hash changes their `versionStatus` to `outdated`. Attempts without a hash stay `unknown`. For a different task, use `create_track_exercise` and leave the original task intact.
8. Call `get_translation_status` with `track`. The Lesson’s existing Translations become stale. With the same id, the legacy text stays stored but lacks the v2 fields and matching Block Hash. Readers see the original v2 Block even when `untranslatedBlockIds` omits its id.
9. Review each whole Lesson Translation. Translate the v2 prose under the current Block id, keeping Step and Check ids and Hint tiers in order. Omit files and settings. Call `update_lesson` with `lessonId`, `language` and the full translated `blocks` list. This replaces the list. To refresh just one Block, use `update_lesson_block` with `language`. Verify the wording with `get_lesson` and `language`.
10. Run `check_track` again. Expect `exercise_block_not_migrated` in place of `exercise_legacy_format` for this Block. Resolve Stale Translation warnings before migrating the Lesson.

### Maintain a legacy Exercise

When maintaining an existing legacy `write` Exercise (the default kind), prefer explicit `starterCode` and `language`. Without a starter the editor can lift the first fenced example from the prompt. Without a language it can infer one from the fence or starter. A legacy `predict` or `explain` Exercise about a program must show it in `starterCode` (read-only inside the Exercise) or in a Code Block directly above. Never ask about unseen code. Avoid “in the example”, “in the next example” and equivalent phrases in other languages.

Write the `prompt`, each hint in `hints`, and the `solution` in Markdown. The learner can reveal the solution after trying the Exercise. Supply `starterCode` as raw source without a Markdown fence, for example `// TODO: print 42`. Put solution code in a language-tagged fence as shown here.

````markdown
```js
console.log(42);
```
````

Lesson writes and dry runs report a warning on `<blockId>.solution` when a `write` Exercise specifies a programming `language` and its solution lacks nonempty fenced code. The write still succeeds. The same warning appears in `check_track` as `exercise_solution_without_code`.

For legacy Exercises, `exercise_empty_prompt` flags a prompt shorter than 10 trimmed characters. `predict_exercise_without_code` flags a prediction or program-based explanation that points to missing or later code. A nonempty `starterCode`, a prompt fence with code or any earlier Code Block satisfies the check. For `write`, `exercise_starter_equals_solution` flags a starter identical to the solution or its fenced code. Set `checkStarterTodo: true` to flag a starter without a TODO or NotImplemented marker (`exercise_starter_without_todo`).

When learners should write code in each Topic, pass `checkWriteExercise: true` to `check_track`. A Topic with in-Lesson Exercises but no in-Lesson `write` task or Step gets one `topic_without_write_exercise` warning with its `topicId` and `slugs`. An Exercise without a `kind` counts as `write`. A Topic without Exercises gets no missing Exercise warning. The check is off by default and its warning leaves `ok` unchanged.

## Translations

The app never translates. State the Track’s Primary Language. Suggest the other Translation Language (`ru` or `en`, or both when the Primary Language is neither). Decide with the learner, then set `availableLanguages` with `update_track`.

Pass `language` to write a Translation. Omit it, or pass the Original Language, to write the original and increment its revision. Write the Track title, description and audience with the `translation` object on `update_track`. Write a Topic title, summary and objectives with `update_topic` and `language`. Write a Lesson title, summary and Block text with `update_lesson`, `update_lesson_block` or `edit_lesson_blocks` and `language`.

With `update_lesson` and `language`, send translated `terms` as a list, using each original Term id. Translate the name, aliases and definition together. Include the spellings used in the translated prose. `get_translation_status` lists `untranslatedTermIds` for Lessons with a glossary. A missing Term falls back to its original text.

Translate every learner-facing text field. Keep code, identifiers and technical terms as in the original, including inside Markdown, and leave the code `language` unchanged. Key each translated Block by its original Block id and keep its type. A Comparison Block translates `before` and `after` only when its `language` is `text`. Keep a diagram’s type and the same nodes and edges. Translate Quiz prompts, option text, option feedback and explanations. Omit `questions[i].code` in a Translation or repeat the identical object. This also applies to Question Variants. The reader always uses the current original snippet. Keep Quiz option order: the same number of questions, the same number and order of options, and the same `correctIndex`. Keep the legacy Exercise `kind` and `starterCode` from the original. A Block with no translated text shows the original.

Reordering original options or questions invalidates the Translation at each affected question position. The reader shows the whole original question there. Editing or moving a Question Variant invalidates its translated wording. Read `get_lesson` with `language` for the zero-based positions in `quizTranslationFallbacks`, or look for a Stale Translation warning from `check_track` with a Block id and question path. Reread the original and rewrite the Quiz Translation in the new order to restore it.

`insert_lesson_block`, `delete_lesson_block`, `move_lesson_block`, `move_lesson`, and `insert`, `delete` and `move` ops reject a `language` other than the original. Change structure only on the original.

After you edit an original, call `get_translation_status`, refresh the Translation, then call `check_track` on a Track that includes the Topic. Fix every missing Translation and Stale Translation warning or justify it. `get_translation_status` lists Block ids with no translated text in `untranslatedBlockIds`. Those gaps are not warnings from `check_track`. A write to a Translation records the current revision for the whole Translation, so reread every translated field, not only the part you change.

## Order Lessons in a Topic

`list_lessons` returns each Lesson in teaching order. The default is a summary: `id`, `title`, `topicSlug`, zero-based `position`, `blockCount`, `charCount`, `textChars`, `codeChars`, `updatedAt`, `readAt`, `language`, `revision` and `translation`. It does not include Blocks. Pass `includeBlocks: true` when you need the bodies. Read one full Lesson with `get_lesson`. Pass `language` to read a Translation in either mode. Both counts use the Blocks in the requested language, including any translated legacy Exercise solution. `charCount` equals `textChars`.

`create_lesson` appends when `afterLessonId` is omitted or `null`. `null` does not mean the first position. Pass `afterLessonId` of a Lesson in the same Topic to insert the new Lesson immediately after it. A missing id writes nothing. The default result is a summary with `id`, `title`, `topicSlug`, `position`, `blockCount`, `charCount`, `textChars`, `codeChars`, `updatedAt`, `blockIds`, `language`, `revision`, `translation`, `url` and any warnings. `charCount` equals `textChars`. Pass `includeBlocks: true` for the full Blocks. Pass `track` (slug or UUID) to select one of the Topic’s Tracks for the `authoring` hint. Without it, the hint appears only when the Topic belongs to exactly one Track. The new `id` is in the summary, so you do not need the Blocks to continue.

`move_lesson` returns the same kind of summary as `list_lessons`: `id`, `title`, `topicSlug`, `position`, `url`, `blockCount`, `charCount`, `textChars` and `codeChars`. It does not include Blocks. Pass `includeBlocks: true` for the full Blocks. `move_lesson` reorders one Lesson inside its Topic. Pass `topicId` or `topicSlug` to move it into another Topic you own. Pass at most one of those. `afterLessonId` then refers to a Lesson in the destination Topic. Pass `afterLessonId`, or omit it to move the Lesson to the start, as `move_lesson_block` does with `afterBlockId`. Do not pass `null`. Moving a Lesson after itself inside its Topic leaves the order unchanged. The Lesson id, Blocks, Translations, Lesson Progress and Quiz Attempts stay. A move does not change the Lesson revision, so Translations do not become stale. The destination Topic's original language must match the Lesson's original language, or the call is rejected and nothing is written. The Lesson follows the destination Topic's readiness. A soft-lock open stays on the Topic it was recorded for. To place a new Lesson first, append it and call `move_lesson` with `afterLessonId` omitted. Split a Lesson by creating the new part and moving it, instead of deleting and recreating the original. To move part of a crowded Topic, call `move_lesson` with the destination `topicSlug`.

`delete_lesson` removes one Lesson by `lessonId` or `id`, together with its Translations, Lesson Progress and Quiz Attempts. Other Lessons stay, and their positions close up from 0. Mastery is not lowered. A soft-lock open stays on the Topic. The result is the deleted Lesson summary.

## Read a whole Track

`get_track_content` reads every Topic on a Track in teaching order, with each Lesson's Blocks and Terms, in one call. Use it to proofread or audit a Track instead of calling `list_lessons` once per Topic. Pass exactly one of `track` (slug or UUID) and `trackId` (UUID). It returns the Track id, slug and title, then each Topic's id, slug, title and position, then each Lesson's id, revision, updatedAt, title, position, summary when one is set, Terms and Blocks. Like `list_lessons`, it includes Quiz answers and legacy Exercise solutions. An Enrollment grants read access to the author’s Lessons. Only the Owner receives `expectedOutput` in JSON.

Each Lesson includes `textChars`, `codeChars`, `blockCount` and `codeBlockCount` for all its stored Blocks, even when `blockTypes` filters the returned Blocks. Compare these counts with the same keys in the top-level `limits` object on each page. The recommended maxima are 6000 text characters, 6000 code characters, 12 Blocks and 3 Code Blocks per Lesson.

Prerequisites come before their dependents, including across page boundaries. Topic positions refer to membership order. Pass `topicSlugs` to keep only those member Topics, still in teaching order. An unknown slug is rejected. Pass `blockTypes`, for example `quiz`, to keep only those Blocks. A Lesson or Topic with nothing left is omitted. Pass `limit` (1–100) to page by Topic. When more Topics remain, the response includes `nextCursor`. Pass that Topic id as `cursor` to continue. Omit `limit` to return every selected Topic. `limit` counts Topics before the Block filter, so a page can be empty when none of those Topics have a matching Block, and `nextCursor` still moves forward.

For proofreading, pass `format: "markdown"` to get a `markdown` document per Lesson. Each Block heading ends in `{#blockId}`. Code is fenced and Quiz question snippets appear in language-tagged fences between the prompt and its options. Quizzes list each option with its feedback and mark the correct option. Both formats include each legacy Exercise’s kind, defaulting to `write` when omitted. The default `json` format returns Blocks. Both formats keep whole-Lesson counters and the same Topic pages.

Use `exclude` with either format to omit field groups from the response.

| Group         | Fields omitted                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `solutions`   | Expected Output, private Exercise v2 fields, legacy Exercise solution, Quiz correct index, explanation and option feedback |
| `starterCode` | Exercise starter code including v2 starter files                                                                           |
| `code`        | Code Block source, Quiz question snippets, code Comparison sides and Diagram source                                        |
| `links`       | Link and Video URLs                                                                                                        |

## Find a phrase across a Track

Call `search_track_content` with `track` or `trackId` and `query` to locate every occurrence in Block text and code. Matches carry `lessonId`, `topicSlug`, `blockId`, `blockType`, `patchPath`, a short `snippet`, and the zero-based UTF-16 `offset` in the complete field. Pass the path straight into a patch. Read the Lesson before editing if the snippet omits surrounding context.

Use `fields: ["code"]` to find Quiz snippet source at `questions[i].code.source`. Prompts and options belong to `text`. Search is literal and case-insensitive by default. Set `caseSensitive: true` for exact case. Set `regex: true` for Unicode regular expressions up to 256 characters. Empty matches are skipped and the regex scan has a 100 ms deadline per page. A page holds up to 10,000 matches. If it fills within a Topic, pass its `nextCursor` unchanged to resume at the next match in that Topic. Filter by `blockTypes` or by `fields` (`text`, `code`), which follow the Lesson character counters. To search a Translation, select a Track Available Language with `language`. Fields without a Translation use the original. Search uses the same Owner access and Topic paging as `get_track_content`, including `nextCursor` on a page with no matches.
