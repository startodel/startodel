# Plan a Track from its outcomes

| Track field                 | Template                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `description` lead          | One or two sentences, up to 200 characters total. Name the result the learner can demonstrate. |
| `audience`                  | For [learners] who know [prerequisites] and are new to [subject].                              |
| `description` outcomes list | Two to six flat Markdown bullets, each naming something the learner will do.                   |

For every objective keep a working row. Use existing titles, summaries and saved IDs when available. Update the row when a Lesson moves or a prerequisite changes. Keep these notes private. Before writing, develop each row into a [teaching plan](teaching-plan.md) and check the proposed dependencies with `check_teaching_plan`. Lesson writes use their usual fields.

| Objective           | Starting knowledge           | Lesson and evidence                  | Deciding distinction            | Changed case and feedback              | Next use                                                       |
| ------------------- | ---------------------------- | ------------------------------------ | ------------------------------- | -------------------------------------- | -------------------------------------------------------------- |
| [Observable action] | [Audience or earlier Lesson] | [ID and the Block that explains why] | [What would change the answer?] | [How can the reader check the reason?] | [Dependent Lesson or final outcome, and any separate Exercise] |

Find skipped prerequisites, repeated introductions and objectives without a way to check understanding. Use a Diagram, Link or independent Exercise only when it serves the particular objective. See [the club example](lesson-design.md) for a full repair cycle.

Use the Topic summary for one short plain-text sentence about the problem or core mental model. Save each planned objective as one item in that Topic’s `objectives` array, in order, without the planning numbers.

## Ancient Greece: read an Athenian agenda

**`audience`** — For readers who know what a vote is and are new to how the Athenian Assembly worked.

**`description`**

Edit a museum label so that each claim about a decision in Athens has evidence.

- Identify two requirements for a vote in the Assembly.
- Distinguish an agenda entry from a record of the result.

**Topic: Before the vote.** A proposal can appear on the agenda without ever coming to a vote. No prerequisite Topics.

1. Identify the Council’s role before a vote.
2. Name the officials who put a question on the agenda.
3. Explain why an agenda entry alone cannot establish approval.

**Lessons.** In “Who prepares a question?” (1, 2), match the two actions in the [last sentence of Part 45, _The Athenian Constitution_, translated by F. G. Kenyon](https://classics.mit.edu/Aristotle/athenian_const.3.3.html) to the Council and the Prytanes. Swap the actors in a draft caption and ask readers to correct it. Quiz them on each role. In “Did the Assembly approve the repair?” (3), test a museum label against an imaginary agenda. Diagram two possible results. Ask which claim the source supports and which additional evidence would settle the question. For optional practice, give the reader a different label to revise and justify (`explain`). See the [worked Lesson](reference-topic.md).

## Node.js: copy a CSV file

**`audience`** — For developers who know basic JavaScript and have never used Node.js file streams.

**`description`**

Build a piece-by-piece copy of a CSV file and verify its contents.

- Read a CSV file in chunks.
- Reassemble the same row in a second file.

| Topic       | Objectives                                                                                  | Lessons                                     | Track Exercise kind                                     | Diagram                | Link                                                                                                                                                                             | Prerequisite Topics |
| ----------- | ------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Read pieces | 1. Identify the source. 2. Trace the chunks in order. 3. Locate the newline within a chunk. | Open the file (1). Mark the cuts (2, 3).    | Explain the cut between chunks (`explain`).             | File → reader → loop   | [File reader](https://nodejs.org/docs/latest-v26.x/api/fs.html#fscreatereadstreampath-options): find the default encoding and note how to request text.                          | None                |
| Copy pieces | 1. Identify the destination. 2. Write pieces in sequence. 3. Verify the finished row.       | Send the pieces (1, 2). Check the copy (3). | Write a two-piece copy and compare the files (`write`). | Reader → writer → copy | [Ending a write](https://nodejs.org/docs/latest-v26.x/api/stream.html#writableendchunk-encoding-callback): find what ending signals and note whether it can carry a final chunk. | Read pieces         |

Add a TopicEdge from prerequisite to dependent only when the learner needs the earlier concept to understand the later one. Here the copy consumes the ordered chunks that the first Topic teaches the learner to identify. Teaching order alone does not justify an edge. Check that learners can reconstruct the row after the chunk size changes. The cut may move, but preserving every chunk in order keeps the same bytes. This is the handoff the second Topic needs.
