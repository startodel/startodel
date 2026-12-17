# Exercise quality bar

Use `create_track_exercise` for new practice. When designing or revising a Track Exercise, pick one concept from the Lesson. Give the learner a fresh reason to use it. For a history Lesson about a proposed repair, ask which claims a different agenda supports. For a programming Lesson that rounded a journey time up to whole minutes, ask how to pack a bakery order into whole trays.

**Pick the Step kind for your subject.** Use `answer` for a short fact or quantity, `order` for a sequence with one correct order, and `explain` for reasoning against a rubric. Use `predict` for exact program output and `write` or `fix` for code with executable Checks. Use a Quiz for single choice.

For a short fact, use `answer` with `mode: "text"` and nonempty `acceptedAnswers` in the original and each Translation. For a quantity, use `mode: "number"`, `value` and an absolute `tolerance` of zero or more. State the unit and test both boundaries. The server checks the response without running code. Keep the key out of learner-facing text.

Use `order` only when a single sequence is correct. Give a clear direction, such as earliest to latest. Create 3 to 10 `items` in that sequence with unique stable ids and distinct, nonblank texts. Do not put positions in the ids. Check that the question, wording and hints do not give away the sequence. Translate every item by id. Learners see shuffled items and get only a count in place on a wrong attempt. Owners see items sorted by id. Keep the ids for a wording edit or provide the complete `correctOrder` id list to change the key or membership. If several sequences are valid, use `explain` and a rubric instead.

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
- **Hints.** Does `nudge` point to an observation, `concept` explain the approach and `near-solution` show how to start a response or suggest a useful code edit? Never give the full solution before the last tier.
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
      "content": "function trays(rolls) {\n  // TODO: return the tray count\n}\nmodule.exports = trays\nif (require.main === module) console.log(trays(Number(require('node:fs').readFileSync(0, 'utf8'))))"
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
      "content": "function trays(rolls) {\n  if (rolls < 0) throw new RangeError('Negative order')\n  return Math.ceil(rolls / 6)\n}\nmodule.exports = trays\nif (require.main === module) console.log(trays(Number(require('node:fs').readFileSync(0, 'utf8'))))"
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
    { "tier": "nudge", "text": "Compare the trays needed for six rolls and seven rolls." },
    { "tier": "concept", "text": "Divide by the tray capacity. Any fraction needs a whole tray." },
    {
      "tier": "near-solution",
      "text": "Reject negative counts first. Then apply `Math.ceil` to `rolls / 6`."
    }
  ],
  "explanation": "Seven rolls fill one tray and part of another, so rounding 7/6 up gives two labels. Rounding leaves whole numbers unchanged, including zero. The guard rejects negative orders before rounding can hide the error."
}
```
