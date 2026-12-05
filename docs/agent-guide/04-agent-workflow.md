---
id: agent-workflow
title: Choose the next Topic
order: 4
---

# Choose the next Topic

Use `get_profile`, `get_progress`, `list_tracks` and `get_track_graph` to find a Topic that advances the learner’s goal. Inspect `get_topic` and `list_lessons` before deciding what to teach. `list_lessons` returns a summary of each Lesson. Read the full Lesson with `get_lesson`. The five latest Exercise Attempts in `get_progress` include the learner’s answers and self-assessments. Use them to discuss a specific answer or prepare a Grill Question.

1. **Check readiness.** Choose an unread Lesson in a Topic whose prerequisites are all satisfied, including those outside the Track. A Topic with at least one Lesson is complete when every Lesson is marked read. A completed Topic or one at Mastery 2 or higher satisfies a prerequisite. Quiz scores and Exercise self-assessments measure Mastery. The learner can continue reading with any score. `get_track_graph.nextAction` gives the next unread Lesson (`lesson`), a completed Track (`finished`), or a Track waiting for content (`awaiting_author`). `nextTopicId` identifies the Topic chosen for the action, when there is one. `nextLesson` mirrors the Lesson action and is null for the other two. When the study Next Step includes a `lessonId`, open that unread Lesson with `get_lesson`. When none qualifies, identify the blocking prerequisite, a cycle or a completed Track before proposing a next move.
2. **Match the learner.** Use their current project or domain to choose an example in the Track’s technology. Adjust depth, pace and prerequisite review to the learner’s experience with this Topic. Keep any foundations they asked to learn. Read an existing Lesson with `get_lesson`, or use the Lesson workflow to write one. Continue when the learner has a specific question they will be able to answer.
3. **Try a variation.** Change one input or constraint and ask the learner to predict the effect. If the prediction is wrong, repair that misconception before introducing a new idea. Treat a confident wrong answer as a misconception. Assess their explanation against the evidence rules, then call `get_guide` once the result is recorded.
