# Exercise quality bar

Use `create_track_exercise` for new practice. When designing or revising a Track Exercise, pick one concept from the Lesson. Give the learner a fresh reason to use it. For a history Lesson about a proposed repair, ask which claims a different agenda supports. For a programming Lesson that rounded a journey time up to whole minutes, ask how to pack a bakery order into whole trays.

**Pick the Step kind for your subject.** Use `answer` for a short fact or quantity, `order` for a sequence with one correct order, and `explain` for reasoning against a rubric. Use `predict` for exact program output and `write` or `fix` for code with executable Checks. Use a Quiz for single choice.

For a short fact, use `answer` with `mode: "text"` and nonempty `acceptedAnswers` in the original and each Translation. For a quantity, use `mode: "number"`, `value` and an absolute `tolerance` of zero or more. State the unit and test both boundaries. The server checks the response without running code. Keep the key out of learner-facing text.

Use `order` only when a single sequence is correct. Give a clear direction, such as earliest to latest. Create 3 to 10 `items` in that sequence with unique stable ids and distinct, nonblank texts. Do not put positions in the ids. Check that the question, wording and hints do not give away the sequence. Translate every item by id. Learners see shuffled items and get only a count in place on a wrong attempt. Owners see items sorted by id. Keep the ids for a wording edit or provide the complete `correctOrder` id list to change the key or membership. If several sequences are valid, use `explain` and a rubric instead.

**Show the program the learner must reason about.** When an `order`, `answer` or `explain` Exercise asks how a program runs, put the full minimal program in a fenced code block in `introduction`, immediately after the scenario sentence. Refer to it as “the code below” (Russian: «код ниже»). Use backticks for short identifiers where they clarify the question. A history sequence or other task unrelated to a program needs no code. For all learner-facing code, including Markdown fences and `starter` and `readonly` files, put one statement per line, break up nested callbacks and chains, and aim for 72 characters per line, at most 80.

**Offer theory-first Hints for every Step kind.** A learner should be able to recall the rule without reopening a Lesson. Keep all three tiers short; none should reveal the answer.

1. `nudge`: in two or three sentences, recall the rule taught in the related Lesson without applying it to this particular problem.
2. `concept`: connect the rule to a specific part of this task for the learner to inspect.
3. `near-solution`: give only the first reasoning step, or a starting code edit for a programming task. Leave the remaining decision to the learner.

For example, introduce an `order` Exercise with “A worker prints three status messages in the code below.”

```js
console.log("open");
queueMicrotask(() => console.log("ready"));
console.log("sent");
```

Ask the learner to arrange the three messages in the order they appear. Offer these Hints one at a time:

- `nudge`: “Synchronous statements run to completion. A queued microtask runs after the current stack is empty.”
- `concept`: “Look at which log call is inside the callback passed to `queueMicrotask`.”
- `near-solution`: “Mark `open` as printed when the first statement executes. Now trace what the next statement does before moving on.”

**Rewriting an auto-migrated Exercise.** When `check_track` reports `exercise_auto_migrated`, fetch the existing Exercise with `get_track_exercise`; do not migrate it again. Choose the Step kind that tests the original learning goal. Send a complete ordinary v2 body with `update_track_exercise`, using the same `exerciseId` and its current `expectedRevision`. Omit `migration`: a valid body replacement clears the legacy mark; changing only Lesson links or position does not. Run `validate_exercise` on the saved Exercise and `check_track` again.

## Self-review checklist

Before saving, check the draft against these questions.

- **One concept.** What decision must the learner make that they cannot copy from the Lesson?
- **Clear arc.** Does the introduction give someone a concrete problem? Can the learner see where to start, what to change and how to recognize success?
- **Short answers.** For a text `answer`, do the accepted variants cover valid learner wording in the original and each Translation without accepting a different fact? For a number, does the prompt specify the unit, and is the tolerance justified by the requested precision?
- **Sequences.** For `order`, is there exactly one defensible sequence? Can the learner infer it from the subject rather than from numbering, item labels or a hint?
- **Written reasoning.** For `explain`, does the rubric distinguish evidence from inference? Try the criteria on an answer that reaches the right conclusion for the wrong reason.
- **Examples.** Supply Statement examples only for `write` and `fix`. `check_track` and `validate_exercise` warn with `exercise_without_examples` if either kind is present and the array is empty. Leave `predict` without examples because its stdout is the answer.
- **Tests.** For `write` and `fix`, do visible Checks demonstrate the rule? Do Hidden Tests catch plausible mistakes? Cover ordinary inputs, boundaries and error paths. Test each requirement even when you already have three Checks.
- **Hints.** Can a learner recall the rule from the first Hint, locate its use from the second, and take one step with the third without seeing the full solution?
- **Dry run.** Pass the body as `exercise` to `validate_exercise`. Separately, review the answer keys yourself. For a text `answer`, compare valid spellings and a plausible wrong answer with the accepted variants. For a number, check that both endpoints of the tolerance interval pass and values just below and above it fail. For `order`, solve from shuffled items without the key, then swap two neighbours: the second sequence must be wrong for a reason you can explain. For `explain`, check the rubric yourself. For `predict`, verify the exact output. For `write` and `fix`, confirm the starter fails at least one Check, the solution passes all of them and the examples match. Investigate unverified results.

## Worked Track Exercise body: code with visible and hidden tests

```json
{
  "type": "exercise",
  "kind": "write",
  "title": "Label the bakery trays",
  "introduction": "Your bakery prints one label per tray of up to six rolls. Yesterday a seven-roll order got only one label. Use rounding to fix the label count.",
  "statement": {
    "goal": "Return the fewest trays needed to pack the order.",
    "requirements": [
      "Implement `trays(rolls)` in `main.cjs`. An empty order needs no trays.",
      "Throw a `RangeError` for a negative count."
    ],
    "examples": [{ "input": "7\n", "output": "2\n" }],
    "constraints": ["The order contains an integer number of rolls."],
    "estimatedMinutes": 5
  },
  "difficulty": "easy",
  "capstone": false,
  "runtime": "node-26",
  "command": "test",
  "files": [
    {
      "role": "starter",
      "path": "main.cjs",
      "content": "function trays(rolls) {\n  // TODO: return the tray count\n}\nmodule.exports = trays\nif (require.main === module) {\n  const input = require('node:fs').readFileSync(0, 'utf8')\n  console.log(trays(Number(input)))\n}"
    },
    {
      "role": "test",
      "path": "trays.test.mjs",
      "content": "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport trays from './main.cjs'\ntest('partial', () => assert.equal(trays(7), 2))\ntest('full', () => assert.equal(trays(18), 3))"
    },
    {
      "role": "hiddenTest",
      "path": "orders.test.mjs",
      "content": "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport trays from './main.cjs'\ntest('empty', () => assert.equal(trays(0), 0))\ntest('negative', () => assert.throws(() => trays(-1), RangeError))"
    },
    {
      "role": "solution",
      "path": "answer.cjs",
      "content": "function trays(rolls) {\n  if (rolls < 0) throw new RangeError('Negative order')\n  return Math.ceil(rolls / 6)\n}\nmodule.exports = trays\nif (require.main === module) {\n  const input = require('node:fs').readFileSync(0, 'utf8')\n  console.log(trays(Number(input)))\n}"
    }
  ],
  "checks": [
    {
      "id": "partial",
      "title": "A leftover roll needs another tray",
      "visibility": "visible",
      "onFail": "Where will the seventh roll go?"
    },
    {
      "id": "full",
      "title": "Full trays need no spare",
      "visibility": "visible",
      "onFail": "Check what happens when the division is exact."
    },
    {
      "id": "empty",
      "title": "Handles empty orders",
      "visibility": "hidden",
      "onFail": "Only print labels for trays that hold rolls."
    },
    {
      "id": "negative",
      "title": "Rejects invalid counts",
      "visibility": "hidden",
      "onFail": "Check the count before rounding and use the required error type."
    }
  ],
  "hints": [
    {
      "tier": "nudge",
      "text": "Ceiling rounds up to the nearest integer. A whole number stays unchanged."
    },
    {
      "tier": "concept",
      "text": "Look at the quotient of the order size and the tray capacity. What does its fractional part represent?"
    },
    {
      "tier": "near-solution",
      "text": "Start by rejecting a negative count before doing any arithmetic."
    }
  ],
  "explanation": "Seven rolls fill one tray and part of another, so rounding 7/6 up gives two labels. Rounding leaves whole numbers unchanged, including zero. The guard rejects negative orders before rounding can hide the error."
}
```

## Worked Track Exercise body: chronological order

Create the items in the correct order. Ids name the events and do not sort into that order. Omit `runtime`, `files` and `checks`. Leave `examples` empty.

```json
{
  "type": "exercise",
  "kind": "order",
  "title": "Order four Athenian events",
  "introduction": "A museum label lists four moments in classical Athens as a jumble. A visitor asks you to put them in time.",
  "statement": {
    "goal": "Arrange the events from earliest to latest.",
    "requirements": ["Include each event once."],
    "examples": [],
    "constraints": ["Treat each event as one moment."],
    "estimatedMinutes": 5
  },
  "difficulty": "easy",
  "capstone": false,
  "items": [
    {
      "id": "marathon",
      "text": "Athenians repel a Persian landing at Marathon"
    },
    {
      "id": "salamis",
      "text": "Greek ships defeat the Persian fleet at Salamis"
    },
    {
      "id": "delian",
      "text": "Athens organizes the Delian League against Persia"
    },
    {
      "id": "peloponnesian",
      "text": "Sparta and Athens begin the Peloponnesian War"
    }
  ],
  "hints": [
    {
      "tier": "nudge",
      "text": "Later institutions depend on earlier events. If one event creates the condition another needs, only one order is possible. A label that sorts the same events another way is wrong."
    },
    {
      "tier": "concept",
      "text": "Separate the two battles against Persia from the alliance and from the war between Greek cities. Ask which later event needs a Persian defeat before it can exist."
    },
    {
      "tier": "near-solution",
      "text": "Hold the alliance aside until you know which Persian battle had to come first. Place only that earliest battle, then decide the rest."
    }
  ],
  "explanation": "The landing at Marathon comes before the sea battle at Salamis. Athens organizes the Delian League after those Persian defeats. The Peloponnesian War, between Sparta and Athens, comes last."
}
```

## Worked Track Exercise body: numeric answer

State the unit in the prompt. Set `mode` to `number` with `value` and an absolute `tolerance`. Omit `acceptedAnswers`, `runtime`, `files` and `checks`. Leave `examples` empty.

```json
{
  "type": "exercise",
  "kind": "answer",
  "title": "Match the sunny exposure",
  "introduction": "You metered a sunlit wall at f/16 and 1/100 s with ISO 100. You switch the camera to ISO 400 and keep f/16.",
  "statement": {
    "goal": "Give the shutter speed that keeps the same exposure, in milliseconds.",
    "requirements": ["Give the speed to one decimal place."],
    "examples": [],
    "constraints": ["Change only the shutter."],
    "estimatedMinutes": 5
  },
  "difficulty": "easy",
  "capstone": false,
  "mode": "number",
  "value": 2.5,
  "tolerance": 0.05,
  "hints": [
    {
      "tier": "nudge",
      "text": "One stop doubles or halves the light. When the ISO rises by one stop, the same shutter collects twice as much light, so a matching exposure needs a shutter twice as fast. Count the stops before you change the shutter."
    },
    {
      "tier": "concept",
      "text": "The camera moves from ISO 100 to ISO 400 while the aperture stays at f/16. The original shutter in the introduction is the quantity you will scale."
    },
    {
      "tier": "near-solution",
      "text": "Count how many times the ISO doubles between the two settings. Leave the conversion into milliseconds until that count is settled."
    }
  ],
  "explanation": "ISO 400 is two stops more sensitive than ISO 100, a factor of four. 1/100 s is 10 ms, and dividing by four gives 2.5 ms."
}
```

## Worked Track Exercise body: written explanation

`explain` still takes empty `files` and `checks` arrays. Omit `runtime` and `command`. Put the criteria in `rubric` and the model answer in `explanation`. Leave `examples` empty.

```json
{
  "type": "exercise",
  "kind": "explain",
  "title": "Read the aperture, not the motive",
  "introduction": "A sunny outdoor frame has EXIF of f/2.8, 1/1000 s and ISO 100. The caption says the photographer opened the aperture to blur the background.",
  "statement": {
    "goal": "Separate the recorded exposure from the claimed motive.",
    "requirements": [
      "State only what the EXIF records.",
      "Mark any motive as an inference and name evidence that would test it."
    ],
    "examples": [],
    "constraints": ["Use only this frame and its caption."],
    "estimatedMinutes": 6
  },
  "difficulty": "easy",
  "capstone": false,
  "files": [],
  "checks": [],
  "hints": [
    {
      "tier": "nudge",
      "text": "A source supports only what it states. A purpose or result that the source never mentions is an inference, even when it is plausible. Ask for a further record before you treat that inference as fact."
    },
    {
      "tier": "concept",
      "text": "Read the EXIF line and the caption as two different sentences. Note which details each one actually contains."
    },
    {
      "tier": "near-solution",
      "text": "Write a first sentence that uses only the aperture, shutter and ISO from the EXIF. Do not add a reason yet."
    }
  ],
  "rubric": [
    "Reports the recorded aperture, shutter and ISO without stating a purpose.",
    "Treats the blur motive as an inference rather than a fact in the EXIF.",
    "Names a record that could test the motive, such as the photographer's stated intent or a comparison frame."
  ],
  "explanation": "The EXIF records f/2.8, 1/1000 s and ISO 100. It does not say why the aperture was open. Claiming the photographer wanted background blur is an inference. A note in the photographer's own words, or a second frame of the same subject at a smaller aperture, would test that inference."
}
```
