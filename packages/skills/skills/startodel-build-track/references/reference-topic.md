# A reference Topic: follow a CSV through four stream roles

For beginners who know basic JavaScript and have read text chunks with `for await`. Use a file named `log.csv` containing the ASCII text `ok,no` followed by one LF newline. The capstone is a copy of the CSV with its letters uppercased.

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

| Lesson and objective             | Problem and prediction                                                                                                     | Example, trace and name                                                                                                                                                                   | Practice and close                                                                                                                                                                                                                                          |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who supplies the row? (1)        | Theory bridges from reading chunks. Use **Mark the cut** before the first Code Block so the learner commits to a boundary. | Code reads the six-byte file three bytes at a time. The next Theory Block traces each line and the two pieces. Name Readable in theory.                                                   | Quiz on the cut and the source. Tip: quote each piece when printing it. Recap the byte count, cut and newline, then ask where the pieces should go.                                                                                                         |
| Who takes the pieces? (2)        | Theory picks up the two pieces. Predict whether sending them separately adds a newline between them.                       | Code opens a file, writes both pieces and ends it. The next Theory Block traces their order in the copy. Name Writable, then use the Link activity to locate both file roles in the docs. | Quiz on the resulting row and the end signal. Exercise: explain which write supplied the newline. Tip: compare the last character of the two files. Recap the order, final newline and end signal, then introduce the need for capital letters.             |
| Where do the letters change? (3) | Theory starts with the unchanged copy. Predict the result of sending the first piece through an uppercase step.            | Code changes one chunk. The next Theory Block traces each line and the callback. Name Transform, then introduce Duplex through a socket. Use the Diagram to compare the two paths.        | Quiz on choosing the middle step and tracing its output. The checkpoint uses the whole row. Finish with the practical tip below and three checks: uppercase letters, unchanged comma, final newline. The next Lesson joins the three file-processing steps. |

## Selected Blocks in teaching order

The first prediction makes the learner mark the boundary before the code explains it. Its solution stays behind reveal.

```json
{
  "type": "exercise",
  "kind": "predict",
  "title": "Mark the cut",
  "prompt": "The file contains the single row ok,no followed by one newline. Predict each piece printed when the reader takes three bytes at a time. Include the comma and newline in your answer.",
  "starterCode": "import { createReadStream } from 'node:fs';\nconst input = createReadStream('log.csv', { encoding: 'utf8', highWaterMark: 3 });\nfor await (const chunk of input) {\n  console.log(JSON.stringify(chunk));\n}",
  "language": "js",
  "hints": ["Number the six ASCII bytes, including the newline."],
  "solution": "The first printed piece is `\"ok,\"`. The second is `\"no\\n\"`. Each takes three bytes. The cut comes from reading the file in pieces."
}
```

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

The final Exercise checks the capstone decision before the closing tip and recap.

```json
{
  "type": "exercise",
  "kind": "explain",
  "title": "Hand off the uppercase CSV copy",
  "prompt": "Your CSV file gives you the pieces `ok,` and `no\\n`. Sketch the route to a copy containing capital letters. Label the role at each step and write what reaches the copy. A teammate proposes replacing the middle step with a socket that returns independent replies. Explain what guarantee you would lose.",
  "hints": [
    "Which side supplies the original pieces? Which step promises output derived from its input?"
  ],
  "solution": "Readable file → uppercase Transform → Writable copy. The copy receives `OK,` and `NO\\n`, in that order. A Duplex socket can return a reply unrelated to what you sent. Being able to write to and read from it does not guarantee an uppercase copy."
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
