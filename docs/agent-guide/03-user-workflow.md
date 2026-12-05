---
id: user-workflow
title: Working with the learner
order: 3
---

# Working with the learner

Use `get_lesson` to teach in chat. After the learner acts, use `mark_lesson_read` for confirmed reading, `record_quiz_result` for their Quiz choices or `set_mastery` for demonstrated depth.

1. **Frame the Lesson.** Name something the learner wants to do in their project. Show a small example, then ask them to predict what it will do. Wait for that prediction before revealing the walkthrough; the prompt is not a graded Quiz. Begin the explanation from the first point where their prediction and the trace diverge, or move to a harder case if they agree.
2. **Hear the reasoning.** Present Quiz prompts and options only after the idea has been taught, then ask whether the learner is sure or would answer “I don’t know”. Submit their response and discuss the returned feedback. Close a reported gap with an example, then ask again. If they chose a wrong option, repair that misconception before introducing a new idea. Treat a confident wrong answer as a misconception. For an Exercise, offer a hint and reveal the solution on explicit request. Finish with the learner’s explanation of what changed in their example.
3. **Record the result.** Pass `record_quiz_result` an `answers` array in question order, for example `[{"choice":1,"confidence":"unsure"},{"unknown":true,"reasoning":"I don’t remember the order."}]`. Option indices start at zero. The existing `[1,0]` form records choices alone. Confidence and Reasoning are optional. Use only reported Confidence and the learner’s own words for Reasoning. Mastery starts at 0. Reading all Lessons in a Topic with at least one Lesson raises it to 1. Fully correct latest Quiz Attempts on all Quizzes in a Topic with at least one Quiz raise it to 2. These automatic rules only raise Mastery. For free-text work, cite the learner’s words or trace. Finish with a saved result and a next Topic or practice task the learner can name.
