# 54. Runnable and annotated Code Blocks

## Status

Accepted. Runnable Code Blocks, Code Block groups, [Expected Output in #341](https://github.com/startodel/startodel/issues/341), [line notes in #342](https://github.com/startodel/startodel/issues/342) and [Prediction in #343](https://github.com/startodel/startodel/issues/343) have landed.

The TypeScript, JavaScript and Node.js tier of [Language Intelligence in #355](https://github.com/startodel/startodel/issues/355) has landed. Python syntax highlighting is available. Python Language Intelligence, schema-aware SQL, inline Runner errors for Rust, C++ and Bash, and live language servers remain pending.

[ADR 0056](0056-track-exercises.md) supersedes scheduling for checked `predict` Exercises. Code Block Predictions remain unscored.

## Context

A learner copies a program into a local runtime and looks for its walkthrough in the next Block. A different runtime can change the output. A separate walkthrough forces the learner to match each observation to a line by hand.

## Decision

Add a boolean `runnable` to the Code Block. Omission means false. Runnable Blocks require a `runtime` ID and may carry an `expectedOutput` string. Select `node-26` (Node.js 26.15.0) for JavaScript or erasable TypeScript. Select `python-3.15` (CPython 3.15.3) for `python` or `py`. Run a single Python file as `main.py` and require a `.py` entry in a Python group. When the [Runner](0053-code-runner-service.md) supports the example, make it runnable and explain it inside the Block. Omit local setup and run instructions. Configuration, shell commands and snippets awaiting a runtime can stay plain Code Blocks.

### Code Block modes

The authoring agent [chooses a mode](https://github.com/startodel/startodel/issues/402) for each runnable example or group. Accept `mode` only with `runnable: true`. Never infer it from prose.

| Mode             | Code          | Prediction                                                                   | stdin                 |
| ---------------- | ------------- | ---------------------------------------------------------------------------- | --------------------- |
| `predict-output` | Read-only     | Supply a `prediction` prompt. The learner compares their answer with stdout. | Optional              |
| `run-only`       | Read-only     | None                                                                         | Empty, no input field |
| `edit-code`      | Editable copy | None                                                                         | Optional              |

An explicit mode takes precedence over a conflicting prompt. For rendering, checks and the scorecard, a runnable Block without `mode` uses `predict-output` when it has a `prediction`, otherwise `edit-code`. Keep the field absent in storage and Tool responses. The Block Hash covers authored fields, so existing hashes stay unchanged and adding a mode changes the hash.

### Lesson reader

[Open a Code Block in place](https://github.com/startodel/startodel/issues/400). Introduce a compact, copyable preview of the authored source with the Prediction prompt in `predict-output` mode and the Code Block lead in other modes. Preview the entry file for a group. **Open** moves focus into the panel. **Close** returns focus to the same button. Closing preserves the learner’s work in memory and shows the original preview again.

Keep file tabs, highlighted code, the editable copy, Code Notes and results inside the panel. Reserve space when it opens and scroll overflow within it so running the example or toggling Code Notes keeps the surrounding Lesson in place. Quiz and Exercise snippets remain directly visible.

**Run** sends the authored code or, in `edit-code` mode, the learner’s copy through the app server. Stdin defaults to empty and accepts up to 65,536 UTF-8 bytes. It belongs to the Run request and leaves the stored Block and author validation unchanged. The panel shows stdout, stderr, exit status and elapsed time. In `edit-code` mode **Reset** restores the authored code. Edits never change the stored Block. Run requires a Session, including in Public Tracks and translated Lessons. It spends the learn budget in [ADR 0053](0053-code-runner-service.md). Guests can read the code and explanation.

### Editing

Keep CodeMirror 6 for editable Exercises and Runnable Code Blocks. Use the Python grammar for Python examples and `.py` Exercise Files. Activate Language Intelligence in each JavaScript or TypeScript editor when the learner first focuses, taps or moves the pointer into its content. The first interaction loads the TypeScript language service worker and its declarations. Subsequent editors reuse the worker on the same page. Each activated editor opens a separate project with the current copies of all its files. Bundle Node.js 26 declarations with the ECMAScript libraries so learners can inspect built-ins without an agent or a server request. JavaScript gets inference and syntax diagnostics by default. Type checking is opt-in with `// @ts-check`. Diagnostics are advisory and never gate Run.

### Several files in one Block

Accept exactly one source form, `code` for a single file or `files` for a multi-file Code Block group. A group has an ordered array of 2 to 8 files `{ path, code, notes? }` and an `entry` path matching exactly one file. Limit source to 12,000 characters per file and 50,000 across the group. Require unique relative paths below the working directory. Reject absolute paths, drive prefixes, backslashes, empty segments, `.` and `..` segments and file paths used as directories.

Show one tab per file. In `edit-code` mode, edit the selected file and retain edits across tabs. Reset restores that file, and Reset all restores the group. One Run sends every file in one request. The app maps `code` to `content` and sets `role: "entry"` on the entry file. The Runner writes all files into the sandbox working directory and starts the entry there. For example, `main.js` can call [`new Worker('./worker.js')`](https://nodejs.org/api/worker_threads.html#new-workerfilename-options) to load the second file. Prediction and output belong to the group.

### Trace the example

For programming examples, apply the six beats of [ADR 0008](0008-lesson-blocks.md) to visible code. Present the problem, ask for a Prediction when the output may surprise the learner, run the smallest example, trace it, name the idea and offer practice. Other subjects can use a passage or calculation and trace the reasoning without running a program. Keep the practical tip and follow the Lesson contract for the ending. Moving the trace into the Code Block supersedes the requirement for an immediate Theory Block after every example. Theory names the idea and explains the mental model without retelling each line.

Reuse the optional one-sentence `explanation` as the lead. Put an ordered `notes` array beside `code` on the Block or inside each file. Each note is `{ line, text }` or `{ from, to, text }` with up to 500 characters of nonempty Markdown. Allow up to 20 notes per Block across all files. Validate one-based inclusive anchors against the displayed lines of that file's authored code, excluding a final newline. Require `from <= to`. Keep notes attached to the original when the learner edits a copy.

A Content Audit still checks whether the trace connects every unfamiliar operation to its effect. Keep `theory_too_short` and `code_explanation_too_short` retired as in [#333](https://github.com/startodel/startodel/pull/333).

### Predict the output

The [think prompt in #202](https://github.com/startodel/startodel/issues/202) becomes an optional `prediction` field on a runnable Code Block. Store one nonblank plain-text question of up to 500 characters per example or group. Show it above the program. Free text avoids suggesting the output order through answer choices. **Run** commits the learner’s text and executes the authored program. **Skip and just run** runs the same program without a Prediction. Reading can continue at any time.

When the first run finishes, reveal the lead and Code Notes. Show the Prediction beside the latest output, or above it on narrow screens. Omit the Prediction box after a skip. Guests and readers without an available Runner see the lead and Code Notes on **Open**, without a form.

The authored question contributes to the Block Hash. The learner's Prediction lives only in component state and disappears on reload. The learner compares it with stdout in the panel. The app never sends it to the server or scores it. It writes no Quiz Attempt or Exercise Attempt and changes neither Mastery nor Review. Scored Quiz questions keep their own standalone snippets under [ADR 0027](0027-quiz-question-code.md). Replace a `predict` Exercise used to introduce an example with this interaction when revising the Lesson. Use a [v2 Exercise step](0055-optional-exercise-practice.md) for a prediction the learner wants checked. Legacy Exercises keep working until migrated.

### Author validation

When `expectedOutput` is present, the server runs the authored program, including every file in a group, and compares complete stdout to the string exactly, including newlines. That run, the Block edit dry run and `check_track` output checks use purpose `author` and do not spend the learner Run and Check budget. Use fixed inputs and omit the field for nondeterministic output such as timestamps or random values. Report a mismatch to the author in the Block edit dry run and as `expected_output_mismatch` in `check_track`. An inconclusive run includes `reason` on `not_verified`. `check_track` warns with `expected_output_not_verified`, stops the page on `runner_unavailable`, and warns with `expected_output_nonzero_exit` when stdout matches but the program exits nonzero. See [ADR 0025](0025-track-content-checks.md). Omit the field and the comparison from learner responses. Only the original accepts `expectedOutput`, up to the Runner stdout limit of 65,536 UTF-8 bytes. The field contributes to the Block Hash and neither Lesson character count.

With a configured Runner, `check_track` and `validate_exercise` return the app’s remaining author runs and seconds to reset in `runnerBudget` after the call. Reading the budget leaves the window unchanged. A full budget with no active window has `resetsInSeconds: 0`. A rate-limited or busy Runner returns a separate retry delay, also available in a Block edit preview’s `outputCheck`.

Extend the advisory [`check_track` warnings](0025-track-content-checks.md).

- `code_without_trace` replaces the adjacent Theory test with a check for missing notes on a runnable example. Point to `notes` or the file's `files[i].notes`.
- `code_not_runnable_when_runtime_available` flags a supported example left plain.
- `code_retold_in_following_theory` flags a line-by-line retelling in a Theory Block immediately after a Code Block. Look for repeated markers such as “Line N” or “Строка N”.
- `run_instruction_in_prose` flags local directions such as “save to a file” or “запусти у себя” when the Lesson has a runnable Code Block. Without one, the direction must explicitly refer to code, as in “Run worker-main.mjs” or “Сохрани код в файл”.
- `predict_output_without_prediction` points to a missing `prediction` prompt in `predict-output` mode.
- `prediction_mode_conflict` points to `mode` when `run-only` or `edit-code` hides a supplied `prediction`.
- `prediction_in_prose` flags an output question in Theory or a Callout immediately before or after a runnable Code Block without `prediction`. Beside a plain example in a supported language, require an explicit request to predict output and compare it after running.

## Example

**Before.** In the [Node.js Track Lesson](https://startodel.com/ru/lessons/01a22d45-042d-7118-b2d7-67bb5946db35?track=nodejs-backend-event-loop-streams), Theory Block B02 asks whether the result can print before the synchronous `console.log('ready')`. It asks the learner to write down the order and compare it after running. Code Block B03 shows `calc-worker.mjs`, followed by instructions to save the computation separately. B05 shows `worker-main.mjs`, followed by instructions to run it from that folder. Theory Block B06 walks through each line and leaves the learner to investigate how handlers for `error` and `exit` can invoke the callback twice.

**After.** One runnable Code Block in `predict-output` mode has tabs for `calc-worker.mjs` and `worker-main.mjs` (entry). The learner answers “What prints first: ready or sum?” Run shows the actual output beside the prediction, with `ready` before `sum`. Notes on the relevant lines of each file replace B06's walkthrough. The Exercise card asks the learner to invoke the callback exactly once even if the worker emits both `error` and `exit`. It shows medium difficulty, 7 minutes and **Solve**.

## Consequences

Extend the strict Zod schemas in [content.ts](../../packages/core/src/content.ts) and validate every write. A group has one Block ID and one Block Hash. Hash all authored fields, including file order, paths, source, notes and entry, excluding the Block ID. [Translations](0026-multilingual-tracks.md) supply only the title, lead, prediction prompt and note text. Inherit file structure, entry, anchors, code, language, `runnable`, `runtime`, `mode` and `expectedOutput` from the original. Match notes by file path, position and anchor. If the recorded original Block Hash differs, use the original Prediction prompt, lead and Code Notes.

Count a group as one Code Block. Count its title, lead, prompt and all files' notes once in `textChars` and `charCount`. Sum source across files in `codeChars`. Paths and entry add no prose. Extend `UiCodeBlock`, its showcase specimen and the MCP Tool descriptions.

When a feature changes what authors write, update Track authoring in `docs/agent-guide` and the `check_track` warnings in the same PR. Regenerate the guide and skills copies with `pnpm guide:build && pnpm skills:build`. This is required for every PR changing Block or Exercise fields, MCP Tools or learner-visible behavior.
