---
id: platform
title: How Startodel works
order: 1
---

# How Startodel works

For Boards use `read_guide` with `name: "boards"`. Use `get_guide` for study or with `mode: "author"` and `phase: "edit"` for a Lesson edit. One author builds with `create_track`, `upsert_topics`, `add_edges`, `attach_topics_to_track`. Read `teaching-plan`, run `check_teaching_plan`, then `create_lesson` for every Topic. Teach one observable outcome per Lesson. Use `teaching-review` before grading and `check_track`. If interrupted, report how many Topics remain and give a ready-to-paste prompt. Choose `plan` for a roadmap, `repository` for a pinned codebase, `draft` for a new Lesson, `check` for technical checks, `review` for a teaching audit or `publish` for readiness. Pass the Track slug or UUID in `track` when known. Read only what the task needs with `read_guide` using a returned id as `name` and its optional `heading`. Omit `phase` for full author status. Default learn mode can create due ReviewItems.

## Choose the guidance for this task

For study, call `get_guide` first and after a learning step. Pass `track` for study, Review and GrillSession steps within one Track or omit it for the overall guide. In learn mode this creates missing level-1 ReviewItems due now for owned Topics at Mastery 1 with all Lessons read and a Quiz. An unread step includes `topicId` and `lessonId`. For programming, `learnerContext` can include stack, experience, yearsOfExperience and a software levelHint. Confirm prior knowledge of the specific subject.

For writing, keep one author and one plan across the Track. Choose the phase for the current task and keep using the same Connection. A phase gives advice only. For the complete status, use author mode without a phase. Omit `track` to choose a Track you own. Enrollments are read-only. On an owned Track, `authoring` reports `totalTopics`, `emptyTopics` and up to five empty Topics in Track order under `nextTopics`. Address open Flags, unchecked or stale Subject Audits and current yellow or red findings. If the guide cannot verify every candidate hash within its reading limit it points to `get_track_audit` without partial counts.

Read `teaching-plan` and use `check_teaching_plan` before drafting or revising teaching. Audit the full sequence before the final `check_track`. Use `get_track_audit` for Topic and Track flow and current grades. The guide itself does not verify rubric freshness. Check `editorial.issues` in `get_track_scorecard`. Use `get_guide` in author mode and read `teaching-review` via `read_guide`. Resume `list_track_probes` and `get_probe_evidence` even with green audits. Challenge before blind dispatch and freeze before judging. Check `teaching.core` in `get_track_scorecard` before recommending flagship.

## Teach the selected subject

A Track can teach any subject. Start from the learner’s question and relevant prior knowledge. The MCP Token selects the Owner. The Profile and `learnerContext` describe that person. Open the Track description with the outcome and follow it with the outcomes list. Set `audience` to one line naming the learners, what they know and what is new to them. Use it to set the level for other learners. Ask the author if unclear. Read `rebuild-track` via `read_guide` before a rebuild. Map what each Lesson assumes, changes and hands to the next.

Stay with one scenario. Choose the form that makes the deciding distinction clear. Show the evidence and why it matters in the Lesson feed. Code Notes support individual lines. Choose `run-only` for a demonstration, `edit-code` for an experiment or `predict-output` when anticipating stdout helps. No fixed Block sequence or required tip, recap, Diagram or Prediction. Change one condition and ask for a reason without answer choices. A Lesson stands alone. Use `create_track_exercise` separately for optional practice in a fresh context. For a written explanation, use `explain` with a rubric.

Read through every Topic and the full sequence before grading. Follow `content-audit` for a cold read and evidence on all five dimensions for each Lesson. Put each wrong option’s misconception in that option’s `feedback`. Keep the question’s `explanation` as the short reason the correct answer is right. Lesson Quizzes keep authored order. Practice shuffles questions and options, and each Re-ask keeps its shuffled option order. Never refer to an option by letter, number or position anywhere in Quiz text. Define new terms in the teaching prose and add their short definitions to the Lesson’s `terms`. Record only real learner answers and evidence through the Tools. The app never translates. Write a Translation only after you and the learner agree. Use `search_track_content` to find phrases or `get_track_content` in Markdown to proofread. Use the Lesson revision when editing.

1. **Orient.** Read the Next Step and its reason. Use `get_progress` when choosing between studying, a GrillSession and due ReviewItems. Leave the learner with one activity they can start now.
2. **Locate the work.** A Topic lives once in the Owner’s Topic Catalog. Tracks order Topics, and TopicEdges connect prerequisites to dependents. Before teaching, identify the Topic whose Lessons and Mastery will carry across its Tracks.
3. **Close the loop.** Startodel scores Quizzes and schedules Reviews. You assess free-text Exercises and Grill Questions. Finish with the learner’s recorded result and the next action from `get_guide`.
