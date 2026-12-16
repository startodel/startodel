# Subject-neutral Track audit

**Scope:** [#405](https://github.com/startodel/startodel/issues/405#issuecomment-7766999020), audit only. References below are pinned to main at [`7921d51789c8`](https://github.com/startodel/startodel/commit/7921d51789c88acf29c0f61ea16cf0c0b90de862), after #431 retired in-Lesson Exercises. Do not repair retired Lesson Exercise paths as part of this work.

**Bottom line:** The Track and Lesson models do not require a programming subject. The largest gaps are the default instructions agents receive and validator hints that suggest code even when a Quiz needs only textual context. Code Blocks, runnable examples and executable Exercises should remain available without becoming prerequisites.

Severity denotes impact on non-code Tracks: **high** changes the default agent workflow or prevents a particular kind of task; **medium** is misleading advice, evidence or scope; **low** is wording or a niche/example surface. “Observed” refers to the walkthrough below; other entries describe verified source behavior rather than claiming that an agent or browser took that path.

## Model, Blocks and validation

**B01 · medium · fixed in [#433](https://github.com/startodel/startodel/issues/433).** Any preceding Comparison sets `followsExample`, even when `language: "text"`. A standalone history Quiz gets the same `quiz_question_needs_code` warning and `questions[i].code` patch path as a programming Quiz.

Location: [packages/core/src/track-check.ts:1234–1251](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L1234-L1251), [packages/core/src/track-check.ts:416–439](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L416-L439), [packages/core/src/track-check.ts:710–717](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L710-L717).

Proposed fix: `make optional`. Restrict the code-snippet inference to code-bearing examples. Keep a separate subject-neutral context warning for prose, and let a self-contained question follow a text Comparison.

**B02 · medium · fixed in [#433](https://github.com/startodel/startodel/issues/433).** References such as ‘this example’, ‘the following’ and ‘above’ (and Russian counterparts) can suggest code even with no Code or Comparison anywhere in the Lesson. Observed in a Theory-plus-Quiz museum label fixture.

Location: [packages/core/src/track-check.ts:349–357](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L349-L357), [packages/core/src/track-check.ts:416–439](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L416-L439).

Proposed fix: `reword`. When only a textual reference was matched, ask the author to restate the necessary context in the prompt rather than attach a code snippet.

**B03 · low.** Identifier matching parses actual JavaScript/TypeScript examples, including JSX/TSX; this branch does not demand such examples in every Lesson.

Location: [packages/core/src/track-check.ts:359–413](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L359-L413), [packages/core/src/track-check.ts:1237–1251](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L1237-L1251).

Proposed fix: `leave as is`. Retain programming-specific detection for authored code. Keep it separate from contextual wording (B01–02).

**B04 · medium · fixed in [#433](https://github.com/startodel/startodel/issues/433).** The ‘remove local directions; use Run in the Code Block’ warning scans Theory without requiring any Code Block. ‘Copy this example’ and similar wording can apply to a textual or handwritten exercise. Observed on ‘Copy this example into a notebook’ in the same fixture.

Location: [packages/core/src/lesson-quality.ts:30–40](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/lesson-quality.ts#L30-L40), [packages/core/src/lesson-quality.ts:97–113](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/lesson-quality.ts#L97-L113), [packages/core/src/lesson-quality.ts:190–200](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/lesson-quality.ts#L190-L200).

Proposed fix: `make optional`. Scope the directive to an associated supported code example or unambiguous programming directions; preserve non-code activity directions. Pin a prose-only regression fixture.

**B05 · medium · fixed in [#440](https://github.com/startodel/startodel/issues/440).** Quiz and teaching vocabulary treat Markdown inline spans through a JavaScript parser without a Track subject or language signal. This can hide or reclassify notation or labels treated as code even in non-code content.

Location: [packages/core/src/quiz-terms.ts:47–101](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/quiz-terms.ts#L47-L101), [packages/core/src/quiz-terms.ts:104–119](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/quiz-terms.ts#L104-L119), [packages/core/src/quiz-terms.ts:207–237](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/quiz-terms.ts#L207-L237).

Proposed fix: `make optional`. Use JavaScript-aware filtering only for actual JS/TS snippets or explicitly code-marked context; otherwise analyze inline span text as subject vocabulary. Do not relax the ordinary prose coverage check.

**B06 · low · fixed in [#440](https://github.com/startodel/startodel/issues/440).** Topic coverage prefers a Diagram Block (Mermaid) and Track coverage wants a Link Block. A prose process or cited primary source in Track Sources alone does not satisfy these advisories. This is format pressure, not a demand to teach code.

Location: [packages/core/src/track-check.ts:1415–1449](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L1415-L1449), [packages/core/src/content.ts:749–766](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L749-L766), [docs/agent-guide/07-lessons-and-blocks.md:46–46](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L46).

Proposed fix: `make optional`. Let a suitable worked text/visual example and a cited source satisfy the pedagogical intent where a diagram or separate Link Block would not help.

**B07 · low.** Study time adds a minute for code, a Comparison or each Quiz question; prose/Diagram is measured as reading. A short primary-source reasoning activity without those forms can be underestimated.

Location: [packages/core/src/lesson-effort.ts:18–56](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/lesson-effort.ts#L18-L56), [packages/core/src/track-check.ts:1319–1333](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L1319-L1333).

Proposed fix: `leave as is`. Keep the warning advisory for this audit. Its message already says ‘worked example or practice’, not code; change the estimate separately only with evidence from non-code task timing.

**B08 · high.** `write`/ `fix` mean program-editing tasks with executable Checks; `predict` needs a visible Node/Python program. A new essay, document correction or discussion prediction cannot use those kinds as ordinary-language synonyms. Existing `explain` is text-plus-rubric, with no executable requirement.

Location: [packages/core/src/content.ts:398–414](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L398-L414), [packages/core/src/content.ts:452–469](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L452-L469), [packages/core/src/content.ts:565–575](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L565-L575), [packages/db/src/exercises.ts:112–140](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/db/src/exercises.ts#L112-L140).

Proposed fix: `leave as is`. Use `explain` for current free-text practice and prose/Quiz for a qualitative prediction. Document that distinction at selection time; add another task kind only with a separate product decision.

**B08: resolved in [ADR 0060](../adr/0060-non-code-exercise-steps.md).** The `answer` Step is implemented in [#448](https://github.com/startodel/startodel/issues/448). The `order` Step is implemented in [#450](https://github.com/startodel/startodel/issues/450) for sequences with one correct order. Keep using `explain` for written reasoning.

**B09 · low.** Quiz snippets and runnable Code Blocks are explicitly optional. Runtime, output and Code Notes requirements attach to the chosen code feature only. `prediction_in_prose` needs an adjacent code example.

Location: [packages/core/src/content.ts:184–203](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L184-L203), [packages/core/src/content.ts:218–233](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L218-L233), [packages/core/src/content.ts:645–705](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L645-L705), [packages/core/src/lesson-quality.ts:139–184](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/lesson-quality.ts#L139-L184), [packages/core/src/lesson-quality.ts:217–244](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/lesson-quality.ts#L217-L244).

Proposed fix: `leave as is`. Preserve the opt-in code experience and naming. No need for dummy programs, fake tests, or an ‘is programming’ switch to permit other Blocks.

**B10 · low.** Track Sources offer GitHub repository as an optional distinguished slot, with a neutral optional `docs` list of HTTP(S) URLs (including scholarly sources).

Location: [packages/core/src/content.ts:38–55](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L38-L55), [apps/web/app/components/ui/TrackSources.vue:4–8](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/TrackSources.vue#L4-L8).

Proposed fix: `leave as is`. Keep the repository optimization; teach authors to use `docs` for any source, without inventing a repository.

**B11 · medium · fixed in [#438](https://github.com/startodel/startodel/issues/438).** Legacy questionnaire data calls interests a stack and maps developer-grade/years fields into a global level hint. The first-Track prompt can use the stack when there is no explicit goal. The questionnaire itself is retired, not a signup gate.

Verified in #440: the first-Track prompt reads only goals, the guide gates software hints on programming context, and the questionnaire schema only preserves compatible Profile data.

Location: [packages/core/src/content.ts:58–66](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L58-L66), [apps/web/server/mcp/guide.ts:39–52](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.ts#L39-L52), [apps/web/server/mcp/guide.ts:257–287](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.ts#L257-L287), [apps/web/app/composables/useFirstTrackPrompt.ts:5–10](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/composables/useFirstTrackPrompt.ts#L5-L10), [apps/web/server/lib/next-step.ts:17–26](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/lib/next-step.ts#L17-L26).

Proposed fix: `make optional`. Prioritize explicit subject and relevant prior knowledge. Treat legacy stack and grade as optional software context, not subject proficiency. Keep the compatible Profile shape.

**B12 · low.** `checkWriteExercise` only warns when explicitly requested and the Topic already unlocks Exercises but has no `write` task. ‘Writing practice’ can be mistaken for an essay requirement.

Location: [packages/core/src/track-check.ts:1392–1413](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/track-check.ts#L1392-L1413), [apps/web/server/mcp/catalog.ts:281–289](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/catalog.ts#L281-L289).

Proposed fix: `leave as is`. Do not run the optional check for general Track quality. It is a deliberate author opt-in for code-writing coverage; clarify that at the guidance site (M05).

**B13 · low.** Migrated `predict` and `write` can accept free text, but `migration: "legacy"` is a storage mark from ADR 0058, not a way to author new kinds or bypass executable Checks.

Location: [packages/core/src/content.ts:582–613](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L582-L613), [packages/db/src/track-exercise-practice.ts:320–357](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/db/src/track-exercise-practice.ts#L320-L357), [docs/agent-guide/07-lessons-and-blocks.md:265–271](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L265-L271).

Proposed fix: `leave as is`. Keep the conversion compatibility path distinct from new non-code authoring.

**B14 · low.** Comparison and Diagram are often demonstrated with source text or Mermaid. A plain Comparison already uses `language: "text"`, a Diagram encodes a relationship, and neither requires the Runner.

Location: [packages/core/src/content.ts:735–769](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L735-L769), [apps/web/app/components/ui/LessonComparison.vue:1–16](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/LessonComparison.vue#L1-L16), [apps/web/app/components/ui/LessonDiagram.vue:1–23](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/LessonDiagram.vue#L1-L23), [docs/agent-guide/07-lessons-and-blocks.md:143–147](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L143-L147).

Proposed fix: `leave as is`. Keep typed structure; demonstrate a non-code source comparison or diagram in the generic guide.

**B15 · low · fixed in [#440](https://github.com/startodel/startodel/issues/440).** A prose Comparison can only choose ‘before/after’ or ‘bad/good’; the browser represents its two texts as removed/added lines (observed). That is useful for revising a passage, but makes parallel historical evidence look like a patch rather than two equal sources.

Location: [packages/core/src/content.ts:735–748](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L735-L748), [apps/web/app/components/ui/LessonDiff.vue:65–89](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/LessonDiff.vue#L65-L89), [apps/web/app/components/ui/LessonDiff.vue:142–149](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/LessonDiff.vue#L142-L149), [apps/web/i18n/locales/en.json:989–1001](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L989-L1001), [apps/web/i18n/locales/ru.json:989–1001](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L989-L1001).

Proposed fix: `make optional`. Allow a neutral paired layout and author titles for sides when text is compared; retain the diff when comparing revisions or snippets. For now, teach authors to use Theory/Diagram for parallel evidence.

## MCP authoring and validation

[#435](https://github.com/startodel/startodel/issues/435) changes guide sources and generated copies only. The findings below describe the pinned snapshot. Tool descriptions in `tools/list` come from TypeScript, not the guide build. They and the section routing are left as is to keep this change within the guide-only scope.

**M01 · high · fixed in [#438](https://github.com/startodel/startodel/issues/438).** `create_lesson`'s compact teaching contract leads with the smallest example's `prediction` and Code Notes. Create/update and Block-edit blurbs disproportionately illustrate code and run behavior, although the schema accepts a prose Lesson.

Location: [apps/web/server/mcp/catalog.ts:423–426](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/catalog.ts#L423-L426), [apps/web/server/mcp/catalog.ts:519–524](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/catalog.ts#L519-L524), [apps/web/server/mcp/lesson-blocks.ts:41–49](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/lesson-blocks.ts#L41-L49), [apps/web/server/mcp/lesson-blocks.ts:163–168](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/lesson-blocks.ts#L163-L168).

The Lesson and Block Tool descriptions now ask for evidence before discussing programming. Output Prediction, snippets and Code Notes apply to programs only.

**M02 · high · fixed in [#435](https://github.com/startodel/startodel/issues/435).** MCP initialization's general instructions are the first paragraph of the platform guide, including a runnable Prediction and Code Notes as the generic contract. This reaches the agent even before `read_guide`.

Location: [apps/web/server/mcp/guide.ts:40](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.ts#L40), [apps/web/server/mcp/tools.ts:53](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/tools.ts#L53), [docs/agent-guide/01-platform.md:9](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/01-platform.md#L9).

The first platform paragraph now sets a general Lesson contract for MCP initialization. A runnable example is conditional on the subject.

**M03 · medium · fixed in [#438](https://github.com/startodel/startodel/issues/438).** First-track and author-check routing select the ‘technology’ chapter; the first-track response also recommends the repository chapter generically. The visible ‘Design and verify a Track’ heading is neutral but its body is not. No subject selector is required.

Location: [apps/web/server/lib/next-step.ts:17–26](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/lib/next-step.ts#L17-L26), [apps/web/server/mcp/guide.ts:78–92](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.ts#L78-L92), [apps/web/server/mcp/guide.ts:213–228](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.ts#L213-L228), [apps/web/server/mcp/guide.ts:266–271](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.ts#L266-L271).

A first Track starts at `first-steps` unless the learner names software in their goals. The repository chapter is offered for a repository or a named technology, not for a Profile stack. Author checks point to the general rules by default. The “Design and verify a Track” chapter keeps its stable resource id.

**M04 · medium · fixed in [#438](https://github.com/startodel/startodel/issues/438).** `get_profile` says to teach in the requested ‘technology’ and suggests project examples; the general `learnerContext` reuses legacy software signals (B11).

Location: [apps/web/server/mcp/tools.ts:59–63](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/tools.ts#L59-L63), [apps/web/server/mcp/guide.ts:257–287](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.ts#L257-L287).

The Profile is unchanged. The guide now returns stack, experience, years and level hint only for programming. A repository of source material alone is not evidence of programming. The selected or current Track takes precedence over previous goals. Neither the Next Step nor the dashboard substitutes the stack for a learning goal.

**M05 · medium · fixed in [#438](https://github.com/startodel/startodel/issues/438).** General Track-check documentation tells agents to call `validate_exercise` separately ‘for Runner findings on each Track Exercise’, lists code-only signals alongside ordinary coverage, and calls the optional write check ‘write exercise’. Output evaluation itself only runs when a qualifying Code Block exists.

Location: [apps/web/server/mcp/catalog.ts:278–291](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/catalog.ts#L278-L291), [apps/web/server/mcp/lesson-blocks.ts:44–49](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/lesson-blocks.ts#L44-L49), [apps/web/server/mcp/expected-output.ts:27–54](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/expected-output.ts#L27-L54).

The `check_track` description now distinguishes general checks, optional code-writing coverage and Runner findings for executable Steps only.

**M06 · medium · fixed in [#438](https://github.com/startodel/startodel/issues/438).** `validate_exercise`'s prose concentrates on unfinished starters, passing Checks and Runner diagnostics. Code task contracts are correct, but the live description omits the `explain` no-run path that the dispatcher implements. Tool Help and the errors steer ‘predict’ to stdout, not historical reasoning.

Location: [apps/web/server/mcp/validate-exercise.ts:218–259](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/validate-exercise.ts#L218-L259), [apps/web/server/mcp/track-exercises.ts:12–23](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/track-exercises.ts#L12-L23), [apps/web/server/mcp/exercises.ts:58–97](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/exercises.ts#L58-L97).

Exercise Tools now describe `explain` as a written answer with a rubric and no execution. `predict` remains a prediction of program output.

**M07 · low.** Code in `get_lesson`'s field list and optional `QuizCode` metadata is descriptive; `record_quiz_result` needs only choices in question order, not a program.

Location: [apps/web/server/mcp/catalog.ts:542–552](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/catalog.ts#L542-L552), [packages/core/src/content.ts:184–203](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L184-L203), [apps/web/server/mcp/practice.ts:95–109](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/practice.ts#L95-L109).

Proposed fix: `leave as is`. Retain precise field names for agents working with code. Do not equate feature discovery with a Track requirement.

**M08 · low.** Expected Output validation, file maps, runtime choice, Hidden Tests and Runner failure diagnostics specifically address executable content.

Location: [apps/web/server/mcp/expected-output.ts:27–57](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/expected-output.ts#L27-L57), [apps/web/server/mcp/validate-exercise.ts:139–215](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/validate-exercise.ts#L139-L215), [apps/web/server/mcp/exercises.ts:52–98](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/exercises.ts#L52-L98).

Proposed fix: `leave as is`. Preserve their safety, limits, and tool-specific contracts. They should not be required readings for every author.

**M09 · medium · fixed in [#438](https://github.com/startodel/startodel/issues/438).** `create_track` describes ‘versioned’ references as a GitHub repo plus documentation links, not dated primary evidence, editions, or artifacts. The repo is not required and the URL list accepts other HTTP(S) sources.

Location: [apps/web/server/mcp/tools.ts:145–153](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/tools.ts#L145-L153), [apps/web/server/mcp/tools.ts:163–180](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/tools.ts#L163-L180), [packages/core/src/content.ts:38–55](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/core/src/content.ts#L38-L55).

Both Track creation and editing describe `sources.docs` for readings, primary sources, editions or documentation and reserve `sources.repo` for a relevant GitHub repository.

## Agent guide

**Personalization · fixed in [#435](https://github.com/startodel/startodel/issues/435).** [Rule 1](../agent-guide/10-rules.md#rules-for-external-agents) now asks for the learner’s goal, background in the subject and language. Never require a software stack or current project.

**ADR clarification for #435.** The programming examples in [ADR 0008](../adr/0008-lesson-blocks.md#amendment--lesson-authoring-contract) and [ADR 0012](../adr/0012-agent-guidance-from-markdown.md#amendment--teaching-workflows-and-disclosed-references) describe one application of the Lesson contract. The general workflow uses a worked example, an explanation and a primary source appropriate to the subject. Prior questionnaire answers are optional. [ADR 0054](../adr/0054-runnable-and-annotated-code-blocks.md) applies to Code Blocks. Practice is optional ([ADR 0055](../adr/0055-optional-exercise-practice.md)) and belongs to the Track ([ADR 0056](../adr/0056-track-exercises.md)).

**G01 · high · fixed in [#435](https://github.com/startodel/startodel/issues/435).** The README offers a technology/comparison or repository workflow. Generic planning presumes a current release, release notes, maintainers, reproducible behavior, project mechanisms and sometimes a major version by default.

Location: [docs/agent-guide/README.md:18–18](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/README.md#L18), [docs/agent-guide/05-build-track-technology.md:2–5](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/05-build-track-technology.md#L2-L5), [docs/agent-guide/05-build-track-technology.md:14–19](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/05-build-track-technology.md#L14-L19).

The general workflow starts with a goal, asks for subject-appropriate evidence and offers historical and software examples.

**G02 · high · fixed in [#435](https://github.com/startodel/startodel/issues/435).** The shared lesson and rules describe Prediction, smallest example and trace through runnable Code Blocks and line notes; the practical tip is framed as a command, debugging trick or habit. ‘Teach the requested technology’ is the general rule.

Location: [docs/agent-guide/07-lessons-and-blocks.md:15–26](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L15-L26), [docs/agent-guide/05-build-track-technology.md:21–22](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/05-build-track-technology.md#L21-L22), [docs/agent-guide/10-rules.md:14–17](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/10-rules.md#L14-L17).

The shared contract traces a worked example to its evidence. Code Notes, output Predictions and the Runner apply to programming examples only.

**G03 · medium · fixed in [#435](https://github.com/startodel/startodel/issues/435).** Planning and self-review ask for a project or domain question testable in the Track's technology, use a passage/test/implementation to verify it, find a line that explains the result, and frame audience extensions around ‘production’ and ‘internals’.

Location: [docs/agent-guide/07-lessons-and-blocks.md:38–56](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L38-L56), [docs/agent-guide/10-rules.md:17–17](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/10-rules.md#L17).

Planning and review now check prior knowledge, source provenance and the reasoning behind an answer.

**G04 · medium · fixed in [#435](https://github.com/startodel/startodel/issues/435).** Framing and retrieval presume a project, a Track technology or a runnable demonstration. Conditional Code instructions in the same paragraph are fine, but the entry sentence does not name a non-programming context.

Location: [docs/agent-guide/03-user-workflow.md:11–12](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/03-user-workflow.md#L11-L12), [docs/agent-guide/04-agent-workflow.md:12–12](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/04-agent-workflow.md#L12), [docs/agent-guide/09-review-loop.md:17–17](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/09-review-loop.md#L17).

The study and retrieval workflows use a learner question, a changed premise and an example from the subject.

**G05 · medium · fixed in [#435](https://github.com/startodel/startodel/issues/435).** Generic author review foregrounds running code, trace, test expectations and a visible test. The Code subsection is legitimate but practice should not imply every task has executable criteria.

Location: [docs/agent-guide/11-content-audit.md:13–15](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/11-content-audit.md#L13-L15), [docs/agent-guide/11-content-audit.md:26–26](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/11-content-audit.md#L26), [docs/agent-guide/references/editorial-standard.md:122–128](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/references/editorial-standard.md#L122-L128).

The audit checks evidence and written answers against a rubric, reserving execution checks for programs.

**G06 · medium · fixed in [#435](https://github.com/startodel/startodel/issues/435).** The examples explicitly say Node.js/JavaScript, but all the entry-level general role models are programming examples. Even the editorial standard's optional task illustrates tests, not a text rubric.

Location: [docs/agent-guide/references/editorial-standard.md:3–3](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/references/editorial-standard.md#L3), [docs/agent-guide/references/editorial-standard.md:15–78](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/references/editorial-standard.md#L15-L78), [docs/agent-guide/references/roadmap-skeleton.md:7–31](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/references/roadmap-skeleton.md#L7-L31), [docs/agent-guide/references/reference-topic.md:8–36](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/references/reference-topic.md#L8-L36), [docs/agent-guide/07-lessons-and-blocks.md:58–67](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L58-L67).

The roadmap, reference Topic, editorial standard and practice checklist now include historical evidence and written reasoning alongside programming.

**G07 · low.** Editor/runtime docs, authored `write`/ `fix`/ `predict` recipes and the actual repository workflow are already specialized. `validate_exercise` explicitly describes `explain` as structure/rubric only in the detailed chapter.

Location: [docs/agent-guide/07-lessons-and-blocks.md:69–141](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L69-L141), [docs/agent-guide/07-lessons-and-blocks.md:207–255](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L207-L255), [docs/agent-guide/references/exercise-quality.md:7–17](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/references/exercise-quality.md#L7-L17), [docs/agent-guide/06-build-track-from-repo.md:10–20](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/06-build-track-from-repo.md#L10-L20).

Proposed fix: `leave as is`. Preserve these sections and keep them discoverable as choices. Keep the worked examples that are expressly about Node, Python or browser behavior.

**G08 · low.** Onboarding is optional and allows a ready-made Track; GrillSession prompts, feedback and Verdicts work with general recall, application and transfer. MCP setup commands are technical even when the subject is not.

Location: [docs/agent-guide/02-first-steps.md:10–14](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/02-first-steps.md#L10-L14), [docs/agent-guide/08-grill-session.md:10–17](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/08-grill-session.md#L10-L17).

Proposed fix: `leave as is`. Retain accurate connection and assessment instructions. Generalize the launch material (G01), not working setup details.

**G09 · low · fixed in [#435](https://github.com/startodel/startodel/issues/435).** Default glossary, Quiz and Translation examples rely on programming identifiers (`child`, `queueMicrotask`, snippets, literal code). General terminology and translation constraints do not require them.

Location: [docs/agent-guide/07-lessons-and-blocks.md:30–36](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L30-L36), [docs/agent-guide/07-lessons-and-blocks.md:160–177](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L160-L177), [docs/agent-guide/07-lessons-and-blocks.md:273–281](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/07-lessons-and-blocks.md#L273-L281).

The glossary, Quiz and Translation guidance give ordinary-language examples and scope code-specific requirements to programming.

## Bilingual UI and copy

**U01 · medium · fixed in [#444](https://github.com/startodel/startodel/issues/444).** The ‘variety’ verdict praises course quality based on code and tells agents to put code, a Quiz and an Exercise in every Lesson. In Russian, ‘тест’ can also be confused with executable tests. The checked consumer is the planned Agent Fit showcase, not a live constraint.

Location: [apps/web/i18n/locales/en.json:1271–1275](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L1271-L1275), [apps/web/i18n/locales/ru.json:1271–1275](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L1271-L1275), [apps/web/app/components/ui/AgentFit.vue:58–63](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/AgentFit.vue#L58-L63), [apps/web/app/components/showcase/planned/Agent.vue:5–26](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/showcase/planned/Agent.vue#L5-L26).

Proposed fix: `reword`. Before the component ships, rate diversity by worked example, evidence and proportionate practice, with no fixed code quota.

**U02 · low · fixed in [#444](https://github.com/startodel/startodel/issues/444).** ‘Learn a new technology’ / ‘Освоить новую технологию’ is a translated goal on the prompt path for people who have that legacy value, alongside interview/work goals. Not a current mandatory onboarding choice.

Location: [apps/web/i18n/locales/en.json:798–802](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L798-L802), [apps/web/i18n/locales/ru.json:798–802](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L798-L802), [apps/web/app/composables/useGoalLabels.ts:4–10](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/composables/useGoalLabels.ts#L4-L10), [apps/web/app/composables/useFirstTrackPrompt.ts:5–10](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/composables/useFirstTrackPrompt.ts#L5-L10).

Proposed fix: `reword`. Keep the stored enum/string compatible, but use subject-neutral presentation for generic learning goals; label explicitly software-specific choices as such.

**U03 · medium · fixed in [#444](https://github.com/startodel/startodel/issues/444).** The creator Story describes the platform as ‘for developers and teams’, a task in your own code, and developer onboarding. These are valid origin stories, but the positioning can sound like an eligibility rule.

Location: [apps/web/i18n/locales/en.json:202–228](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L202-L228), [apps/web/i18n/locales/ru.json:202–228](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L202-L228), [apps/web/app/components/ui/story/StoryProblem.vue:8–19](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/story/StoryProblem.vue#L8-L19).

Proposed fix: `reword`. Retain the first-person history and its concrete developer example. Distinguish that example from what a Track can cover now.

**U04 · low.** Story's release process, first customer hypothesis, stack prompt and technology demonstrations are purpose-built to show how the author built or uses Startodel.

Location: [apps/web/i18n/locales/en.json:232–292](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L232-L292), [apps/web/i18n/locales/ru.json:232–292](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L232-L292), [apps/web/i18n/locales/en.json:299–329](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L299-L329), [apps/web/i18n/locales/ru.json:299–329](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L299-L329).

Proposed fix: `leave as is`. Keep evidence about the creator and the optional developer demonstration accurate. Do not use the six-stack demo as the default instructional surface.

**U05 · low · fixed in [#444](https://github.com/startodel/startodel/issues/444).** The invalid Quiz text message always ends by telling the author where to move code snippets, even if they only entered a multi-line history prompt.

Location: [apps/web/i18n/locales/en.json:919–919](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L919), [apps/web/i18n/locales/ru.json:919–919](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L919), [apps/web/shared/publish-issue.ts:37–56](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/shared/publish-issue.ts#L37-L56).

Proposed fix: `reword`. Keep the one-line formatting requirement and qualify the snippet instruction with ‘if the question includes code’.

**U06 · low · fixed in [#444](https://github.com/startodel/startodel/issues/444).** The folder-export hint presents a repository as the natural home for one file per Lesson. The layout is useful for source reading groups or archives too.

Location: [apps/web/i18n/locales/en.json:1146–1148](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L1146-L1148), [apps/web/i18n/locales/ru.json:1146–1148](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L1146-L1148), [apps/web/app/components/ui/TrackExport.vue:19–22](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/TrackExport.vue#L19-L22).

Proposed fix: `reword`. Describe the one-file-per-Lesson structure first; name version control as one possible use, not the default.

**U07 · low.** ‘Run’, editable code, exit code, Code Block labels, and the ‘Production’ Callout label describe selected features. ‘Run tests’ is not the text Exercise button. These are not a non-code learner's default interaction.

Location: [apps/web/i18n/locales/en.json:654–684](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L654-L684), [apps/web/i18n/locales/ru.json:654–684](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L654-L684), [apps/web/i18n/locales/en.json:966–983](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L966-L983), [apps/web/i18n/locales/ru.json:966–983](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L966-L983), [apps/web/app/components/ui/LessonBlock.vue:11–20](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/LessonBlock.vue#L11-L20), [apps/web/app/components/ui/ExerciseStep.vue:252–277](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/app/components/ui/ExerciseStep.vue#L252-L277).

Proposed fix: `leave as is`. Preserve accurate tool labels and the existing subject-neutral `tip` and text-answer alternatives.

**U08 · low.** Client names, agent setup config and Code/editor design-system labels legitimately mention code. Technical sample content in the showcase is explicitly a sample.

Location: [apps/web/i18n/locales/en.json:776–792](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L776-L792), [apps/web/i18n/locales/ru.json:776–792](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L776-L792), [apps/web/i18n/locales/en.json:1503–1614](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/en.json#L1503-L1614), [apps/web/i18n/locales/ru.json:1503–1614](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/i18n/locales/ru.json#L1503-L1614).

Proposed fix: `leave as is`. Do not rename Codex/Claude Code, setup config, or specific components. Auth and Invite ‘code’ means a credential, not programming.

## Installable skills and generated copies

**S01 · high · fixed in [#435](https://github.com/startodel/startodel/issues/435).** The generic build skill advertises learning ‘one technology’ and embeds the programming-first planning, lesson contract and rules.

Location: [scripts/skills.mjs:6–17](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/scripts/skills.mjs#L6-L17), [packages/skills/skills/startodel-build-track/SKILL.md:1–8](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/skills/skills/startodel-build-track/SKILL.md#L1-L8), [docs/agent-guide/05-build-track-technology.md:2–5](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/05-build-track-technology.md#L2-L5).

The general skill keeps its identifier and now advertises any subject. Its chapters and references were rebuilt from source.

**S02 · low.** The repository skill intentionally selects a verified revision and source/test trace for this specialized task. It also includes the same generic chapters.

Location: [scripts/skills.mjs:9–16](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/scripts/skills.mjs#L9-L16), [packages/skills/skills/startodel-build-track-from-repo/SKILL.md:1–8](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/skills/skills/startodel-build-track-from-repo/SKILL.md#L1-L8), [docs/agent-guide/06-build-track-from-repo.md:2–12](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/06-build-track-from-repo.md#L2-L12).

Proposed fix: `leave as is`. Keep the specialized description and workflow. Any generic corrections flow in when regenerated; no separate edit.

**S03 · medium · fixed in [#435](https://github.com/startodel/startodel/issues/435).** Even skills for onboarding, Reviews, audit and GrillSessions inherit the shared Rules, including ‘Teach the requested technology’; the review and audit skills inherit their respective chapter phrasing too.

Location: [scripts/skills.mjs:19–47](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/scripts/skills.mjs#L19-L47), [docs/agent-guide/10-rules.md:14–17](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/docs/agent-guide/10-rules.md#L14-L17), [packages/skills/skills/startodel-onboarding/SKILL.md:1–21](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/skills/skills/startodel-onboarding/SKILL.md#L1-L21), [packages/skills/skills/startodel-review-loop/SKILL.md:1–24](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/skills/skills/startodel-review-loop/SKILL.md#L1-L24), [packages/skills/skills/startodel-content-audit/SKILL.md:1–22](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/skills/skills/startodel-content-audit/SKILL.md#L1-L22), [packages/skills/skills/startodel-grill/SKILL.md:1–20](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/skills/skills/startodel-grill/SKILL.md#L1-L20).

Regenerated all six skills with the same subject-neutral Rules, including personalization and the revised study examples.

**S04 · low · fixed in [#435](https://github.com/startodel/startodel/issues/435).** The package README is handwritten and lists generic building as ‘technology Tracks’. The guide JSON, skill Markdown and copied references are outputs, not additional independent assumptions.

Location: [packages/skills/README.md:3–5](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/packages/skills/README.md#L3-L5), [apps/web/server/mcp/guide.generated.json:1–12](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/server/mcp/guide.generated.json#L1-L12), [scripts/guide.mjs:48–75](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/scripts/guide.mjs#L48-L75), [scripts/skills.mjs:31–47](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/scripts/skills.mjs#L31-L47).

The skills README distinguishes general Track design from the optional repository workflow. The normal builds produce all generated copies.

## Walkthrough: Ancient Greece

**Reproduction environment:** clean source at the audit SHA, Node.js 26.15.0, pnpm 12.23.0, a disposable PostgreSQL 19 database migrated through the repository's test setup, a built Nuxt app on loopback, and Chromium. A temporary harness reused the [HTTP isolation fixture](https://github.com/startodel/startodel/blob/7921d51789c88acf29c0f61ea16cf0c0b90de862/apps/web/test/isolation.test.ts#L71-L111): fake GitHub identity endpoints only, real OAuth callback, web session cookies, API-issued MCP tokens and Streamable HTTP. A separate Owner and learner were used. No Runner was configured, no production data was read, and the harness is not part of this PR. English was the content language; the browser displayed both RU and EN interface locales. This was a product-flow check, not a scholarly review of the course.

| Step                   | What ran                                                                                                                                                                                                                                                   | Observed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Start and design       | `get_guide`, `read_guide`, `create_track`, `upsert_topics`, `attach_topics_to_track`. One Topic, **Assembly and council**, with three assessable objectives. A primary text URL in `sources.docs`; no repository, software stack, subject flag or runtime. | Empty-profile setup worked. The returned starting step was `build-track-technology` even though the next-step reason was neutral. Its chapter displayed “Design and verify a Track”; the instructions still assume releases and code (G01).                                                                                                                                                                                                                                                                                                      |
| Author                 | `create_lesson` twice, `get_track_content`. First Lesson: Theory, plain-text Comparison, Quiz, and the Term “assembly”; second: Theory and Quiz. Two multiple-choice questions each, no snippets.                                                          | The original Block trees were `theory → comparison → quiz` and `theory → quiz`. No special Block, program or test needed. Prose Comparison requires a choice of `before-after` or `bad-good` (B15).                                                                                                                                                                                                                                                                                                                                              |
| Check                  | `start_audit_run` → `record_block_audits` → `finish_audit_run` for the five synthetic Blocks; `validate_exercise` on an optional `explain` task; `check_track` with and without the code-writing opt-in.                                                   | Five Block verdicts persisted. Exercise validation returned `findings: []`. `check_track` accepted the Track (`ok: true`) but warned on **both** standalone Quiz questions immediately after the text Comparison: `quiz_question_needs_code`, with advice to attach a snippet. The other Quiz had no such warnings. The ordinary Diagram/Link/short-Lesson warnings were advisory; a URL in Track Sources is not a Link Block. `checkWriteExercise: true` alone added `topic_without_write_exercise` for the Topic whose only Exercise was text. |
| Publish and enroll     | Real Owner `PATCH /api/tracks/:id/visibility` with `visibility: "public"` and terms acceptance; learner `POST /api/tracks/enroll` and MCP `list_tracks`. Did not set visibility with SQL.                                                                  | Public visibility succeeded with the code warnings still present; enrollment returned HTTP 201 and the learner's Track was marked enrolled. The Invite Gate was not exercised.                                                                                                                                                                                                                                                                                                                                                                   |
| Read and assess        | Opened signed-in Track and Lesson in Chromium in EN and RU. Learner's `get_lesson`, both `mark_lesson_read` calls and both `record_quiz_result` submissions.                                                                                               | The actual Lesson showed “Theory / Comparison / Quiz” and “Теория / Сравнение / Тест”; lesson content remained English as authored. Difference controls and “Removed/Added” (RU “Удалено/Добавлено”) were awkward for two prose roles, though the text rendered. Both Quizzes were 2/2; Topic Mastery was 0 after the first read, 1 after the second read, and 2 after both Quizzes passed. Progress: 2/2 Lessons and 1/1 Topic complete.                                                                                                        |
| Optional text Exercise | `create_track_exercise` with `kind: "explain"`, a rubric, `files: []`, `checks: []`. Both Lessons unlock it. Read via browser and `read_track_exercise`, saved a text `answer` via MCP, assessed `got-it` via `assess_exercise_attempt`.                   | RU page showed a plain answer field and “Проверить”, not “Запустить тесты”. Save returned the rubric and a null assessment, with no Run Results. Assessment closed the Exercise as `solved`; EN reopened with “This Exercise is closed. You can still compare your work with the solution.” Exercise count became 1/1 solved without changing Mastery.                                                                                                                                                                                           |
| Review and close       | `list_due_reviews`, RU Reviews page, a strong `record_review_result`, and a separate one-question GrillSession through `start_grill`, `add_grill_questions`, `submit_grill_answer`, `judge_grill_answer`, `finish_grill`.                                  | An actual Review was due at box 0 after reading/Quizzes. On the fixture clock the topic appeared in “Повторение”; the strong verdict moved it to box 1 and scheduled it three days later. The due list emptied. Grill closed with one strong answer and no unjudged questions. The learner's final next step was `plan`, not a request for code.                                                                                                                                                                                                 |
| Owner view             | Opened the Content Audit tab in both interface locales after the learner activity.                                                                                                                                                                         | “3 of 3 Blocks green” / “Зелёных блоков: 3 из 3” for the first Lesson. The separate subject audits remained unchecked, as expected from the Block-only audit. No Code UI was required to review the course.                                                                                                                                                                                                                                                                                                                                      |

A separate minimal museum-label probe contained only Theory and Quiz. `check_track` flagged “Copy this example into a notebook” as `run_instruction_in_prose` at `markdown` and flagged “What does this example describe?” as `quiz_question_needs_code` at `questions[0].code`. No program was supplied. The first is a false code-run directive; the second identifies a genuine context dependency but recommends the wrong format.

**Result:** No programming prerequisite blocked the public author → learner loop. B01, B02, B04 and B15 are concrete failures of advice and presentation, not reasons to invent a code snippet or suppress every check. B08 is a real limitation of the named Exercise kinds, not a limitation of Track Exercises as a whole. A non-code starter should show Theory, textual evidence, Quiz and optional `explain` before discussing the programming features.

**Not verified:** Invite-only publication/enrollment, actual translated content, non-code subjects beyond this fixture, author/learner behavior in an external MCP client's agent UI, or how often legacy/profile and planned showcase copy appears in real accounts. The in-app Quiz and Exercise screens were inspected; assessments went through real MCP, not through every browser control. The source URL was saved but not fetched during the test; no external account or production data was used. The next PR should isolate B01/B02/B04 from broader wording changes, test paired prose against real code examples, and update the default guide and skill sources separately.
