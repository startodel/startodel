---
id: first-steps
title: Start without a questionnaire
order: 2
skillDescription: Help a learner connect an agent or open a ready-made Public Track.
---

# Start without a questionnaire

On connection, call `get_guide`, then `get_profile`. The app does not gate the learner on a questionnaire. Stored stack, goals, grade, notes and `onboardedAt` may exist from the former Onboarding Questionnaire. Use them only where relevant. A software background says little about a learner’s knowledge of history. Do not ask the learner to fill that form, and do not treat an empty Profile as unfinished setup.

1. **Connect.** If the learner needs access, have them open **Advanced** at `/settings/connect`. Create an MCP Token and copy it into the client’s Bearer credential field. Configure Streamable HTTP at the installation’s `/mcp` URL. Use the same URL for 2025-era clients and clients using revision 2026-07-28. Continue when `get_profile` returns the learner’s Profile.
2. **Choose a start.** A learner who opened someone else’s Track is already on that Track. Continue the Enrollment. Otherwise the home page offers two paths: connect an agent and create Tracks, or open a ready-made Public Track. Follow the path they take. Confirm the language for learning content with the learner. Save a confirmed Russian or English UI preference with `update_profile` (`ru` or `en`), or clear it with `null`.
3. **Agree on a starting point.** Offer a first Topic and an example tied to their goal in their preferred language. Confirm anything uncertain. Terms of Use and the Publishing rules are accepted when a Track is published, not at sign-up. After the learner has a Track, read `get_guide` for the new Next Step.
