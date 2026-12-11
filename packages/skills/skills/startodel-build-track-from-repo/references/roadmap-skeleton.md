# Plan a Track from its outcomes

| Track field                 | Template                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `description` lead          | One or two sentences, up to 200 characters total. Name the result the learner can demonstrate. |
| `audience`                  | For [learners] who know [prerequisites] and are new to [subject].                              |
| `description` outcomes list | Two to six flat Markdown bullets, each naming something the learner will do.                   |

| Topic   | Objectives (3–6, verb + object)        | Lessons (one per objective cluster) | Practice (Exercise kind) | Diagram                | Link (primary section and task) | Prerequisite Topics                    |
| ------- | -------------------------------------- | ----------------------------------- | ------------------------ | ---------------------- | ------------------------------- | -------------------------------------- |
| [Topic] | [Observable objectives for this Topic] | [Title → objectives]                | [Action and kind]        | [Relationship to draw] | [What to find and record]       | [Topics needed to understand this one] |

Use the Topic summary for one short plain-text sentence about the problem or core mental model. Save each planned objective as one item in that Topic’s `objectives` array, in order, without the planning numbers.

## Filled example

**`audience`** — For developers who know basic JavaScript and have never used Node.js file streams.

**`description`**

Build a piece-by-piece copy of a CSV file and verify its contents.

- Read a CSV file in chunks.
- Reassemble the same row in a second file.

| Topic       | Objectives                                                                                  | Lessons                                     | Practice (Exercise kind)                                | Diagram                | Link                                                                                                                                                                             | Prerequisite Topics |
| ----------- | ------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Read pieces | 1. Identify the source. 2. Trace the chunks in order. 3. Locate the newline within a chunk. | Open the file (1). Mark the cuts (2, 3).    | Predict the two printed chunks (`predict`).             | File → reader → loop   | [File reader](https://nodejs.org/docs/latest-v26.x/api/fs.html#fscreatereadstreampath-options): find the default encoding and note how to request text.                          | None                |
| Copy pieces | 1. Identify the destination. 2. Write pieces in sequence. 3. Verify the finished row.       | Send the pieces (1, 2). Check the copy (3). | Write a two-piece copy and compare the files (`write`). | Reader → writer → copy | [Ending a write](https://nodejs.org/docs/latest-v26.x/api/stream.html#writableendchunk-encoding-callback): find what ending signals and note whether it can carry a final chunk. | Read pieces         |

Add a TopicEdge from prerequisite to dependent only when the learner needs the earlier concept to understand the later one. Here the copy consumes the ordered chunks that the first Topic teaches the learner to identify. Teaching order alone does not justify an edge. In each cluster, locate the teaching, worked example, practice and Quiz for every objective before calling the Topic ready.
