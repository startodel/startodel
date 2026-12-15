# A reference Topic: follow a CSV through four stream roles

For beginners who know basic JavaScript and have read text chunks with `for await`. Use a file named `log.csv` containing the ASCII text `ok,no` followed by one LF newline. The Capstone follows the CSV through an uppercase copy.

## Topic summary and objectives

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

## Three Lessons

| Lesson and objective             | Problem and prediction                                                                   | Example, trace and name                                                                                                                                                                           | Practice and close                                                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who supplies the row? (1)        | Theory bridges from reading chunks. Ask where the reader splits the row in `prediction`. | Code reads the six-byte file three bytes at a time. Code Notes trace the two pieces. Name Readable in theory.                                                                                     | Quiz on the cut and the source. Tip: quote each piece when printing it. Recap the byte count, cut and newline, then ask where the pieces should go.                                                                                                         |
| Who takes the pieces? (2)        | Show two writes and ask what the completed copy prints in `prediction`.                  | Code writes both pieces, ends the stream and prints the finished copy. Code Notes trace their order in the copy. Name Writable, then use the Link activity to locate both file roles in the docs. | Quiz on the resulting row and the end signal. Exercise: explain which write supplied the newline. Tip: compare the last character of the two files. Recap the order, final newline and end signal, then introduce the need for capital letters.             |
| Where do the letters change? (3) | Ask which characters the uppercase step prints in `prediction`.                          | Code changes one chunk. Code Notes trace the callback. Name Transform, then introduce Duplex through a socket. Use the Diagram to compare the two paths.                                          | Quiz on choosing the middle step and tracing its output. The checkpoint uses the whole row. Finish with the practical tip below and three checks: uppercase letters, unchanged comma, final newline. The next Lesson joins the three file-processing steps. |

## Selected Blocks in teaching order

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

Offer the Capstone before the closing tip and recap. The first Step checks a prediction with empty stdin. The example uses a different row so it does not give away the answer.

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
