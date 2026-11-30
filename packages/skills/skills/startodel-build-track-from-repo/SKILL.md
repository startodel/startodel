---
name: startodel-build-track-from-repo
description: "Build a Track from a repository when the learning goal depends on a specific revision."
---

<!-- Generated from docs/agent-guide by pnpm skills:build. Do not edit. -->

# Build a Track from a repository

Use `get_profile` to establish the learner’s goal and `list_topics` to find relevant prior work. Ground the Track in a real repository revision before applying the Track design workflow.

1. **Pin the task.** Pair the learner’s project and experience with a change, diagnosis or design choice they want to make. Resolve the target release or branch to a commit. Continue when you can name the task and link to the revision.
2. **Trace one real call.** Use your own repository and web tools to check the release history and official docs against that revision. Follow a public entry point through its implementation to a test that exercises the behavior. Keep a permalink to each and distinguish the public guarantee from the implementation detail. If access is missing, get the source or a verifiable public revision before continuing.
3. **Choose the route.** Use comparison mode only when the learner explicitly asks to compare approaches in this conversation. Trace the same operation on both sides. For a working change, use deep-dive mode. Locate the setup and a failure the learner can reproduce in the repository’s stack. Carry that evidence into **Design and verify a Track**. The outline is ready to build when it names the mode and the pinned revision. Write a one- or two-sentence Track description naming the learner’s task and the part of the repository they will study. Mention the revision briefly if it defines the scope. Put the commit and code permalinks in Track Sources.
4. **Save the roadmap, then fill it.** First persist the complete Track, Topics, prerequisite graph and Track Sources, call `check_track`, and show the learner the Track URL. Fix every warning or justify it. The check cannot judge meaning, only structure. It also reports content errors and warnings: a Topic with no Lessons, a Lesson with no Blocks, an invalid Quiz question, a Lesson with no Quiz, skewed correct answers, an oversized Lesson, a Topic with fewer or more than 2–4 Lessons and a short Track description. A Topic with no Lessons is an error and does not also warn about that count. Call `check_track` again after later edits to the roadmap, and again before publishing. Publishing is blocked while any issue is an error. Warnings do not block. Then call `get_guide` with this Track’s UUID or slug and write Lessons for one or two Topics from `authoring.nextTopics` per pass. Refresh the scoped guide after each pass.

# Design and verify a Track

Start with `get_profile` and `list_topics` to personalize the plan and find reusable Topics. After research and agreement on the outline, use `create_track`, `upsert_topics`, `add_edges` and `attach_topics_to_track`. After you build or edit the Track, call `check_track` and fix every warning or justify it.

1. **Personalize the outcome.** Combine the Onboarding Questionnaire with what you already know to choose the starting Topic, depth, pace, prerequisites and language. Use examples from the learner’s current project or domain. If they ask to learn from scratch, teach the requested foundations in that technology. Leave out another framework’s code, terminology and side-by-side comparisons unless the learner explicitly asks to compare technologies in this conversation. Confirm the choice if their background or goal is uncertain.
2. **Verify the sources.** Before designing the Track, use your own web and repository tools to verify the current release and read a primary source for each technology. Check official documentation against recent release notes, a maintainer article or the primary repository. Proceed only when each design decision has a supporting source URL and its version or date.
3. **Choose a mode from the goal.** Agree on an outline that ends in an observable decision or working result.
   - **Comparison mode** only when the learner explicitly asks, for example “How do X and Y differ?” Build a mental model of each, including its core problem and architecture. Apply both to the same case. Derive tradeoffs and decision criteria, then vary a constraint. End with a scenario-based Quiz asking which fits the new case, followed by “Why?” in chat.
   - **Deep-dive mode** for “Teach me X.” Connect a mental model to the learner’s concrete goal. Start with a working setup or configuration, trace the internals that explain its behavior, then diagnose a production failure. End with an Exercise where the learner changes the setup and verifies the result independently.
4. **Phase 1 — save the full roadmap before drafting Lessons.** Create the private Track with a one- or two-sentence description of the learning outcome and scope. Mention a major version if it defines the scope. Set `language` explicitly when known, using a lowercase tag such as `en`, `ru` or `pt-br`. Put versioned documentation and dated release notes in Track Sources. Reuse matching Topic Slugs, create every missing Topic, add the prerequisite-to-dependent edges as a directed acyclic graph, and attach all Topics in teaching order. Read back the sources with `get_track` and the complete roadmap with `get_track_graph`. Pass exactly one of `track` (slug or UUID) and `trackId` (UUID) to `get_track_graph` and to `check_track`. Call `get_translation_status` the same way, with an optional language, to read Visible Languages and the status of the Track text, each Topic and each Lesson in each Available Language, including Block ids with no translated text. Share its `track.url` so the learner can review the sequence before you write prose. `check_track` returns Track Graph issues and content issues in one `issues` list. Each issue has `code`, `severity`, `slugs`, `topicId` and `lessonId` when a Topic or Lesson is the subject, and a short English message. `ok` is false when any issue is an error. It cannot judge meaning, only structure. Graph errors are a cycle, including the path, and a proposed slug that is not on the Track. Content errors are a Topic with no Lessons, a Lesson with no Blocks, and a Quiz question with a missing or out-of-range `correctIndex`, fewer than 2 options, or duplicate options. Warnings are a TopicEdge against Track order, a Topic after the first with no incoming prerequisite inside the Track, a Topic unreachable from the Track’s roots, a Topic with fewer or more than 2–4 Lessons, correct answers skewed to one position in a Lesson or across the Track, a Lesson with no Quiz, a Lesson over the recommended size (12 Blocks, 6000 characters of text, or 3 Code Blocks), and an empty or very short Track description. A Topic with no Lessons is expected in this phase and is fixed by writing Lessons in Phase 2. That error does not also warn about that count. Pass `proposedEdges` to test pairs before `add_edges`. Fix every warning or justify it to the learner. Before publishing, call `check_track` again. Publishing is blocked while any issue is an error. Warnings do not block.
5. **Phase 2 — write Lessons for one or two Topics per pass.** Call `get_guide` with `track` set to this Track’s UUID or slug. Take the next batch from `authoring.nextTopics`, which lists planned Topics with zero Lessons in Track order. Inspect existing Lessons on reused Topics. Follow [Write a Lesson with Blocks](startodel://guide/lessons-and-blocks) for each Topic in the batch. Read the saved Lessons back, then call `get_guide` with the same Track to resume. Once every planned Topic has a Lesson the list is empty. Use `nextSteps` when the learner wants to study, review or continue a GrillSession.
6. **Revise the roadmap.** Use `update_track` for a changed goal, language or sources. Identify it by `id` or `slug`. To change its slug, pass its current `id` and the new `slug`. Use `update_topic` to revise a Topic’s title or summary across its Tracks. Use `remove_edge` for an incorrect prerequisite and `detach_topic_from_track` to remove one membership while keeping its Lessons. After `add_edges`, `remove_edge`, `attach_topics_to_track` or `detach_topic_from_track`, call `check_track` again and fix every warning or justify it.
7. **Delete at the requested scope.** Use `delete_track` with its `id` or `slug` to remove the Track and its memberships. Its GrillSessions become unscoped. Every Topic stays in the Topic Catalog, even after its last membership is removed, together with its Lessons, progress and prerequisite edges. Use `delete_topic` with its `id` or `slug` only when the learner wants to erase the Topic across every Track. This also deletes its edges, Lessons, Lesson Progress, Quiz Attempts, Mastery, ReviewItem and linked Grill Questions.

# Write a Lesson with Blocks

Use `get_profile` to calibrate the Lesson. Inspect `list_lessons` and `get_lesson` for the Topic, then use `create_lesson` or `update_lesson` once the content meets the criteria below. For a small fix, prefer `update_lesson_block`, `insert_lesson_block`, `delete_lesson_block` or `move_lesson_block` so the other Blocks stay as they are. For several Block changes in one Lesson, prefer `edit_lesson_blocks` so they apply together or not at all. When splitting a Lesson, pass `afterLessonId` to `create_lesson`, or call `move_lesson`, so each Lesson keeps its id and progress.

For a new Track, start Lesson writing after its full roadmap and Track Sources are visible. Use the scoped `get_guide` authoring list to pick one or two empty Topics per pass. In `create_lesson` and `list_lessons`, `id` identifies the parent Topic. In `get_lesson`, `update_lesson`, the Block Tools, `mark_lesson_read` and `record_quiz_result`, either `id` or `lessonId` identifies the Lesson itself.

1. **Choose a question.** Pick a question from the learner’s project or domain that they can test in the Track’s technology and their preferred language. Teach one concept per Lesson. Aim for 5–10 minutes, 2–4 Quiz questions, and 2–4 Lessons in the Topic. Keep a Lesson within 12 Blocks, 6000 characters of text and 3 Code Blocks. The schema still accepts up to 200 Blocks. Before writing the Lesson, use your own web and repository tools to verify the behavior against a current primary source. Record its version or date and the passage, test or implementation that supports the answer.
2. **Show first, explain second.** Open with a minimal runnable or traceable example. Use about 5–10 lines in a `code` Block or a concrete scenario. Show the example before asking for a prediction in a `quiz`. For an unscored reflection, put a short prompt in the `theory` Block that sets up the question. Keep the answer out of the framing, code comments and optional code `explanation`.
3. **Teach one idea per `theory` Block.** Trace the answer step by step in a later `theory` Block. Show what changed and explain why in your own words. A typical explanation takes 60–100 words in one or two short paragraphs. Avoid one-line stubs that just pad the outline. Give each new mechanism its own Block. Alternate explanation with code and quick checks.
4. **Use words the learner can follow.** Explain jargon in plain language on first use. For example, “React can group several state updates together. This is called batching.” If a term needs a later Block or Topic, introduce it there. Write like a colleague at a whiteboard. Use short, direct sentences. Cut academic filler, stock introductions and strings of em dashes.
5. **Make the caveat tangible.** Include a substantive Callout Block (`production`, `gotcha` or `tip`). Reserve it for a tip, gotcha, production caveat or takeaway. Name the non-obvious condition and, where relevant, how to detect or address it. Cut filler Callouts. Never put prediction questions, Quiz prompts or Exercise prompts in a Callout.
6. **Make citations clickable.** Cite the verified primary source in a Link Block or Video Block with its version or date and what to inspect. For an inline citation, label the Markdown link with the publisher and page title. Move background reading to Track Sources. Remove unlinked parenthetical titles.
7. **Test understanding.** Use a Quiz to apply the idea or diagnose a failure, or a transfer Exercise that changes a constraint and asks for a prediction, fix or trace. Give feedback that explains the decisive condition. For coding Exercises, prefer explicit `starterCode` and `language`. With a separate starter, prompt fences stay visible as examples. Omit `starterCode` to lift the first fenced example into the editor. Omit `language` to infer it from the fence or starter.
8. **Check the saved Lesson.** When replacing Blocks, retain the content and stable IDs the learner still needs. Both writes return the saved Lesson’s `url`. If `warnings` is present, inspect the named field for tags in prose, broken backticks, or a Lesson over the recommended Block count, text length or Code Block count. A size warning does not block the save. Put literal tags in code and use longer backtick delimiters around code containing backticks. Read the Lesson back with `get_lesson`. Check the order as well as the mechanism, example, substantive Callout, dated or versioned primary citation, and Quiz or Exercise. To correct one Block, call `update_lesson_block` with its `id` instead of sending the whole Lesson again. To change several Blocks, call `edit_lesson_blocks` once.

## Good vs Bad Lesson opening

**Bad** (`theory`) “As an experienced developer, you’ll recall that primitive assignment, binding reassignment and snapshot semantics explain why the first log prints 2.”

**Good** (`code`)

```js
// Save a player's score, then add a point.
let score = 2;
const before = score;
score += 1;
console.log(before);
console.log(score);
```

- `quiz` “Which two numbers will you see, in order?” Choose “2 then 3” or “3 then 3”.
- `theory` “The first log prints 2. When you saved `before`, `score` held the number 2. Adding a point changed only `score`, so the second log prints 3.”

For the complete [browser tasks Lesson](references/browser-tasks.md), call `resources/read` with URI `startodel://guide/references/browser-tasks`. Its Link Block names the standard and points to the exact steps to trace.

## Comparisons and diagrams

Use a Code Block for one example. Use a Comparison Block when the change between two versions teaches the point. Keep the surrounding lines that locate the change. Choose `before-after` for a refactor and `bad-good` for a mistake and its correction. Use `text` for prose. Each version can contain up to 200 lines and 12,000 characters. Use the optional explanation to say what the change accomplishes.

Use a Diagram Block when a learner needs to trace a lifecycle, follow a request or understand which parts communicate. Keep the Mermaid source small enough to follow in one reading. Use plain labels and omit configuration directives and frontmatter. Always supply a title and a caption that explains the relationships in words. For example, a diagram titled “Job delivery” might use `flowchart LR; Queue --> Worker` with the caption “The worker takes each job from the queue and runs it.”

## Block checklist

1. Give each Block a `type`. You may omit `id`; the write assigns one. Send an existing `id` back to keep it. An `id` is 1–64 letters, digits, underscores or hyphens and is unique in the Lesson. The schema accepts up to 200 ordered Blocks per Lesson. `get_lesson` returns every Block `id`.
2. Help learners scan the sticky Lesson contents sidebar. Set a short, descriptive `title` on major Theory, Callout and Exercise Blocks. Use the filename for a Code Block when it fits, for example `timers.cjs`. These titles are optional and accept up to 120 characters. Without one, the sidebar falls back to a short phrase from the body. For code it uses the code explanation, then the first line of code.
3. Give each Link and Video a title naming the resource. A Quiz can take an optional `title` of up to 120 characters, but its sidebar entry always shows the question count and ignores that `title`.

| Type         | Required content                                                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theory`     | `markdown`                                                                                                                                                     |
| `code`       | `language` and `code`, optionally `explanation`                                                                                                                |
| `comparison` | `before`, `after`, `language` and `labels`, optionally a short `explanation`                                                                                   |
| `diagram`    | `title` (120 characters), `caption` (1,000 characters) and Mermaid `source` (4,000 characters maximum)                                                         |
| `callout`    | `markdown` and `variant` (`gotcha`, `production` or `tip`)                                                                                                     |
| `link`       | `title` and HTTP(S) `url`, optionally `note`                                                                                                                   |
| `video`      | `title` and a YouTube video `url`, optionally `note`                                                                                                           |
| `quiz`       | 1–10 `questions`, each with a `prompt`, 2–6 nonempty `options` and a zero-based `correctIndex` into those options. Each question may include an `explanation`. |
| `exercise`   | `prompt` and `solution`, optionally `hints`, `starterCode` and `language`                                                                                      |

## Edit one Block

Read the Lesson with `get_lesson` and use the Block `id`.

- `update_lesson_block` replaces that Block and keeps its `id`. Quiz Attempts for that id still apply. Omit `id` on the replacement, or send the same `blockId`. Lesson Progress, the read time for the whole Lesson, stays.
- `insert_lesson_block` adds one Block. Pass `afterBlockId` to place it after that Block, or omit `afterBlockId` to insert it at the start. Omit `id` to assign one. A supplied `id` must be unique in the Lesson.
- `delete_lesson_block` removes one Block. Lesson Progress stays. Quiz Attempts for that `blockId` remain stored. A deleted Quiz no longer counts toward Mastery, and Mastery is not lowered.
- `move_lesson_block` reorders one Block. Pass `afterBlockId`, or omit it to move the Block to the start. The `id` and content stay the same, so Quiz Attempts still apply.

These Tools validate a Block with the same schema as `update_lesson`. Every other Block keeps its order and content. A missing Lesson, a Lesson owned by someone else, and a missing `blockId` all return the same not-found error.

## Edit several Blocks

Prefer `edit_lesson_blocks` when more than one Block in a Lesson changes. Pass `lessonId` and `ops`, at most 50. Each op has `op` of `update`, `insert`, `delete` or `move` and the same fields as the matching single-Block Tool. Omit `afterBlockId` to insert or move at the start. Ops run in order. The call checks every op before it writes. If one fails, the Lesson is unchanged and the error names the zero-based index, such as `Op 1`. The result is the Lesson with Block ids and the same warnings as `update_lesson`. One Block still uses the single-Block Tools. Replacing every Block still uses `update_lesson`.

## Order Lessons in a Topic

`list_lessons` returns each Lesson in teaching order with its zero-based `position`.

`create_lesson` appends when `afterLessonId` is omitted or `null`. `null` does not mean the first position. Pass `afterLessonId` of a Lesson in the same Topic to insert the new Lesson immediately after it. A missing id writes nothing.

`move_lesson` reorders one Lesson inside its Topic. Pass `afterLessonId`, or omit it to move the Lesson to the start, as `move_lesson_block` does with `afterBlockId`. Do not pass `null`. Moving a Lesson after itself leaves the order unchanged. The Lesson id, Blocks, Lesson Progress and Quiz Attempts stay. To place a new Lesson first, append it and call `move_lesson` with `afterLessonId` omitted. Split a Lesson by creating the new part and moving it, instead of deleting and recreating the original.

# Rules for external agents

Call `get_guide` on connection and after each learning step. Use the returned Next Step and its reason to pick the workflow.

1. **Personalize first.** Use `get_profile` to combine the Onboarding Questionnaire with what you already know about the learner’s stack, experience, current project and preferred language. Choose the starting Topic, depth, pace and prerequisites. Move quickly through prerequisites they can already demonstrate. Draw examples or a concrete analogy from their project or domain, and ask the first question in their preferred language. If uncertain, confirm the choice with the learner.
2. **Teach the requested technology.** If the learner asks to start from scratch, teach its foundations even if they know another framework. Leave out another framework’s code, terminology and side-by-side comparisons unless the learner explicitly asks for a comparison in this conversation. For a React Track, write the project example in React even if the Profile lists Vue. In every Lesson, explain jargon in plain language on first use or introduce it in a later Block.
3. **Size the Lesson to one concept.** Teach one concept per Lesson, about 5–10 minutes, with 2–4 Quiz questions. Give a Topic 2–4 Lessons. `check_track` warns when a Topic has fewer or more Lessons than that range, and that warning does not block publishing. A Topic with no Lessons is an error and does not also warn. Recommended maximums are 12 Blocks, 6000 characters of text and 3 Code Blocks. `create_lesson` and `update_lesson` warn when a Lesson exceeds a maximum and still save it. Teach one idea per `theory` Block. Avoid one-line stubs and filler Callouts.
4. **Record evidence.** Use the learner’s own answer. For free text, a strong Verdict means the answer addresses the prompt accurately, partial identifies a sound idea missing a material condition, and weak identifies faulty reasoning or an inability to apply the idea. Set Mastery 3 only with evidence that the learner explains the mechanism, or 4 with a trace of the internals. Save the specific evidence with `set_mastery`.
5. **Protect the Owner.** The MCP Token selects the Owner. Never pass User or Owner IDs to a Tool. Keep credentials out of prompts and learning records. If a token is lost, direct the learner to revoke it in Settings. Before a large rewrite, identify all affected Tracks and get the learner’s agreement. Preserve Topic Slugs and Block IDs across edits.
6. **Publish by request.** Tracks start private. Use `set_track_visibility` only when the learner explicitly requests that visibility change in this conversation. Before making a Track public, call `check_track`. Publishing is blocked while any issue is an error. Warnings do not block. Fix every error first. Publishing requires current Terms Acceptance in the app. If missing, direct the learner to the Track to accept the Publishing rules and Terms of Use. A Public Track shares Track Sources, member Topics and Lessons. Its public Lesson preview hides Quiz answers and Exercise solutions. A Fork starts private with working practice. Check the resulting visibility against the request.
