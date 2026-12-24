# Design the reasoning before writing a Lesson

Build the working part of the existing outcome map **before** drafting, repairing or reusing teaching. One author keeps the plan for the whole Track. Use the same private checkpoint as `teaching-review`. A spelling fix needs only a check of the affected citations. Keep the notes out of the Lesson, translations and reviewer packets.

## Solve the problem before outlining the explanation

For each capability, work backwards from the first decision a reader will need to make without help. Start a private entry with the objective, the situation, what a good decision must account for and its next use. Separate explicit Track Audience knowledge, demonstrated personal experience, unknowns and promises to teach. Record uncertainties as questions for the design. Assume no knowledge of the subject just because the reader knows a related one.

Solve contrasting examples yourself using the actual evidence. Pick a boundary, a plausible mistake and a case where that mistake also succeeds. Record the work product at each turn, the cue that made you choose that move, why it is valid and what would rule it out. Compare the solutions. What did you do automatically in both? Which fact made you change course? Try a new input using only these notes. When you need an unstated fact, add it as a dependency and repeat. Check against primary sources. A single author's reconstruction can still miss tacit knowledge.

Give the decisions and their premises short keys. Link each use to the earliest required teaching that makes it possible, or to an explicit prior. An earlier sibling Topic may be optional. Trace backwards through the prerequisites of the explanations themselves. Distinguish the claim, the evidence and the reason they connect. Put a proposed location beside each new move, then replace it with a saved citation. Keep unresolved dependencies visible. Calling something a step does not teach it.

## A working entry and a trial

Imagine a Track for people who can “count groups of eight”. The school office needs to print one label for each parcel. Each fresh sheet holds eight labels. Choose how many sheets to load. Later we will plan a second print job with a partly used sheet.

| Solved job | What I had to notice                                                                                                | What could go wrong                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 17 parcels | Fill eight places twice. The first sixteen parcels now have labels. One still needs a place, so open a third sheet. | “Always add a sheet” gets three too. That answer hides the mistake. |
| 16 parcels | The same two groups leave no parcel waiting. Stop at two sheets.                                                    | Adding one gives three. Ask which parcel would use the third sheet. |
| 15 parcels | One full sheet leaves seven parcels. One more sheet fits them all.                                                  | Counting only full sheets gives one. Point to parcel nine.          |

**Build the entry from that difference.** Start with moving parcels into groups (`groups`). Cross off a parcel each time a place is used (`left`). The question “Is anyone still waiting?” links unused places to a decision (`load`). The first new skill is accounting for what is left. Dividing and rounding would introduce another decision. Defer that method. If the reader can group parcels but loses track of who is left, show the partially filled sheet and walk through the last parcel. Give that explanation room. If the reader already accounts for leftovers, let them supply the decision and check it.

**Try competing explanations offline.** At the hardest early handoff compare the current wording, a worked draft and a materially different approach before applying a change across Lessons. Hold the audience, objective, evidence and changed question constant. Here is a compact alternative.

> Divide the number of parcels by eight and round up. Seventeen parcels take three sheets. How many for sixteen?

It gives the right result but assumes division and the meaning of rounding at a whole number. A second approach keeps the print job in view.

> Lay out the first eight parcels. Give each a label. Now your first sheet is empty, and nine parcels are still waiting.
>
> Take another sheet. Eight more parcels get their labels. Look at the last parcel. Where will its label come from? That single parcel is why you need a third sheet.
>
> Now the last order is cancelled. You're back to sixteen parcels. Before you load a third sheet, see if you can point to the parcel that needs it.
>
> The first sheet covered parcels one through eight. The second covered nine through sixteen. Everyone has a label. If you got three again, check what made you open the third sheet last time.

Choose the second for this audience. It explains the decision at sixteen with the resources the reader has. Keep the work and the question together. The paragraphs can share a Block. Avoid turning each thought into a separate heading. In a later check change the sheet capacity to six and keep sixteen parcels. Ask how many sheets and **why**, without choices. Two sheets cover twelve. The remaining four need another sheet. If the answer just repeats “two”, show where parcel thirteen goes. This is near transfer inside the Lesson. Planning several shipments under a new constraint can become a separate optional Track Exercise. No later Lesson may depend on doing it.

## Check the proposed order

After saving the roadmap, send the dependency part of the entry to `check_teaching_plan` with the owned Track UUID. This example includes the weak diagnostic deliberately.

```json
{
  "trackId": "11111111-1111-4111-8111-111111111111",
  "priors": [{ "key": "groups", "audienceQuote": "count groups of eight" }],
  "steps": [
    { "key": "left", "needs": ["groups"] },
    { "key": "load", "needs": ["left"], "contrast": { "expected": "3", "shortcut": "3" } }
  ]
}
```

`same_prediction` at `load` means the observable at seventeen cannot discriminate here. Keep the worked example. Test sixteen with `expected` of “2” and `shortcut` of “3”. Use the same units and labels for the two predictions. Compare actual choices, results or permissible conclusions, never two differently worded explanations. Omit `contrast` where literal comparisons would mislead. The Tool only checks equality of supplied strings.

Use distinct keys (letters A–Z or a–z, digits, hyphens and underscores). `needs` lists direct prerequisites. Use an empty list for a starting observation. `priors` may be empty. Quote the actual Track Audience and read its surrounding sentence. “New to rounding” contains “rounding” yet grants no such prior. Keep private personal evidence separate. Where the Audience gives no support, make the route self-contained. Work in connected portions of a long map. Carry the actual prerequisite steps across windows.

- `prior_not_quoted` or `missing_premise` identifies an unsupported citation or a use with no located source. Trace the named need back to the earliest omission. Teach it, choose a simpler example or repair the route.
- `use_before_teaching` identifies a late or circular dependency. Reorder or unpack the explanation. If another independently useful task is getting in the way, split the Lesson. If several Lessons need the same missing foundation, revisit the Topic and its edges with the author.
- `unlocated`, `prompt_as_teaching` or `order_unclear` calls for inspecting the exact passage. Check for a missing citation, a question being used as instruction, overlapping spans or fields whose relative order the Tool cannot establish.

## Write from the entry and check the saved result

Use one representative problem. Narrate how a person notices the clue, chooses, acts and interprets the result. Take away a worked step only where the previous example has made it possible to supply it. Give the consequence and feedback on the likely error. Connect the result to the next unresolved question. Keep exceptions that would change the decision. Remove side trips. Use the form the difficulty needs. This is a design process, with no prescribed sequence of Blocks.

For a program, trace the same object from input to observation. Before running it, write down the baseline, the one change to make, the prediction and what the output cannot establish. Execute both exact versions in an appropriate safe environment. Compare actual output with the claim and inspect the implementation. A passing run of a substitute operation says nothing about an omitted file read. Keep timings illustrative unless measured, report uncertainty and narrow claims that the experiment cannot distinguish. Check saved sources with `get_lesson` and follow the normal verification workflow. Report any unverified edit separately.

Preview the selected draft within the agreed scope. After saving, call `get_lesson_review_view` at the first deciding use, including that Block with `side` set to `after`. Send the same plan to `check_teaching_plan` with these additions.

- Add `reading` with `lessonId`, `blockId`, `side`, optional `language` and `snapshot` copied from `admin.snapshot`. Reopen the view on a stale snapshot.
- For each step add `at` with the Block `ref` from `learner.lessons`, its `field`, zero-based UTF-16 `start` and exact `text` from that field. For example, a `markdown` field beginning “Eight parcels” gives `start` 0 for “Eight”. Cite first instruction and first use separately, even in one paragraph. Earlier required Lessons can supply premises.
- Read `basis`, `exposureIssues` and all `findings`. Missing history, projection limits or a language fallback limit the conclusion. Reopen the earlier sources and check the join manually. An absent quote in a partial reading cannot establish a defect. Recheck the next use in its own window.

Now set the plan aside. Derive the changed answer from the reading alone, naming the exact words behind each move. Try to answer by copying a label, following a cue in the question or using outside knowledge. Remove any such help and see what is left. Look for an earlier unmarked use, jargon standing in for a reason, or a switch of example. Even perfect citations can leave these gaps. Preserve the observed failure, the earliest affected passage, the repair and a fresh case. Change approach if the same gap recurs. Continue with `teaching-review` for the full route and independent checks. Self-review remains diagnostic. No findings list certifies a Lesson or measures learning.

Save the private entry with the existing checkpoint in the author's durable workspace or private handoff. Keep the objective, keys, reasons, solved cases, discarded alternative and why, reading selectors and citations, run evidence, open questions and next action together. The Tool stores nothing. On resume reopen changed sources, compare the Audience and route, renew stale readings and revisit dependent decisions. Reconstruct missing entries from the saved reading and history. Never use a grade to fill them in.
