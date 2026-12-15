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
      "markdown": "You saw that a stream gives you data in chunks. Your log has a single CSV row with two entries, “ok” and “no”, separated by a comma and followed by a newline. You want a second file with exactly that row. Who gives you the pieces and who takes them?"
    },
    {
      "type": "exercise",
      "kind": "predict",
      "title": "Mark the cut",
      "prompt": "The file contains the single row ok,no followed by one newline. Predict each piece printed when the reader takes three bytes at a time. Include the comma and newline in your answer.",
      "starterCode": "import { createReadStream } from 'node:fs';\nconst input = createReadStream('log.csv', { encoding: 'utf8', highWaterMark: 3 });\nfor await (const chunk of input) {\n  console.log(JSON.stringify(chunk));\n}",
      "language": "js",
      "hints": ["Number the six ASCII bytes, including the newline."],
      "solution": "The first printed piece is `\"ok,\"`. The second is `\"no\\n\"`. Each takes three bytes. The cut comes from reading the file in pieces."
    },
    {
      "type": "code",
      "title": "read.mjs",
      "language": "js",
      "runnable": true,
      "runtime": "node-26",
      "explanation": "Look for the character at the end of each piece.",
      "entry": "read.mjs",
      "files": [
        {
          "path": "read.mjs",
          "code": "import { createReadStream } from 'node:fs';\nconst input = createReadStream('log.csv', { encoding: 'utf8', highWaterMark: 3 });\nfor await (const chunk of input) {\n  console.log(JSON.stringify(chunk));\n}",
          "notes": [
            {
              "from": 1,
              "to": 2,
              "text": "Open `log.csv` as text. The three-byte setting makes the cut visible because each character here takes one byte."
            },
            {
              "from": 3,
              "to": 5,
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
      "markdown": "The file stream playing this role is a **Readable**. Each time the loop asks for another piece, it reads from the same source. You could erase the line that prints each piece and the loop would still read the whole row. Printing shows you what the source supplied."
    },
    {
      "type": "code",
      "title": "write.mjs",
      "language": "js",
      "runnable": true,
      "runtime": "node-26",
      "explanation": "The writer sends both pieces to a file, so the console stays empty.",
      "code": "import { createWriteStream } from 'node:fs';\nconst output = createWriteStream('copy.csv');\noutput.write('ok,');\noutput.write('no\\n');\noutput.end();",
      "notes": [
        {
          "from": 1,
          "to": 2,
          "text": "Open `copy.csv` in the working directory as the destination."
        },
        {
          "from": 3,
          "to": 4,
          "text": "Each `write` queues a piece after the previous one. The second piece includes the newline."
        },
        {
          "line": 5,
          "text": "Calling `end` tells the stream to finish the queued writes. The copy contains one row, `ok,no`, followed by a newline."
        }
      ]
    },
    {
      "type": "theory",
      "title": "Name the destination",
      "markdown": "The stream you opened for the copy is a **Writable**. It accepts the pieces in the order you send them. Look at where the newline came from in this copy. The second write supplied that character along with the letters. Ending the stream tells the destination that it has received the last piece."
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
          "explanation": "The loop reads chunks from a Readable."
        },
        {
          "prompt": "Where do the two pieces sent to the destination appear?",
          "options": [
            {
              "text": "In the console",
              "feedback": "Neither write asks the console to print anything."
            },
            {
              "text": "In the copy",
              "feedback": "Yes. Both writes use the stream opened for the copy."
            }
          ],
          "correctIndex": 1,
          "explanation": "The destination receives the pieces in order."
        },
        {
          "prompt": "What tells the destination that you have sent the whole row?",
          "options": [
            {
              "text": "Writing its newline",
              "feedback": "The newline is just another character in the row."
            },
            {
              "text": "Ending the stream",
              "feedback": "Yes. Ending signals that all the pieces have been sent."
            }
          ],
          "correctIndex": 1,
          "explanation": "Ending lets the stream finish the queued writes."
        }
      ]
    },
    {
      "type": "callout",
      "title": "Try it today",
      "variant": "tip",
      "markdown": "Print each chunk with `JSON.stringify` when you compare a copy with its input. The surrounding quotes expose a missing newline."
    },
    {
      "type": "theory",
      "title": "Check your result",
      "markdown": "- The two printed pieces join to make the original row.\n- The copy contains the comma and the final newline.\n- The copy program finishes without printing a row to the console.\n\nIn the next Lesson you will change a chunk on its way to the copy."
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
      "type": "exercise",
      "kind": "predict",
      "title": "Predict the returned piece",
      "prompt": "Write the three characters you expect to reach the copy. What happens to the comma?",
      "language": "js",
      "starterCode": "import { Transform } from 'node:stream';\nconst upper = new Transform({\n  transform(chunk, encoding, callback) {\n    callback(null, String(chunk).toUpperCase());\n  }\n});\nupper.write('ok,');\nupper.end();\nfor await (const chunk of upper) {\n  console.log(String(chunk));\n}",
      "solution": "The program prints `OK,`. The letters change to capitals and the comma stays in place."
    },
    {
      "type": "code",
      "title": "upper.mjs",
      "language": "js",
      "runnable": true,
      "runtime": "node-26",
      "explanation": "Compare the letters and the comma with your prediction.",
      "code": "import { Transform } from 'node:stream';\nconst upper = new Transform({\n  transform(chunk, encoding, callback) {\n    callback(null, String(chunk).toUpperCase());\n  }\n});\nupper.write('ok,');\nupper.end();\nfor await (const chunk of upper) {\n  console.log(String(chunk));\n}",
      "notes": [
        {
          "from": 1,
          "to": 3,
          "text": "Create the middle step. For each incoming chunk, Node supplies the chunk, its encoding information and a **callback**, a function you call once when that chunk is done."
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
          "text": "Read the output and print `OK,`. The comma stays in place."
        }
      ]
    },
    {
      "type": "theory",
      "title": "Name the middle step",
      "markdown": "A **Transform** is a stream whose output comes from its input. In the example you can account for every character you read back by pointing to a character you sent in. If the first chunk were `no,` instead, the same step would return `NO,` with the comma still in place."
    },
    {
      "type": "theory",
      "title": "Two independent directions",
      "markdown": "A socket lets you send the CSV to another program and read its reply. That makes the socket a **Duplex**, a stream with a writable side and a readable side. The other program might reply with a receipt number. To predict what comes back, you need to know what that program does with the row."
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
          "explanation": "The Transform takes a chunk and supplies its uppercase version."
        },
        {
          "prompt": "What should the uppercase step report after changing one chunk successfully?",
          "options": [
            {
              "text": "Success and the changed chunk",
              "feedback": "Yes. The callback reports both together."
            },
            {
              "text": "An error and the changed chunk",
              "feedback": "An error reports a failed chunk."
            }
          ],
          "correctIndex": 0,
          "explanation": "Call the callback once with null and the output."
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
          "explanation": "The socket supports reading and writing in separate directions."
        }
      ]
    },
    {
      "type": "callout",
      "title": "Try it today",
      "variant": "tip",
      "markdown": "Send one chunk with punctuation through the middle step on its own. Compare the returned text character by character before adding the file destination."
    },
    {
      "type": "theory",
      "title": "Check your result",
      "markdown": "- Sending `ok,` gives you `OK,` with the comma intact.\n- You can point to the single callback call that supplies that result.\n- You can trace the socket’s reply arrow without passing through the uppercase step.\n\nIn the next Lesson you will join the file reader, uppercase step and file writer."
    }
  ]
}
```
