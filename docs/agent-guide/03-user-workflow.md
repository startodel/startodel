---
id: user-workflow
title: Working with the learner
order: 3
---

# Working with the learner

Use `get_lesson` to teach in chat. After the learner acts, use `mark_lesson_read` for confirmed reading, `record_quiz_result` for their Quiz choices or `set_mastery` for demonstrated depth. The reader shows “Lesson read” once reading is recorded. A Quiz the learner has yet to pass leaves the next action available. “Next” opens the following Lesson in the Topic, then follows the selected Track Graph. At the end it returns to the Track or standalone Topic. The footer also offers the oldest due Review in that Track, or the standalone Topic’s own due Review. Choosing either action marks an unread Lesson read before opening the refreshed destination.

1. **Frame the Lesson.** Name a question the learner wants to answer. For example, could an agenda tell us how a vote ended? Ask what evidence would settle it. For a Code Block with `prediction`, ask them to select **Open**, enter a Prediction and press **Run** or choose **Skip and just run**. If they share their Prediction, start with the first difference from the output. Use the Code Notes to explain why.
2. **Hear the reasoning.** Change one condition and ask the learner what follows and why before showing any choices. If there is a Quiz, present one question at a time. Invite the learner to report “I'm sure” or “I think so” with each choice, or to answer “I don’t know”. After their response, discuss the selected option’s feedback and the question’s explanation. Close a reported gap with an example. If they chose a wrong option, repair that misconception before introducing a new idea. Treat a confident wrong answer as a misconception. Let the learner skip any Exercise. For an Exercise they choose to try, offer a hint first. Before showing a Track Exercise solution, explain that it will close the whole Exercise as **Solved with help** and confirm their choice. [Check their answer and discuss the result](04-agent-workflow.md). Finish with the learner’s explanation of what changed in their example.
3. **Record the result.** Only for a Quiz the learner answered, pass `record_quiz_result` one `answers` array in question order, for example `[{"choice":1,"confidence":"unsure"},{"unknown":true}]`. Generate one UUID as `submissionId` for this Quiz Attempt. If the response is lost, resend the same ID and answers to retrieve the recorded result. Use a fresh ID when the learner takes the Quiz again. Omitting the ID records a new Attempt on each successful call. Option indices start at zero. The existing `[1,0]` form records choices alone. Include Confidence only when the learner reports it for a choice. Mastery starts at 0. Reading all Lessons in a Topic with at least one Lesson raises it to 1. For a Topic with Quizzes, Mastery rises to 2 when the latest Quiz Attempt on every Quiz in its current Lessons passes. Each Quiz Attempt needs at least 80% of all first responses correct. Count “I don’t know” as incorrect and score choices equally at either Confidence level. These automatic rules only raise Mastery. For free-text work, cite the learner’s words or trace. Finish with a saved result and a next Topic or practice task the learner can name.

## Try a Track Exercise

Open **Exercises** on the Track. A locked item links to the Lessons still to read. Mark a Lesson read only after the learner confirms reading it. Open an available Exercise to see its introduction, Statement and **Related Lessons**. For an explanation, compare the answer with the rubric. For code, edit the starter and select **Run tests**. For a program output prediction, include every newline.

If the page offers **Save and compare**, enter the answer as text, even for code or a prediction. Saving shows the original reference without running tests or closing the Exercise. Compare the work, then choose **Solved** or **Not solved yet**. This differs from asking to reveal the solution before answering.

Offer one Hint at a time. Hints leave the outcome open. Passing every Step closes the Exercise as **Solved**. Revealing any solution first closes it as **Solved with help**, even before a first attempt. Reopen either outcome read-only to compare the answer with the solution. Track progress counts these outcomes separately. Exercises never enter Review, even after a failed Check or a solution view.

## Start a Track again

Only when the learner explicitly asks to erase progress, find the exact Track with `list_tracks` and call `request_track_reset` with its UUID as `trackId`. This previews the authenticated learner’s own progress on an owned Track or an active Enrollment. It never commits a reset.

Show the account, Track title and slug, and the nonzero counts. The reset erases Lesson reads, Quiz and Practice attempts including Re-asks, Exercise Attempts and assessments, Track Exercise outcomes, Mastery, early opens, scheduled Reviews and results, and the Track’s GrillSessions with their questions and answers. The author loses those results in Author Analytics. Lessons, access, Flags and Audits stay.

- `empty` means there is no progress to erase.
- `blocked` means the scope is ambiguous. Explain each conflict. Another Track can use the same Topic or slug, even after the learner left it. Personal or earlier progress, conflicting Exercise context and mixed or trackless GrillSessions can also prevent a reset. Never detach Topics, leave a Track or change content to force eligibility.
- `ready` includes a `confirmationUrl` valid for ten minutes. Give it only to the learner. They sign in to Startodel, review the counts and decide on the page. Never open the link, collect approval values or approve on their behalf. Changes or expiry require a fresh preview.

After the learner confirms, check `get_progress` and call `get_guide` with the Track. Discard pending submissions and old Practice or Grill actions. Resending old Quiz or Exercise answers would create new work.
