# Exercise quality bar

Use `create_track_exercise` for new practice. When designing a Track Exercise or revising an existing Exercise v2 Block, pick one concept from the Lesson. Give the learner a fresh reason to use it. If the Lesson rounded a journey time up to whole minutes, ask them to pack a bakery order into whole trays.

## Self-review checklist

Before saving, check the draft against these questions.

- **One concept.** What decision must the learner make that they cannot copy from the Lesson?
- **Clear arc.** Does the introduction give someone a concrete problem? Can the learner see where to start, what to change and how to recognize success?
- **Tests.** For `write` and `fix`, do visible Checks demonstrate the rule? Do Hidden Tests catch plausible mistakes? Cover ordinary inputs, boundaries and error paths. Test each requirement even when you already have three Checks.
- **Hints.** Does `nudge` point to an observation, `concept` explain the approach and `near-solution` show a useful edit or code fragment? Never give the full solution before the last tier.
- **Dry run.** Pass the body as `exercise` to `validate_exercise`. For executable work, confirm the starter fails at least one Check, the solution passes all of them and the examples match. Investigate unverified results.

## Worked Track Exercise body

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
