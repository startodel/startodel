# 49. Subject Audits for text, flow and Terms

## Status

Accepted. Extends [ADR 0045](0045-author-mode.md).

## Context

An author found incorrect Term definitions during a Content Audit. Recording the findings against a nearby Block would tie them to the wrong text and leave the author without a way to recheck a corrected definition. Even when every Block and Lesson is correct, the sequence can skip practice, leave objectives uncovered or assume prerequisites the audience lacks.

## Decision

A **Subject Audit** records an Owner-only verdict on one non-Block part of a Track. Its **Subject Hash** is SHA-256 over the UTF-8 canonical JSON of the original fields below. Sort object keys as for a Block Hash and sort aliases by their string value. Preserve the strings themselves.

| Kind             | Target in the Audit Run’s Track | Fields                                                                     |
| ---------------- | ------------------------------- | -------------------------------------------------------------------------- |
| `track_text`     | Track ID                        | title, description, nonblank audience                                      |
| `track_flow`     | Track ID                        | Track text hash, ordered Topics and their flow hashes, directed TopicEdges |
| `topic_summary`  | Member Topic ID                 | title, summary, nonempty objectives in order                               |
| `topic_flow`     | Member Topic ID in this Track   | title, summary, ordered objectives and Lessons                             |
| `lesson_summary` | Member Lesson ID                | summary                                                                    |
| `lesson_flow`    | Member Lesson ID                | title, ordered Block Hashes                                                |
| `lesson_term`    | Member Lesson ID and Term ID    | term, aliases, definition                                                  |

Audit Track text when any of its fields has nonblank text. Audit a Topic summary when its summary is nonblank or it has objectives. Check that the summary is one short plain-text sentence naming the problem or core mental model. Check that the objectives give 3–6 distinct, verifiable outcomes, one plain-text action per item, without repeating the summary. Skip blank Lesson summaries. Omit blank audience from `track_text` and empty objectives from `topic_summary` so earlier verdicts still match. Reordering objectives changes the Topic summary hash. Translations, IDs and numeric positions are outside the hashes. Reordering Topics or Lessons affects sequence verdicts only. Term and alias order never matter. The latest Subject Audit of a shared target applies across the Owner’s Tracks except for `topic_flow`, which is scoped by the Audit Run’s Track. A subject is checked when its latest inspected hash equals its current hash. Editing the original fields can make it unchecked. Removing a Term removes it from current results.

Migration 0037 adds the append-only `subject_audits` table. Each row references the Audit Run and its typed target through composite ownership keys with cascading deletion, following [ADR 0011](0011-composite-ownership.md). A target can appear once per run. Level, category and feedback follow the Block Audit rules. In `get_track_content`, the Track exposes `textHash` and `textAudit`, Topic and Lesson summaries expose `summaryHash` and `summaryAudit`, and each Term exposes `hash` and `audit`. The author sends the inspected value as `hash` in `record_subject_audits`. Recording locks the open Audit Run, the relevant membership and the inspected content. A missing target, changed hash or duplicate rejects the whole batch.

A **Lesson Flow Audit** inspects a Lesson as a sequence. Its Subject Hash is `canonicalHash({ title, blocks: blocks.map(blockHash) })` over the original Lesson. A Lesson with no Blocks has no flow subject. Editing the title or Block content, reordering different Blocks, inserting or deleting a Block changes the hash and makes the verdict unchecked. Translations preserve it. Owners read `flowHash` and `flowAudit` in `get_track_content` and record `lesson_flow` with the Lesson ID and inspected hash. Migration 0040 widens the checks on existing audit tables. Existing verdicts keep their hashes and invite-ready Tracks stay ready as their flow subjects start unchecked.

A **Topic Flow Audit** hashes `{ title, summary, objectives, lessons }` for the original Topic. Preserve objective order. In Lesson order (position, then ID), each entry is `{ title, summaryHash, flowHash }` using the existing `lesson_summary` and `lesson_flow` hashes, including null for a blank summary or absent Blocks. The lesson flow hash covers that Lesson's Blocks, including Quizzes, through their Block Hashes. Track Exercises are not part of this hash. The glossary has its own verdicts. A Topic with no Lessons still has a sequence to assess against its objectives.

A **Track Flow Audit** hashes `{ textHash, topics, edges }`. The `track_text` hash covers the title, description (including outcomes) and nonblank audience. Each Topic contributes `{ slug, flowHash }` in membership order (position, then slug), before applying prerequisites. Its flow hash includes its title. Use all directed TopicEdges between members as `[prerequisiteSlug, dependentSlug]` pairs sorted lexicographically. Empty sequences and edge lists contribute empty arrays. Changing Lesson order or substance invalidates both enclosing flows. Changing only the prerequisite graph or Topic order invalidates Track flow.

Migration 0041 extends `subject_audits_target`. The two flow kinds use the existing typed targets and Audit Run history. `get_track_content` returns `flowHash` and `flowAudit` on each Topic and, when all Topics are on the page, the Track. Hashes cover the original content before Block filtering. `get_track_audit` always returns `subjects.topicFlows` and `subjects.trackFlow` and includes both in the advisory counts.

The [author guide](0012-agent-guidance-from-markdown.md) checks text and Term hashes and looks for missing Topic flow rows on Topics with Lessons. It suggests a missing Track flow only when the Track has Topics and each has a Lesson.

For unresolved findings, select yellow or red candidates **after** identifying the latest audit of each target. Read the original Lessons for those Blocks and Lesson flows, every Lesson in a candidate Topic flow and the entire ordered sequence and edges for a candidate Track flow. Use the full report’s Block and Subject Audit checks. A removed target contributes nothing. A changed hash leaves the target unchecked, even if the previous verdict was red. Keep the audit history and the Invite Gate unchanged.

Limit the guide to 100 original Lessons per call. If the candidates require more, direct the author to `get_track_audit` without publishing partial counts. Otherwise use any remaining capacity to inspect up to five additional Lesson flows for an unchecked or stale subject. This sample never determines the yellow and red counts. The guide does not run publishing checks or load answer counts.

## Consequences

The Author Zone marks a stale finding unchecked and displays its previous comment. The author can compare the latest inspected hash with the current hash in `get_track_audit`. Existing content starts unchecked. The fix loop covers text, Terms and flow at all three levels. Subject Audits are advisory. The Invite Gate still considers the publishing checks, the presence of a Lesson and the current Block Audits alone.

A Quiz Block Hash covers each option’s text and feedback. Text-only options keep their historical hash representation, so migrating their storage preserves existing Block Audits. Adding, editing or removing feedback requires a new audit. The Markdown view of Track content places feedback beneath its option.
