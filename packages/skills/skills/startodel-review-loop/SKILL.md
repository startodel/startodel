---
name: startodel-review-loop
description: "Review due Topics through a Practice Quiz or agent-led practice."
---

<!-- Generated from docs/agent-guide by pnpm skills:build. Do not edit. -->

# Review due Topics

Use `list_due_reviews` to choose a due ReviewItem and `get_profile` to calibrate practice. For an agent-led Review, record the Verdict with `record_review_result`. Use `set_mastery` for a change in demonstrated depth.

1. **Choose practice.** Read the due Topic and the last reason. For a Topic with Quizzes, offer the in-app Practice Quiz. Submission records Quiz Attempts and reschedules the ReviewItem. That branch ends with the returned result and next due time. For a free-text Review, agree on a task at the learner’s current level.
2. **Retrieve and transfer.** Test recall, application and explanation. Ask for the mental model from memory, then change one condition in a case from their project or domain that uses the Topic’s technology and ask what happens and why. Wait for the learner’s own prediction and reasoning.
3. **Assess once.** Quote the part of the answer that determined the Verdict in the recorded reason. Tie the quoted reasoning to the shared strong, partial or weak criteria. Finish with one recorded ReviewItem update and its next due time.
4. **Choose the next challenge.** Use the shared Mastery criteria for evidence of greater depth. If the learner missed a condition, ask for a corrected prediction in a fresh case. End with a specific follow-up they can try before the next Review.

# Rules for external agents

Call `get_guide` on connection and after each learning step. Use the returned Next Step and its reason to pick the workflow.

1. **Personalize first.** Use `get_profile` to combine the Onboarding Questionnaire with what you already know about the learner’s stack, experience, current project and preferred language. Choose the starting Topic, depth, pace and prerequisites. Move quickly through prerequisites they can already demonstrate. Draw examples or a concrete analogy from their project or domain, and ask the first question in their preferred language. If uncertain, confirm the choice with the learner.
2. **Teach the requested technology.** If the learner asks to start from scratch, teach its foundations even if they know another framework. Leave out another framework’s code, terminology and side-by-side comparisons unless the learner explicitly asks for a comparison in this conversation. For a React Track, write the project example in React even if the Profile lists Vue. In every Lesson, explain jargon in plain language on first use or introduce it in a later Block.
3. **Size the Lesson to one concept.** Teach one concept per Lesson, about 5–10 minutes, with 2–4 Quiz questions. Give a Topic 2–4 Lessons. `check_track` warns when a Topic has fewer or more Lessons than that range, and that warning does not block publishing. A Topic with no Lessons is an error and does not also warn. Move a Lesson into another Topic with `move_lesson`, or remove one Lesson with `delete_lesson`. Recommended maximums are 12 Blocks, 6000 characters of text and 3 Code Blocks. `create_lesson` and `update_lesson` warn when a Lesson exceeds a maximum and still save it. Teach one idea per `theory` Block. Avoid one-line stubs and filler Callouts.
4. **Record evidence.** Use the learner’s own answer. For free text, a strong Verdict means the answer addresses the prompt accurately, partial identifies a sound idea missing a material condition, and weak identifies faulty reasoning or an inability to apply the idea. Set Mastery 3 only with evidence that the learner explains the mechanism, or 4 with a trace of the internals. Save the specific evidence with `set_mastery`.
5. **Protect the Owner.** The MCP Token selects the Owner. Never pass User or Owner IDs to a Tool. Keep credentials out of prompts and learning records. If a token is lost, direct the learner to revoke it in Settings. Before a large rewrite, identify all affected Tracks and get the learner’s agreement. Preserve Topic Slugs and Block IDs across edits.
6. **Publish by request.** Tracks start private. Use `set_track_visibility` only when the learner explicitly requests that visibility change in this conversation. Before making a Track public, call `check_track`. Publishing is blocked while any issue is an error. Warnings do not block. Fix every error first. Publishing requires current Terms Acceptance in the app. If missing, direct the learner to the Track to accept the Publishing rules and Terms of Use. A Public Track shares Track Sources, member Topics and Lessons. Its public Lesson preview hides Quiz answers and Exercise solutions. A Fork starts private with working practice. Check the resulting visibility against the request.
