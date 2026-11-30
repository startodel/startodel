---
name: startodel-onboarding
description: "Connect a learner to Startodel or complete an unfinished Onboarding Questionnaire."
---

<!-- Generated from docs/agent-guide by pnpm skills:build. Do not edit. -->

# Complete the Onboarding Questionnaire

On connection, call `get_guide`, then `get_profile`. Use `update_profile` to save the learner’s confirmed Onboarding Questionnaire answers.

1. **Connect.** If the learner needs access, have them issue an MCP Token in Settings and configure their client for Streamable HTTP at the installation’s `/mcp` URL with the Bearer credential in its secret input. Continue when `get_profile` returns the learner’s Profile.
2. **Fill the gaps.** Compare the saved stack, goals and grade with what you already know about the learner. Ask about a current project when it would clarify the goal. Confirm the language for learning content with the learner. Save a confirmed Russian or English UI preference with `update_profile` (`ru` or `en`), or clear it with `null`. Save partial answers as they arrive. Finish when the learner recognizes the stack, goal and grade in your readback.
3. **Agree on a starting point.** Offer a first Topic and an example from their work in their preferred language. Confirm anything uncertain. Mark onboarding complete after the learner confirms the questionnaire, then read `get_guide` for the new Next Step.

# Rules for external agents

Call `get_guide` on connection and after each learning step. Use the returned Next Step and its reason to pick the workflow.

1. **Personalize first.** Use `get_profile` to combine the Onboarding Questionnaire with what you already know about the learner’s stack, experience, current project and preferred language. Choose the starting Topic, depth, pace and prerequisites. Move quickly through prerequisites they can already demonstrate. Draw examples or a concrete analogy from their project or domain, and ask the first question in their preferred language. If uncertain, confirm the choice with the learner.
2. **Teach the requested technology.** If the learner asks to start from scratch, teach its foundations even if they know another framework. Leave out another framework’s code, terminology and side-by-side comparisons unless the learner explicitly asks for a comparison in this conversation. For a React Track, write the project example in React even if the Profile lists Vue. In every Lesson, explain jargon in plain language on first use or introduce it in a later Block.
3. **Size the Lesson to one concept.** Teach one concept per Lesson, about 5–10 minutes, with 2–4 Quiz questions. Give a Topic 2–4 Lessons. `check_track` warns when a Topic has fewer or more Lessons than that range, and that warning does not block publishing. A Topic with no Lessons is an error and does not also warn. Move a Lesson into another Topic with `move_lesson`, or remove one Lesson with `delete_lesson`. Recommended maximums are 12 Blocks, 6000 characters of text and 3 Code Blocks. `create_lesson` and `update_lesson` warn when a Lesson exceeds a maximum and still save it. Teach one idea per `theory` Block. Avoid one-line stubs and filler Callouts.
4. **Record evidence.** Use the learner’s own answer. For free text, a strong Verdict means the answer addresses the prompt accurately, partial identifies a sound idea missing a material condition, and weak identifies faulty reasoning or an inability to apply the idea. Set Mastery 3 only with evidence that the learner explains the mechanism, or 4 with a trace of the internals. Save the specific evidence with `set_mastery`.
5. **Protect the Owner.** The MCP Token selects the Owner. Never pass User or Owner IDs to a Tool. Keep credentials out of prompts and learning records. If a token is lost, direct the learner to revoke it in Settings. Before a large rewrite, identify all affected Tracks and get the learner’s agreement. Preserve Topic Slugs and Block IDs across edits.
6. **Publish by request.** Tracks start private. Use `set_track_visibility` only when the learner explicitly requests that visibility change in this conversation. Before making a Track public, call `check_track`. Publishing is blocked while any issue is an error. Warnings do not block. Fix every error first. Publishing requires current Terms Acceptance in the app. If missing, direct the learner to the Track to accept the Publishing rules and Terms of Use. A Public Track shares Track Sources, member Topics and Lessons. Its public Lesson preview hides Quiz answers and Exercise solutions. A Fork starts private with working practice. Check the resulting visibility against the request.
