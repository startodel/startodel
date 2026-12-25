---
id: index
title: Agent guide
order: 0
---

# Agent guide

In ChatGPT, open **Plugins → + → Add custom MCP server**, paste `https://startodel.com/mcp`, sign in to Startodel and select **Allow**. To disconnect, open **Settings → Connections** in Startodel and select **Disconnect**. On a self-hosted installation, use its public origin followed by `/mcp`.

For a CLI or automation, create a personal MCP Token under **Advanced** at `/settings/connect`. Copy it before dismissing the notice. To revoke it, open **Settings → Connections** and select **Revoke**.

Use the same Connection throughout. For study, call `get_guide` first and after each learning step. Its default learn mode can create due ReviewItems. For Boards, start directly with `read_guide` and `name: "boards"`.

For an authoring task call `get_guide` with `mode: "author"`. For example, to revise a Lesson in an existing Track, send `{"mode":"author","track":"timers","phase":"edit"}`. Read the selected Lesson with `get_lesson`. For help changing just one Block, call `read_guide` with `{"name":"lessons-and-blocks","heading":"Edit one Block"}`. Each phase gives one decision and reading options under `guideSections`. Use the relevant id as `name` with its exact `heading` when present. Omit the heading for the whole resource.

Choose `plan` for a new or existing roadmap, `repository` only for work tied to a specific revision, `draft` for a new Lesson, `edit` for an existing one, `check` for technical validation, `review` for a teaching audit and `publish` for visibility requirements. Pass `track` by slug or UUID for an existing Track. Omit `phase` for the full author status including `authoring.emptyTopics`, open Flags and audit findings. Existing calls still work. When `contractVersion` changes, list Tools again to discover optional inputs. Choosing a phase leaves permissions and the Tool list unchanged.

Use the existing Connection or MCP Token to [create or edit a private Board](13-boards.md). Call `create_board` only on request. For a title, use `list_boards` and clarify ambiguous matches. Use `get_board`, `apply_board_ops` and, when requested, `rename_board` with the same confirmed Board ID. Use `compact_board` only on an explicit request to rearrange that Board. Call `read_guide` with `name: "boards"` for a connected explanation, a worked example, placement, evidence and retries. The same workflow is installed as `startodel-explain-on-board`.

Before writing or repairing a Lesson, [design the reasoning](references/teaching-plan.md). Use the read-only `check_teaching_plan` first on proposed dependencies and then on citations from `get_lesson_review_view`. Keep the worked cases, rationale and unresolved assumptions in the private checkpoint.

For a whole-Track build or rebuild, keep one author and one map from each objective to its prerequisites, Lesson evidence, changed case and next use. See the [worked progression across Topics](references/lesson-design.md). To [rebuild an existing Track](12-rebuild-track.md), call `get_guide` with `mode: "author"` and the Track slug or UUID in `track`, then `read_guide` with `name: "rebuild-track"`. Review the whole sequence, including already populated Topics. Follow [Review the teaching across a Track](references/teaching-review.md) before grading. Use `list_track_probes` to recover proposals and cases, including those with no frozen response. Reconcile all pages with `get_probe_evidence` and the map. One author arranges fresh contexts, repairs the earliest gap and retests the changed sequence. Inspect `teaching.core` in `get_track_scorecard` before recommending flagship. Report coverage limits even at 100.

When writing or auditing Track text, follow the [editorial standard](references/editorial-standard.md). Call `read_guide` with `name: "editorial-standard"` for guidance on voice, terminology, technical accuracy and practice feedback.

1. **Start together.** Read [how Startodel works](01-platform.md), then [start without a questionnaire](02-first-steps.md). A learner who opened someone else’s Track continues that Enrollment. Otherwise help them connect an agent or open a ready-made Public Track. Finish with a first Topic the learner recognizes as relevant.
2. **Build a Track.** [Design and verify a Track](05-build-track-technology.md) for the learner’s goal, whether they want to read a historical source, solve equations or build a program. Only if the goal depends on a specific codebase, [pin the repository revision](06-build-track-from-repo.md) first. Write Lessons for every Topic in Track order, then check the Track. If interrupted, report the remaining Topics and give the learner a prompt to continue.
3. **Teach and assess.** [Choose the next Topic](04-agent-workflow.md), [write a Lesson](07-lessons-and-blocks.md) when needed, and [work through it with the learner](03-user-workflow.md). For an oral or written assessment, [continue a GrillSession](08-grill-session.md). For due Topics, [conduct a Review](09-review-loop.md). Finish with the learner’s recorded evidence.
4. **Audit a Track.** [Run a Content Audit](11-content-audit.md) before opening a Track by invitation or when its Blocks change. Use the [flagship standard](references/flagship-standard.md) to distinguish invite readiness from reference quality. To act on the findings, [rebuild or revise the Track](12-rebuild-track.md).

Discover chapters and worked references with `resources/list` or `read_guide` without arguments. Open one with `resources/read` using its URI, or pass its short name or URI as `name` to `read_guide`.

Tool responses include JSON text and a `structuredContent` object. For a list, read `structuredContent.items`. Share the entity’s `url` with its learner. Read it from `track.url` on `get_track_graph`, `topic.url` on `get_topic` and `session.url` on `start_grill`. Use `url` on `update_grill` and on Lesson reads and writes. For public sharing, use `publicUrl` from `get_track`, `list_tracks` or the `track` in `get_track_graph` when present. It points to a visible version at `/t/<slug>` in English or `/ru/t/<slug>` in Russian.

For Track authoring, `create_track` returns the Track and an `authoring` hint. Save the roadmap before using the counts: a new Track has zero Topics. With `track`, `upsert_topics` returns `{ topics, authoring }`, where `topics` maps each slug to its ID. Without `track`, the result is the slug-to-ID map itself. Upserting Topics does not attach them. `attach_topics_to_track` returns `{ items, authoring }`, with the ordered memberships in `items` in both response formats. `create_lesson` includes the hint for the selected Track or the only Track containing its Topic. Each hint gives the Track id and slug, total and empty Topic counts, up to five next Topics and a message.
