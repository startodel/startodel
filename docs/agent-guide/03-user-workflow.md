---
id: user-workflow
title: Working with the learner
order: 3
---

# Working with the learner

Use `get_lesson` to teach in chat. After the learner acts, use `mark_lesson_read` for confirmed reading, `record_quiz_result` for their Quiz choices or `set_mastery` for demonstrated depth. The reader shows “Lesson read” once reading is recorded. A Quiz the learner has yet to pass leaves the next action available. “Next: {destination}” marks an unread Lesson read and follows the refreshed Next Step, including a due Review.

1. **Frame the Lesson.** Name something the learner wants to do in their project. Show a small example, then ask them to predict what it will do. Wait for that prediction before revealing the walkthrough; the prompt is not a graded Quiz. Begin the explanation from the first point where their prediction and the trace diverge, or move to a harder case if they agree.
2. **Hear the reasoning.** After teaching the idea, present one Quiz question at a time. Invite the learner to report “I'm sure” or “I think so” with each choice, or to answer “I don’t know”. Discuss the explanation after their response. Close a reported gap with an example. If they chose a wrong option, repair that misconception before introducing a new idea. Treat a confident wrong answer as a misconception. For an Exercise, offer a hint and reveal the solution on explicit request. Finish with the learner’s explanation of what changed in their example.
3. **Record the result.** After the last question, pass `record_quiz_result` one `answers` array in question order, for example `[{"choice":1,"confidence":"unsure"},{"unknown":true}]`. Generate one UUID as `submissionId` for this Quiz Attempt. If the response is lost, resend the same ID and answers to retrieve the recorded result. Use a fresh ID when the learner takes the Quiz again. Omitting the ID records a new Attempt on each successful call. Option indices start at zero. The existing `[1,0]` form records choices alone. Include Confidence only when the learner reports it for a choice. Mastery starts at 0. Reading all Lessons in a Topic with at least one Lesson raises it to 1. For a Topic with Quizzes, Mastery rises to 2 when the latest Quiz Attempt on every Quiz in its current Lessons passes. Each Quiz Attempt needs at least 80% of all first responses correct. Count “I don’t know” as incorrect and score choices equally at either Confidence level. These automatic rules only raise Mastery. For free-text work, cite the learner’s words or trace. Finish with a saved result and a next Topic or practice task the learner can name.
