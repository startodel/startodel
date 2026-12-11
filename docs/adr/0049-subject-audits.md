# 49. Subject Audits for Track text, summaries and Terms

## Status

Accepted. Extends [ADR 0045](0045-author-mode.md).

## Context

An author found incorrect Term definitions during a Content Audit. Recording the findings against a nearby Block would tie them to the wrong text and leave the author without a way to recheck a corrected definition.

## Decision

A **Subject Audit** records an Owner-only verdict on one non-Block part of a Track. Its **Subject Hash** is SHA-256 over the UTF-8 canonical JSON of the original fields below. Sort object keys as for a Block Hash and sort aliases by their string value. Preserve the strings themselves.

| Kind             | Target in the Audit Run’s Track | Fields                                       |
| ---------------- | ------------------------------- | -------------------------------------------- |
| `track_text`     | Track ID                        | title, description, nonblank audience        |
| `topic_summary`  | Member Topic ID                 | title, summary, nonempty objectives in order |
| `lesson_summary` | Member Lesson ID                | summary                                      |
| `lesson_flow`    | Member Lesson ID                | title, ordered Block Hashes                  |
| `lesson_term`    | Member Lesson ID and Term ID    | term, aliases, definition                    |

Audit Track text when any of its fields has nonblank text. Audit a Topic when its summary is nonblank or it has objectives. Check that the summary is one short plain-text sentence naming the problem or core mental model. Check that the objectives give 3–6 distinct, verifiable outcomes, one plain-text action per item, without repeating the summary. Skip blank Lesson summaries. Omit blank audience and empty objectives from the hash input so earlier verdicts still match. Reordering objectives changes the Topic hash. Translations, IDs and positions are outside the hash. Reordering Topics, Lessons, Terms or aliases preserves the verdict. The latest Subject Audit of a target applies across the Owner’s Tracks that share it, as for a shared Lesson’s Blocks. A subject is checked when its latest inspected hash equals its current hash. Editing the original fields can make it unchecked. Removing a Term removes it from current results.

Migration 0037 adds the append-only `subject_audits` table. Each row references the Audit Run and its typed target through composite ownership keys with cascading deletion, following [ADR 0011](0011-composite-ownership.md). A target can appear once per run. Level, category and feedback follow the Block Audit rules. In `get_track_content`, the Track exposes `textHash` and `textAudit`, Topic and Lesson summaries expose `summaryHash` and `summaryAudit`, and each Term exposes `hash` and `audit`. The author sends the inspected value as `hash` in `record_subject_audits`. Recording locks the open Audit Run, the relevant membership and the inspected content. A missing target, changed hash or duplicate rejects the whole batch.

A **Lesson Flow Audit** inspects a Lesson as a sequence. Its Subject Hash is `canonicalHash({ title, blocks: blocks.map(blockHash) })` over the original Lesson. A Lesson with no Blocks has no flow subject. Editing the title or Block content, reordering different Blocks, inserting or deleting a Block changes the hash and makes the verdict unchecked. Translations preserve it. Owners read `flowHash` and `flowAudit` in `get_track_content` and record `lesson_flow` with the Lesson ID and inspected hash. Migration 0040 widens the checks on existing audit tables. Existing verdicts keep their hashes and invite-ready Tracks stay ready as their flow subjects start unchecked.

## Consequences

The Author Zone marks a stale finding unchecked and displays its previous comment. The author can compare the latest inspected hash with the current hash in `get_track_audit`. Existing content starts unchecked. The fix loop covers Track text, summaries, Lesson flow and Terms. Subject Audits are advisory. The Invite Gate still considers the publishing checks, the presence of a Lesson and the current Block Audits alone.

A Quiz Block Hash covers each option’s text and feedback. Text-only options keep their historical hash representation, so migrating their storage preserves existing Block Audits. Adding, editing or removing feedback requires a new audit. The Markdown view of Track content places feedback beneath its option.
