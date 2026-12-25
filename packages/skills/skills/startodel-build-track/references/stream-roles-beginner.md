# Four stream roles in a CSV copy

For developers who know basic JavaScript and are new to Node.js streams. The previous Lesson read a file in chunks with `for await`. Split the four roles into two Lessons so each example has room for a trace and each new role has its own introduction. The second Lesson changes one chunk in isolation.

The first Code Block group includes `log.csv` with the ASCII row `ok,no` and one LF newline. The writer creates `copy.csv` in its own run.

Track Sources: [file readers](https://nodejs.org/docs/latest-v26.x/api/fs.html#fscreatereadstreampath-options), [file writers](https://nodejs.org/docs/latest-v26.x/api/fs.html#fscreatewritestreampath-options), [stream roles](https://nodejs.org/docs/latest-v26.x/api/stream.html#types-of-streams) and [processing a Transform chunk](https://nodejs.org/docs/latest-v26.x/api/stream.html#transform_transformchunk-encoding-callback).

## Take and give

```json
{
  "title": "Who gives you the CSV and who takes it?",
  "terms": [
    {
      "term": "Readable",
      "definition": "A stream you can read chunks from."
    },
    {
      "term": "Writable",
      "definition": "A stream you can write chunks to."
    }
  ],
  "blocks": [
    {
      "type": "theory",
      "title": "Follow one row",
      "markdown": "Your log has a single CSV row with two entries, “ok” and “no”, separated by a comma and followed by a newline. You want a second file with exactly that row. Who gives you the pieces and who takes them?\n\nEach character here takes one byte. The reader takes three bytes at a time. The printed pieces appear in quotes, with `\\n` marking the newline."
    },
    {
      "type": "code",
      "title": "read.mjs",
      "expectedOutput": "\"ok,\"\n\"no\\n\"\n",
      "prediction": "Which pieces print when the reader takes three bytes at a time? Include the comma and newline.",
      "language": "js",
      "runnable": true,
      "mode": "predict-output",
      "runtime": "node-26",
      "explanation": "The comma ends the first piece. `JSON.stringify` makes the newline in the second piece visible as `\\n`.",
      "entry": "read.mjs",
      "files": [
        {
          "path": "read.mjs",
          "code": "import { createReadStream } from 'node:fs';\nconst input = createReadStream('log.csv', {\n  encoding: 'utf8',\n  highWaterMark: 3\n});\nfor await (const chunk of input) {\n  console.log(JSON.stringify(chunk));\n}",
          "notes": [
            {
              "from": 1,
              "to": 5,
              "text": "Open `log.csv` as text. Here `highWaterMark` sets the read size to three bytes."
            },
            {
              "from": 6,
              "to": 8,
              "text": "Each pass waits for a piece, calls it `chunk` and prints it in quotes. You see `\"ok,\"` and then `\"no\\n\"`. The quotes expose the newline."
            }
          ]
        },
        {
          "path": "log.csv",
          "code": "ok,no\n",
          "notes": [
            {
              "line": 1,
              "text": "The comma is the third byte. Its position puts it at the end of the first piece. The newline is the sixth byte."
            }
          ]
        }
      ]
    },
    {
      "type": "theory",
      "title": "Name the source",
      "markdown": "A **Readable** supplies chunks. Here the loop gets `\"ok,\"` and then `\"no\\n\"`. The cut falls after the comma because it happens to be the third byte. With a two-byte cut the same row would arrive as `\"ok\"`, `\",n\"` and `\"o\\n\"`."
    },
    {
      "type": "code",
      "title": "write.mjs",
      "expectedOutput": "\"ok,no\\n\"\n",
      "language": "js",
      "runnable": true,
      "mode": "run-only",
      "runtime": "node-26",
      "explanation": "To check whether the writer preserved the newline, compare the finished row with the two pieces sent to it.",
      "code": "import { createWriteStream, readFileSync } from 'node:fs';\nimport { finished } from 'node:stream/promises';\nconst output = createWriteStream('copy.csv');\noutput.write('ok,');\noutput.write('no\\n');\noutput.end();\nawait finished(output);\nconst copy = readFileSync('copy.csv', 'utf8');\nconsole.log(JSON.stringify(copy));",
      "notes": [
        {
          "from": 1,
          "to": 3,
          "text": "Open `copy.csv` for writing. The `finished` helper lets us wait for the writer."
        },
        {
          "from": 4,
          "to": 5,
          "text": "Queue the pieces in order. The second piece supplies the newline."
        },
        {
          "from": 6,
          "to": 7,
          "text": "`end()` signals that no more data is coming. `await finished(output)` waits for the queued writes to finish."
        },
        {
          "from": 8,
          "to": 9,
          "text": "Only then does `readFileSync` read the file as text. The program prints it in quotes. The `\\n` inside the quotes belongs to the file."
        }
      ]
    },
    {
      "type": "theory",
      "title": "How do we know the copy is complete?",
      "markdown": "A **Writable** accepts chunks in order. If you send `\"ok,\"` and then `\"no\\n\"`, each `write` queues a piece for the file. Once both writes finish, the file contains `\"ok,no\\n\"`. The newline ends the row, but the writer can still accept another row. Calling `end()` tells the writer that no more pieces are coming."
    },
    {
      "type": "theory",
      "title": "A missing newline",
      "markdown": "Suppose the second piece is just `\"no\"` and we still call `end()`. Is the copy complete? Explain how you can tell.\n\nThe writer finishes, but the file contains `\"ok,no\"`. Ending the stream adds no characters. We needed the newline in the data to match the original row."
    },
    {
      "type": "quiz",
      "questions": [
        {
          "prompt": "Which role supplies chunks from the original CSV?",
          "options": [
            {
              "text": "Readable",
              "feedback": "Yes. The file reader gives the loop its next piece."
            },
            {
              "text": "Writable",
              "feedback": "The destination accepts pieces you already have."
            }
          ],
          "correctIndex": 0,
          "explanation": "The loop reads chunks from a Readable.",
          "variants": [
            {
              "prompt": "The read size changes from three bytes to two. Which stream role still supplies the pieces to the loop?"
            }
          ]
        },
        {
          "prompt": "A file writer gets `\"ok\"`, `\",n\"` and `\"o\"` in that order. What does the file contain after the writer finishes?",
          "options": [
            {
              "text": "`\"ok,no\\n\"`",
              "feedback": "The writer received no newline. Finishing the stream cannot supply one."
            },
            {
              "text": "`\"ok,no\"`",
              "feedback": "Yes. The writer joins the pieces exactly as supplied."
            }
          ],
          "correctIndex": 1,
          "explanation": "The cut can fall anywhere. Only characters in the pieces reach the file.",
          "variants": [
            {
              "prompt": "The writer receives `\"ok,\"` and `\"no\"`. It finishes successfully. What does the file contain?"
            }
          ]
        },
        {
          "prompt": "What tells a file writer that no more rows are coming?",
          "options": [
            {
              "text": "Writing a newline",
              "feedback": "The newline is just another character in the row."
            },
            {
              "text": "Ending the stream",
              "feedback": "Yes. Ending signals that all the pieces have been sent."
            }
          ],
          "correctIndex": 1,
          "explanation": "Ending lets the stream finish the queued writes.",
          "variants": [
            {
              "prompt": "You send two rows to a writer, each with a newline. What signals that a third row will never arrive?"
            }
          ]
        }
      ]
    },
    {
      "type": "callout",
      "title": "Try it today",
      "variant": "tip",
      "markdown": "Print each chunk with `JSON.stringify` when you compare a copy with its input. The surrounding quotes expose a missing newline."
    }
  ]
}
```

## Change and exchange

```json
{
  "title": "Change one CSV chunk on its way to the copy",
  "terms": [
    {
      "term": "callback",
      "definition": "Here, the function supplied by the stream to report the result of processing one chunk."
    },
    {
      "term": "Transform",
      "definition": "A stream that takes input and gives you output derived from that input."
    },
    {
      "term": "Duplex",
      "definition": "A stream with both a readable side and a writable side. The two sides can carry independent data."
    }
  ],
  "blocks": [
    {
      "type": "theory",
      "title": "Keep the comma",
      "markdown": "You can already copy the row by sending the pieces to the destination in order. Now the copy needs capital letters, and the comma still has to separate the two entries. Use just the first piece, `ok,`, to check what the middle step does to letters and punctuation."
    },
    {
      "type": "code",
      "title": "upper.mjs",
      "expectedOutput": "OK,\n",
      "prediction": "Which three characters does the loop read from the stream?",
      "language": "js",
      "runnable": true,
      "mode": "predict-output",
      "runtime": "node-26",
      "explanation": "The loop reads `OK,`. The log adds a line break when printing it.",
      "code": "import { Transform } from 'node:stream';\nconst upper = new Transform({\n  transform(chunk, encoding, callback) {\n    callback(null, String(chunk).toUpperCase());\n  }\n});\nupper.write('ok,');\nupper.end();\nfor await (const chunk of upper) {\n  console.log(String(chunk));\n}",
      "notes": [
        {
          "from": 1,
          "to": 3,
          "text": "Create the middle step. For each incoming chunk, Node.js supplies the chunk, its encoding information and a **callback**, a function you call once when that chunk is done."
        },
        {
          "line": 4,
          "text": "Convert the bytes to text and uppercase the letters. In `callback(null, output)`, the first argument means success and the second supplies the changed chunk. On failure call `callback(error)`."
        },
        {
          "from": 7,
          "to": 8,
          "text": "Write one piece and end the input."
        },
        {
          "from": 9,
          "to": 11,
          "text": "Read the output as text. The comma survives because uppercasing changes only letters here."
        }
      ]
    },
    {
      "type": "theory",
      "title": "Name the middle step",
      "markdown": "A **Transform** produces output from its input. Here `write` supplies `ok,`. Node.js calls `transform` with that chunk and a **callback**, a function you call once to report the result. `String(chunk)` turns the bytes into text. Uppercasing changes the letters and leaves the comma alone.\n\nIn `callback(null, output)`, `null` means success and the second argument gives the loop the changed text, `OK,`. The line break comes from `console.log`. It was never in the chunk."
    },
    {
      "type": "theory",
      "title": "What reaches the reader?",
      "markdown": "What would the loop read if we changed only that call to `callback(null)`? Explain why.\n\nThe call still reports success, but now it supplies no output. In this example the loop has nothing to print."
    },
    {
      "type": "theory",
      "title": "Two directions",
      "markdown": "A socket lets you send the CSV to another program and read its reply. A stream with both a writable and a readable side is a **Duplex**. A Transform is one kind of Duplex. A socket can carry an independent reply, such as a receipt number. The row alone cannot tell you what the other program will send back."
    },
    {
      "type": "diagram",
      "title": "Follow the CSV in each direction",
      "source": "flowchart LR\n  R[Readable file] --> T[Transform to uppercase] --> W[Writable copy]\n  App -->|send CSV| S[Duplex socket]\n  S -->|receive reply| App",
      "caption": "The file supplies chunks. The uppercase step produces changed chunks for the copy to accept. On a Duplex socket the sent CSV and the received reply can be independent."
    },
    {
      "type": "link",
      "title": "Node.js 26: types of streams",
      "url": "https://nodejs.org/docs/latest-v26.x/api/stream.html#types-of-streams",
      "note": "Find the file functions and the socket in the examples. Label the arrows in your CSV diagram with the roles listed there."
    },
    {
      "type": "quiz",
      "questions": [
        {
          "prompt": "Which role changes the letters between the original CSV and its copy?",
          "options": [
            {
              "text": "Writable",
              "feedback": "The file destination accepts the changed text."
            },
            {
              "text": "Transform",
              "feedback": "Yes. Its output comes from changing its input."
            }
          ],
          "correctIndex": 1,
          "explanation": "A Transform produces changed output from its input.",
          "variants": [
            {
              "prompt": "A copy needs lowercase letters with the comma left in place. Which role produces the changed pieces?"
            }
          ]
        },
        {
          "prompt": "A Transform computes uppercase text but only calls `callback(null)`. It sends nothing else. What reaches the reader?",
          "options": [
            {
              "text": "No chunk",
              "feedback": "Yes. The call reports success but supplies no output."
            },
            {
              "text": "The changed chunk",
              "feedback": "Changing the text locally does not send it to the reader."
            }
          ],
          "correctIndex": 0,
          "explanation": "The second argument carries output. The first reports whether processing failed.",
          "variants": [
            {
              "prompt": "A Transform removes a comma and stores the result locally. Its only signal to the stream is `callback(null)`. What reaches the reader?"
            }
          ]
        },
        {
          "prompt": "The socket sends your CSV and receives an independent reply. Which role describes it?",
          "options": [
            {
              "text": "A Transform of the CSV",
              "feedback": "The reply need not be derived from the CSV bytes."
            },
            {
              "text": "A Duplex connection",
              "feedback": "Yes. The sent and received text can be independent."
            }
          ],
          "correctIndex": 1,
          "explanation": "The socket supports reading and writing in separate directions.",
          "variants": [
            {
              "prompt": "A program sends two different rows over a socket and gets the same receipt number both times. Which role allows an independent reply?"
            }
          ]
        }
      ]
    },
    {
      "type": "callout",
      "title": "Try it today",
      "variant": "tip",
      "markdown": "Send one chunk with punctuation through the middle step on its own. Compare the returned text character by character before adding the file destination."
    }
  ]
}
```
