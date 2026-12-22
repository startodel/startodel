# Reference Topics: an Athenian agenda and a Node.js stream

## Ancient Greece: an agenda and a vote

This is Lesson 2 of “Before the vote” in the [roadmap](roadmap-skeleton.md). The first Lesson identified the Council and the Prytanes. Now ask what the agenda can establish. Include [Aristotle, _The Athenian Constitution_, Part 45, translated by F. G. Kenyon, Internet Classics Archive](https://classics.mit.edu/Aristotle/athenian_const.3.3.html) in Track Sources. The labels below are invented for practice, not excerpts. Pass the Topic id alongside these fields to `create_lesson`.

```json
{
  "title": "Did the Assembly approve the repair?",
  "terms": [
    {
      "term": "agenda",
      "definition": "A list of questions for a meeting to consider."
    },
    {
      "term": "necessary condition",
      "definition": "Something that must be true for another event to happen."
    }
  ],
  "blocks": [
    {
      "type": "theory",
      "title": "A claim in a museum label",
      "markdown": "You’ve seen that the Council considered proposals before a vote in the Athenian Assembly. Imagine a museum label that says the Assembly approved a repair to a fountain. Your only evidence is an agenda, a list of questions for the meeting. It includes the repair. How much of the label can you keep?"
    },
    {
      "type": "link",
      "title": "The Athenian Constitution, Part 45 (F. G. Kenyon, trans.)",
      "url": "https://classics.mit.edu/Aristotle/athenian_const.3.3.html",
      "note": "Read the last sentence of Part 45. Find the word “programme” and identify who puts the question there. Does the sentence report any particular decision?"
    },
    {
      "type": "theory",
      "title": "What the passage establishes",
      "markdown": "In this translation, “programme” means the agenda. The Prytanes, the officials who put questions on it, must list the proposal before the Assembly can vote. The passage describes a rule. The fountain case is imaginary."
    },
    {
      "type": "comparison",
      "title": "Edit the label to match the evidence",
      "language": "text",
      "labels": "before-after",
      "before": "The Assembly approved repairs to the fountain.",
      "after": "The agenda listed a proposal to repair the fountain.",
      "explanation": "“Approved” claims a result. “Listed” identifies the action the agenda records. The same entry would fit a proposal that later failed."
    },
    {
      "type": "diagram",
      "title": "Two possible results",
      "source": "flowchart LR\n  A[Listed proposal] --> B{If put to a vote}\n  B --> C[Approved]\n  B --> D[Rejected]",
      "caption": "If a vote took place, either result would fit the agenda. The entry alone cannot even tell us whether the vote happened."
    },
    {
      "type": "theory",
      "title": "A necessary condition",
      "markdown": "A necessary condition is something that must be true for another event to happen. A vote required an agenda entry. Finding that entry cannot prove a vote took place. To say the repair passed, look for a record of the decision on that proposal."
    },
    {
      "type": "quiz",
      "questions": [
        {
          "prompt": "An Athenian agenda lists a fountain repair. What does that entry establish?",
          "options": [
            {
              "text": "The repair was proposed.",
              "feedback": "Yes. The proposal appears on the list."
            },
            {
              "text": "The repair was rejected.",
              "feedback": "Rejection would be a decision. The entry gives no result."
            }
          ],
          "correctIndex": 0,
          "explanation": "The agenda records a question for consideration."
        },
        {
          "prompt": "Which extra evidence would support the claim that the Assembly approved the fountain repair?",
          "options": [
            {
              "text": "A second copy of the agenda",
              "feedback": "Both copies could exist even if no vote took place."
            },
            {
              "text": "A record of a vote in favor",
              "feedback": "Yes, if the record identifies that same repair."
            }
          ],
          "correctIndex": 1,
          "explanation": "A claim about approval needs evidence of the outcome."
        }
      ]
    },
    {
      "type": "callout",
      "variant": "tip",
      "title": "Check the verb",
      "markdown": "Underline the verb in a label. For “approved,” look for a record of the decision; an agenda supports “proposed,” even when it names the same project."
    }
  ]
}
```

### Optional written practice

After saving the Lesson, call `create_track_exercise` with the Track id, the saved Lesson id in `unlockedBy` and this `body`. Call `validate_exercise` with the returned `exerciseId`. For `explain`, it checks structure, including the rubric. Read the learner’s own words against each criterion. There is nothing for the Runner to execute.

```json
{
  "type": "exercise",
  "kind": "explain",
  "title": "Edit a claim about a new well",
  "introduction": "In a second imaginary case, an agenda lists a new well. A label says the Assembly rejected it.",
  "statement": {
    "goal": "Revise the label and justify your wording.",
    "requirements": [
      "Write one sentence the agenda supports.",
      "Explain why the original claim needs another source and name the evidence you would seek."
    ],
    "examples": [],
    "constraints": ["Use only the supplied agenda entry for your revised claim."],
    "estimatedMinutes": 5
  },
  "difficulty": "easy",
  "capstone": false,
  "files": [],
  "checks": [],
  "hints": [
    {
      "tier": "nudge",
      "text": "Which verb on the label gives a result?"
    },
    {
      "tier": "concept",
      "text": "An item can appear on the list whatever the outcome."
    },
    {
      "tier": "near-solution",
      "text": "Begin with “The agenda listed…” and name a record that could show rejection."
    }
  ],
  "rubric": [
    "Identifies the well as a proposal without claiming a vote or a result.",
    "Explains why listing alone does not establish rejection.",
    "Names evidence recording the decision on this proposal."
  ],
  "explanation": "The agenda listed a proposal for a well. It could have been approved, rejected or never put to a vote. A record that the Assembly voted against this proposal would support the original label."
}
```

## Node.js: follow a CSV through four stream roles

For beginners who know basic JavaScript and have read text chunks with `for await`. Use a file named `log.csv` containing the ASCII text `ok,no` followed by one LF newline. The Capstone changes the row and cuts through a word.

### Topic summary and objectives

Write the Topic summary as one short plain-text sentence naming the problem the Topic solves or its core mental model. Use no Markdown, lists or line breaks. Leave out Lesson outlines and openings such as “you will understand”, “you will learn” or “you will be able to”. In `objectives`, give 3–6 distinct, verifiable outcomes the learner can demonstrate after the Topic, one plain-text action per item, without repeating the summary.

```json
{
  "slug": "csv-stream-roles",
  "title": "Four stream roles",
  "summary": "The direction of data flow determines the role of each stream in a CSV pipeline.",
  "objectives": [
    "Trace the chunks a Readable file supplies.",
    "Reconstruct the CSV row in a Writable file.",
    "Choose a Transform for an uppercase copy and distinguish it from a Duplex reply."
  ]
}
```

### Three Lessons

- **Who supplies the row?** Use the reader from the file example. Make each cut visible and explain why it can divide one row. A Prediction is useful if readers might reasonably expect whole rows. Ask what changing the cut leaves unchanged.
- **Who takes the pieces?** Carry those same pieces into a fixed `run-only` demonstration. The writer receives them in order. Compare a copy missing its newline with the original. Ask how the writer can finish even when the last character is missing. The Link is optional follow-up reading.
- **Where do the letters change?** Trace one input through the arrows in the Diagram. The uppercase copy depends on the characters sent. A reply from a different program could be a receipt number instead. Ask whether knowing the input alone determines that reply and why. Use the practical tip below only if readers need a way to inspect the middle step.

### Selected Blocks in teaching order

In Lesson 1 use the [runnable file reader](stream-roles-beginner.md) with its CSV input and Code Notes. The group has one `prediction` asking which pieces print and where the newline falls.

In Lesson 2 the documentation is an activity. Keep this section in Track Sources as well.

```json
{
  "type": "link",
  "title": "Node.js 26: stream types",
  "url": "https://nodejs.org/docs/latest-v26.x/api/stream.html#types-of-streams",
  "note": "Find the stream returned by each file-opening function. Note which one supplies the CSV and which one accepts its copy."
}
```

In Lesson 3 the arrows distinguish a result derived from the CSV from an independent reply.

```json
{
  "type": "diagram",
  "title": "Follow the CSV in each direction",
  "source": "flowchart LR\n  R[Readable file] --> T[Transform to uppercase] --> W[Writable copy]\n  App -->|send CSV| S[Duplex socket]\n  S -->|receive reply| App",
  "caption": "The file supplies chunks. The uppercase step produces changed chunks for the copy to accept. On a Duplex socket the sent CSV and the received reply can be independent."
}
```

After saving all three Lessons, pass their ids in `unlockedBy`, the Track id and this Capstone as the `body` of `create_track_exercise`. The new cut divides a field. Can the learner still account for every character and decide whether a different middle step would preserve the row?

Leave `statement.examples` empty. Only `write` and `fix` Steps run those examples. Call `validate_exercise` with the saved `exerciseId` to check the `predict` solution against exact output with empty input. For `explain`, it checks the rubric’s structure. Read the learner’s reasoning against the criteria yourself.

```json
{
  "type": "exercise",
  "title": "Check a shipping label export",
  "introduction": "A warehouse copies a CSV file to a label printer. The printer needs the same row in uppercase. The reader splits a word across two chunks. The program uses those pieces directly and prints the result in place of sending it to the printer.",
  "statement": {
    "goal": "Decide whether each proposed middle step will deliver the required row.",
    "requirements": [
      "Give the exact output of the uppercase program.",
      "Explain what a replacement service would have to guarantee."
    ],
    "examples": [],
    "constraints": ["Preserve the order, comma and final newline."],
    "estimatedMinutes": 16
  },
  "difficulty": "medium",
  "capstone": true,
  "steps": [
    {
      "id": "row",
      "kind": "predict",
      "instructions": "What does the program print? Each `process.stdout.write` sends its text as supplied. Enter the actual line break at the end.",
      "files": [
        {
          "path": "upper.mjs",
          "role": "readonly",
          "content": "const chunks = ['box,e', 'ast\\n'];\nfor (const part of chunks) {\n  process.stdout.write(part.toUpperCase());\n}"
        },
        {
          "path": "row.txt",
          "role": "solution",
          "content": "BOX,EAST\n"
        }
      ],
      "hints": [
        {
          "tier": "nudge",
          "text": "A chunk can split a word. The writer receives the characters in the order sent."
        },
        {
          "tier": "concept",
          "text": "Find where the first chunk ends. Does the write operation add anything there?"
        },
        {
          "tier": "near-solution",
          "text": "Mark the last letter in the first chunk. Then trace the first character written after it."
        }
      ],
      "explanation": "The first write sends `BOX,E`. The next sends `AST` and one newline. The cut adds no spaces or line breaks, so the two writes form one row."
    },
    {
      "id": "roles",
      "kind": "explain",
      "instructions": "Name the stream roles you would use to read the file, change the letters and send the row to the printer. A team wants to send the same row over a socket and print whatever comes back. What must the service promise? Give a possible successful reply that would spoil the label and explain why.",
      "hints": [
        {
          "tier": "nudge",
          "text": "A stream can have both a writing side and a reading side. To know how they relate, look for a rule connecting the input to the output."
        },
        {
          "tier": "concept",
          "text": "Which part of the original path guarantees the letters on the label? What do you know about the service’s reply?"
        },
        {
          "tier": "near-solution",
          "text": "Start with the exact text the printer needs. Compare it with what you can infer just from a successful exchange."
        }
      ],
      "rubric": [
        "Identifies the Readable source, uppercase Transform and Writable destination.",
        "Explains why a Duplex socket alone cannot guarantee an uppercase copy in order with the comma and newline intact.",
        "Gives a possible successful reply and identifies how it would change the label."
      ],
      "explanation": "The Readable supplies the pieces, the Transform uppercases them and the Writable sends them to the printer in order. A Duplex socket carries data both ways. The service must promise to return the same row in uppercase with the comma and newline intact. It could acknowledge a successful delivery with `RECEIVED` instead. That would print a status in place of the parcel and destination."
    }
  ]
}
```

The tip gives the learner a check they can repeat with a different input file.

```json
{
  "type": "callout",
  "title": "Try it today",
  "variant": "tip",
  "markdown": "Keep a six-byte CSV sample beside your copy program. Check its letters, comma and newline by hand after changing the middle step."
}
```
