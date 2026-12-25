# Which birthday changes the answer?

These are two linked Lessons from an imaginary Track about turning a rule into a program. The readers can compare whole numbers, read a JavaScript constant and recognize `true` and `false` in a log. The goal is to catch a mistake that ordinary examples miss. The author keeps one child, one birthday and two signs in view.

## One author’s plan across two Topics

Start from the Track’s promised result. “Check whether the booking page enforces the rule on the club door.” Read `get_track_graph` and the saved content first on a rebuild. The sketch below uses short names for existing IDs. Keep this map in working notes and update it from the saved summaries and IDs. Each row groups related actions around one decision.

| Topic and objectives                                                                        | Prerequisite and Lesson evidence                                                                                                 | Check and handoff                                                                                                                                               |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read an age rule. Identify the first age allowed, compare signs and justify a test age.     | Readers know whole years. Lesson A, `signs` and `birthday`, shows where the words differ and why ordinary ages hide the mistake. | At 14, only “14 and up” admits a child turning 14. Use the exact birthday to test the program in the next Topic.                                                |
| Implement the rule. Read each comparison, match it to a sign and diagnose a changed policy. | Requires the first Topic. Lesson B, `checks` and `equals`, connects a visible difference in output to equality.                  | At `new-sign`, switching to “Older than 12” excludes Sam because he is exactly 12. The optional delivery Exercise draws on both Lessons in a different setting. |

On a new Track save both Topics and their objectives, add the prerequisite edge from the first to the second, and attach them in that order. On a rebuild, check that the edge really exists. Without it a reader might reach the symbols without knowing which age distinguishes the rules. Check each Lesson below against its row. These compact Topics illustrate the handoff even if a Lesson count warning remains.

## A draft that passes the wrong test

Suppose Block `signs` says “Our club is for ages 12 and up.” The next Block, `check`, says “Use an inclusive comparison predicate” and runs a function that converts birth dates, checks membership and prints `true` for age 13. Only the Code Notes mention equality. A Quiz asks “Which predicate is inclusive?” and offers “The inclusive one” and “The strict one”.

The program can run and the reader can pick the right words without knowing whether a child turning 12 gets in. The example works under either rule. At `signs` → `check` the reader has no reason to choose. Leave dates and membership for later. Find a case where the signs disagree before teaching the symbols.

## Lesson A · Read the signs

The first decision is about language. The two signs differ at exactly one age. A Comparison lets the reader see both without holding one in memory. Give `create_lesson` the Topic and these fields.

```json
{
  "title": "Can Sam join on the day he turns 12?",
  "summary": "Find the one age that gets different answers at the door and online.",
  "terms": [],
  "blocks": [
    {
      "id": "signs",
      "type": "comparison",
      "language": "text",
      "beforeTitle": "On the club door",
      "afterTitle": "On the booking page",
      "before": "Ages 12 and up",
      "after": "Older than 12",
      "explanation": "Sam turns 12 today. At the door, 12 is the first age that counts. Online, Sam must be older than 12. The club counts whole years, so the booking page would make him wait until his next birthday."
    },
    {
      "id": "birthday",
      "type": "theory",
      "title": "Which age settles the argument?",
      "markdown": "Would asking a 13-year-old to try both entrances settle it? Explain your answer before reading on.\n\nBoth signs let a 13-year-old in. Both turn an 11-year-old away. Sam can spot the mistake because his age exactly matches the number on the signs. Only the door includes that age."
    },
    {
      "id": "age-change",
      "type": "quiz",
      "questions": [
        {
          "prompt": "The door now says “Ages 14 and up”. The booking page says “Older than 14”. Which age gets different answers?",
          "options": [
            {
              "text": "13 years",
              "feedback": "At 13 you fall below both limits. Both entrances turn you away."
            },
            { "text": "14 years" },
            {
              "text": "15 years",
              "feedback": "At 15 you are already older than 14. Both entrances let you in."
            }
          ],
          "correctIndex": 1,
          "explanation": "Only the door includes the exact age on the sign.",
          "variants": [
            {
              "prompt": "The flyer says “From age 14”. The form says “Over 14”. At which birthday do the flyer and the form disagree?"
            }
          ]
        }
      ]
    }
  ]
}
```

## Lesson B · Find the cause in code

Now the reader knows **which** age to try. The new decision is **which comparison** implements the sign. Use a fixed demonstration so the reader can match each result to a sign. Keep the essential explanation in the feed. A learner can close the dialog and still explain the mistake.

```json
{
  "title": "Which check matches the club door?",
  "summary": "Use Sam’s birthday to find which comparison admits a child at the exact age on the sign.",
  "terms": [],
  "blocks": [
    {
      "id": "checks",
      "type": "code",
      "title": "club.mjs",
      "language": "js",
      "runnable": true,
      "runtime": "node-26",
      "mode": "run-only",
      "code": "const age = 12;\nconsole.log(age > 12);\nconsole.log(age >= 12);",
      "explanation": "Use Sam’s birthday to compare the two checks. A true result lets him in.",
      "expectedOutput": "false\ntrue\n",
      "notes": [
        { "line": 1, "text": "Sam is exactly 12 today." },
        {
          "line": 2,
          "text": "The booking page asks whether Sam is older than 12. At exactly 12, the check prints `false`."
        },
        {
          "line": 3,
          "text": "The door also accepts an age equal to 12, so this check prints `true`."
        }
      ]
    },
    {
      "id": "equals",
      "type": "theory",
      "title": "Read the extra mark",
      "markdown": "Sam turns 12 today. The booking page requires him to be older than 12, so `age > 12` still rules him out. The door admits children aged 12 and up. Its check is `age >= 12`, where `>=` means “greater than or equal to”. That extra mark lets Sam in on his birthday."
    },
    {
      "id": "new-sign",
      "type": "theory",
      "title": "The door changes its rule",
      "markdown": "Keep Sam’s age at 12. The club changes the door sign to “Older than 12”. Which check should the door use now, and why?\n\nUse `age > 12`. The new sign excludes the exact birthday. Checking a 13-year-old alone would miss a door that still uses `>=`, because both checks would let that child in."
    }
  ]
}
```

Here the worked response supplies feedback. There is no scored response to a Theory prompt. This Topic has no Quiz, so `check_track` reports `topic_without_quiz` and automatic Mastery 2 is unavailable. Report that tradeoff. If the goal calls for automatic Mastery 2, ask readers to identify a faulty check for a changed sign. Repeating the birthday question from Lesson A would miss the new skill.

## Optional Track Exercise · A delivery promise

This is a new problem with its own facts and criteria. No Lesson depends on solving it. After saving the Lessons, pass their IDs in `unlockedBy` and the relevant reading in `relatedLessons` on `create_track_exercise`, along with the Track ID and this `body`. Use the saved Exercise ID with `validate_exercise`. For `explain`, assess the reasoning against the rubric yourself. Accept a counterexample or a comparison of the two rules.

````json
{
  "type": "exercise",
  "kind": "explain",
  "title": "Check the promise on a delivery van",
  "introduction": "The van says “Free delivery on orders over 50 coins”. The checkout gives free delivery when the code below prints true. The shop tested an order of 51 coins.\n\n```js\nconst total = 51;\nconsole.log(total >= 50);\n```",
  "statement": {
    "goal": "Explain whether the checkout keeps the promise exactly.",
    "requirements": [
      "Give an order total that settles the question.",
      "Explain what the sign and the checkout each do at that total."
    ],
    "examples": [],
    "constraints": ["Totals are whole coins. The checkout uses no other discounts."],
    "estimatedMinutes": 5
  },
  "difficulty": "easy",
  "capstone": false,
  "hints": [
    {
      "tier": "nudge",
      "text": "Two rules can agree on many examples. Look for an input that distinguishes them."
    },
    {
      "tier": "concept",
      "text": "Read the word “over” and the two marks in `>=` aloud."
    },
    {
      "tier": "near-solution",
      "text": "Compare 49, 50 and 51 coins. Start by writing down what the sign promises at each total."
    }
  ],
  "rubric": [
    "Identifies 50 coins as the distinguishing total.",
    "Explains that the sign excludes equality while the comparison includes it.",
    "Concludes that the checkout grants free delivery beyond the stated offer."
  ],
  "explanation": "At 50 coins the sign makes no promise of free delivery. The checkout includes 50 because it accepts equality, so it grants free delivery there too. Totals above 50 would hide this difference."
}
````

“Try 51 because it’s over 50” misses the deciding distinction. Useful feedback would be “Both rules grant free delivery at 51. Which total tests the extra mark?” Reserve the reference answer for the solution. A Lesson Quiz choice gives no evidence that a learner wrote this explanation.

## Close the loop across both Topics

Suppose a cold read of the draft reached `check` and tried age 13. Both comparisons accept 13. The correct answer gives no evidence that the reader could choose between them. Record the gap at `signs` → `check` and the missing handoff between Topics in the Audit Run. For the original Lessons submit `record_lesson_rubrics` with a cited finding for every axis, the deciding distinction and a changed case with reasons. Close the run with the actual weak ratings. The [worked rubric entries](flagship-standard.md) follow a later draft where the right test age is visible but the explanation still needs repair.

Repair the first Topic’s explanation of equality before changing the comparison in the second. Use `edit_lesson_blocks` with `dryRun: true`, then write with the same current `expectedRevision`. Read back saved IDs and update the map and any affected Exercise links. Check `get_translation_status` and refresh stale text. Run `check_track` and verify the saved program and Exercise. The original demonstration prints `false` then `true`. A failure to run stays unverified.

Use `get_lesson_review_view` for both Topics. Follow `teaching-review` to challenge, dispatch and freeze a changed case before judging it. An author export with solutions excluded can still reveal answer choices. Try a new age, 16, at a club whose sign says “Older than 16”. The first permitted whole age is 17. A program accepting 16 admits someone the sign excludes. This tests both the wording and the operator. In a new run, use the full originals to check your answers and collect the current `revision` and `rubricHash` for each Lesson. Cite the Blocks that support each inference, record the new grades and reread the Topic and Track flow results. Editing Lesson A invalidates the grade for Lesson B through the prerequisite edge, even if Lesson B’s own revision stayed the same. Confirm both grades are current in `get_track_audit` and check the separate Translation and Exercise results. If the reader can identify 17 but still cannot explain what the extra mark does, repair `equals` and try a fresh case. An audit records the reviewer’s judgment. This example reports no student results.

## Another subject · A letter in an archive

An imaginary letter says “I’ll board the morning train.” A caption reads “The writer travelled that morning.” Ask which word in the caption goes beyond the letter. A plan can change after the letter is posted. Now replace the letter with a station log recording that the writer boarded. Which claim can the caption make now? The log supports boarding. Arrival still needs its own record. A short passage and a changed source do the work here.
