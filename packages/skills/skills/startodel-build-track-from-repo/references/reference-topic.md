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
      "markdown": "Underline the verb in a label. Try to point to a passage that supports that exact action."
    },
    {
      "type": "theory",
      "title": "Check your label",
      "markdown": "- The agenda names the proposal.\n- The proposal could still have failed.\n- A record of approval would support the stronger claim.\n\nTry the same check on a different proposal before you accept a claim about the result."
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
    "examples": [
      {
        "input": "A list of proposed repairs mentions a roof.",
        "output": "A roof repair was proposed. To claim it passed, look for a record of approval."
      }
    ],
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

For beginners who know basic JavaScript and have read text chunks with `for await`. Use a file named `log.csv` containing the ASCII text `ok,no` followed by one LF newline. The Capstone follows the CSV through an uppercase copy.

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

| Lesson and objective             | Problem and prediction                                                                   | Example, trace and name                                                                                                                                                                           | Practice and close                                                                                                                                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who supplies the row? (1)        | Theory bridges from reading chunks. Ask where the reader splits the row in `prediction`. | Code reads the six-byte file three bytes at a time. Code Notes trace the two pieces. Name Readable in theory.                                                                                     | Quiz on the cut and the source. Tip: quote each piece when printing it. Recap the byte count, cut and newline, then ask where the pieces should go.                                                                      |
| Who takes the pieces? (2)        | Show two writes and ask what the completed copy prints in `prediction`.                  | Code writes both pieces, ends the stream and prints the finished copy. Code Notes trace their order in the copy. Name Writable, then use the Link activity to locate both file roles in the docs. | Quiz on the resulting row and the end signal. Tip: compare the last character of the two files. Recap the order, final newline and end signal, then introduce the need for capital letters.                              |
| Where do the letters change? (3) | Ask which characters the uppercase step prints in `prediction`.                          | Code changes one chunk. Code Notes trace the callback. Name Transform, then introduce Duplex through a socket. Use the Diagram to compare the two paths.                                          | Quiz on choosing the middle step and tracing its output. Finish with the practical tip below and three checks: uppercase letters, unchanged comma, final newline. The next Lesson joins the three file-processing steps. |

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

After saving all three Lessons, pass their ids in `unlockedBy` and this Capstone as the `body` of `create_track_exercise`. The first Step checks a prediction with empty stdin. The example uses a different row so it does not give away the answer.

```json
{
  "type": "exercise",
  "title": "Hand off the uppercase CSV copy",
  "introduction": "Follow the row from the file through the uppercase step to its destination.",
  "statement": {
    "goal": "Show why the pipeline preserves the CSV row apart from letter case.",
    "requirements": ["Account for both pieces in order.", "Explain what a socket could change."],
    "examples": [
      {
        "input": "on,off\n",
        "output": "ON,OFF\n"
      }
    ],
    "constraints": ["Keep the comma and final newline."],
    "estimatedMinutes": 16
  },
  "difficulty": "medium",
  "capstone": true,
  "steps": [
    {
      "id": "row",
      "kind": "predict",
      "instructions": "Predict the exact output with empty input. Include the final newline.",
      "files": [
        {
          "path": "upper.mjs",
          "role": "readonly",
          "content": "import { readFileSync } from 'node:fs';\nconst row = readFileSync(0, 'utf8') || 'ok,no\\n';\nfor (const part of [row.slice(0, 3), row.slice(3)]) {\n  process.stdout.write(part.toUpperCase());\n}"
        },
        {
          "path": "row.txt",
          "role": "solution",
          "content": "OK,NO\n"
        }
      ],
      "checks": [],
      "hints": [
        {
          "tier": "nudge",
          "text": "Where is the newline?"
        },
        {
          "tier": "concept",
          "text": "Uppercasing leaves punctuation and whitespace alone."
        },
        {
          "tier": "near-solution",
          "text": "Join the two pieces without an extra separator."
        }
      ],
      "explanation": "Empty input selects the default row. The first piece ends with a comma. The second supplies the only newline."
    },
    {
      "id": "roles",
      "kind": "explain",
      "instructions": "Sketch the path from the original file to the copy. Label the stream roles and explain why replacing the middle step with a socket could break the guarantee.",
      "files": [],
      "checks": [],
      "hints": [
        {
          "tier": "nudge",
          "text": "Which step changes letters?"
        },
        {
          "tier": "concept",
          "text": "A Duplex can return an independent reply."
        },
        {
          "tier": "near-solution",
          "text": "Compare the promised row with a receipt number."
        }
      ],
      "rubric": [
        "Identify the source, transformation and destination.",
        "Give a possible reply that breaks the copy."
      ],
      "explanation": "Readable file → uppercase Transform → Writable copy. A Duplex socket could return a receipt number unrelated to the row."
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
