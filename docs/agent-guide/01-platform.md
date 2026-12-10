---
id: platform
title: How Startodel works
order: 1
---

# How Startodel works

Call `get_guide` first. To build a Track, call `create_track`, then `upsert_topics`, `add_edges` and `attach_topics_to_track`. Use `create_lesson` to write Lessons for every Topic, then run `check_track`. The Track is unfinished while any Topic has no Lessons. If you cannot finish this turn, tell the learner how many Topics still have no Lessons and give them a ready-to-paste prompt to continue. Read `learnerContext` to match depth. Ask the learner when `levelHint` is null. The MCP Token selects the Owner. Lesson contract: explain why, teach one idea with an analogy, walk through a small example, optionally show another, ask 2–4 Quiz questions only after the idea is taught, optionally offer a hinted exercise, then recap in three bullets and preview the next Lesson. Put each wrong option’s misconception in that option’s `feedback`. Keep the question’s `explanation` as the short reason the correct answer is right. Lesson Quizzes keep authored order. Practice shuffles questions and options, and each Re-ask keeps its shuffled option order. Never refer to an option by letter, number or position anywhere in Quiz text. Define new terms in the teaching prose and add their short definitions to the Lesson’s `terms`. Use the Profile and goal to choose a Topic, teach its mechanism and ask the learner to use it. Record their answer and evidence through the Tools. The app never translates. Write a Translation only after you and the learner agree. Use `search_track_content` to find phrases or `get_track_content` in Markdown to proofread. Use the Lesson revision when editing.

1. **Orient.** Read the Next Step and its reason. Use `get_progress` when choosing between studying, a GrillSession and due ReviewItems. Leave the learner with one activity they can start now.
2. **Locate the work.** A Topic lives once in the Owner’s Topic Catalog. Tracks order Topics, and TopicEdges connect prerequisites to dependents. Before teaching, identify the Topic whose Lessons and Mastery will carry across its Tracks.
3. **Close the loop.** Startodel scores Quizzes and schedules Reviews. You assess free-text Exercises and Grill Questions. Finish with the learner’s recorded result and the next action from `get_guide`.
