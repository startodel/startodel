# Board operation reference

Use this reference if your client shows `ops` as `unknown[]` or hides its nested fields. Every operation is an object with an `op` string. The generated signatures below show the remaining fields; `?` means optional. For an edit, supply at least one change. Omitted fields keep their saved values.

The optional `details` field is available for writing only when the current `apply_board_ops` description says `content.details writes enabled`. If disabled or absent, omit the field even on edits. You can still read existing blocks. A `DETAILS_DISABLED` response rejects the entire batch, including a clear or a removal that would discard details.

<!-- Generated Board signatures -->

```text
Source = { kind: "git", repository: string, commit: string, path: string, line: integer } | { kind: "web", url: string, date: string, locator?: string }
Evidence = { kind: "observation" | "instruction", source: Source } | { kind: "editorial" }
Detail = { type: "paragraph", text: string } | { type: "list", ordered: boolean, items: Array<string> } | { type: "code", language?: string, text: string } | { type: "measure", variant: "fact", label: string, value: number, unit: string, context?: string } | { type: "measure", variant: "pair", items: Array<{ label: string, value: number, unit: string, context?: string }> } | { type: "measure", variant: "bars", unit: string, items: Array<{ label: string, value: number }> }
Content = { label: string, explanation: string, details?: Array<Detail>, evidence: Evidence }
ContentPatch = { label?: string, explanation?: string, details?: Array<Detail> | null, evidence?: Evidence }

addNode { id: string, kind: "question" | "step" | "decision" | "source" | "finding" | "outcome" | "note", content: Content, near?: string }
addEdge { id: string, content: Content, from: string, to: string, kind: "sequence" | "conditional" | "parallel" | "repair" }
addFocusStep { id: string, label: string, targetId: string, index?: integer }
editNode { id: string, content?: ContentPatch, kind?: "question" | "step" | "decision" | "source" | "finding" | "outcome" | "note" }
editEdge { id: string, content?: ContentPatch, kind?: "sequence" | "conditional" | "parallel" | "repair", from?: string, to?: string }
editFocusStep { id: string, label?: string, targetId?: string, index?: integer }
removeNode { id: string }
removeEdge { id: string }
removeFocusStep { id: string }
```

<!-- End Board signatures -->

## Visible content

Give each node and edge a `label` (up to 64 characters) and an `explanation` (up to 400). Optional `details` appear below the lead in the inspector and in focus. A step uses its target’s content. Everything in these fields can appear in the Owner’s published version. Use literal text. The viewer renders no HTML, Markdown or links and never runs code.

- Use 1–8 blocks within 6 KiB of compact UTF-8 JSON for the normalized array. Each paragraph takes up to 1,000 characters. For a list, supply `ordered` and 1–8 items of up to 200 characters each.
- Code takes up to 1,600 characters and 24 lines, including a final empty line. CRLF and CR become LF. Keep indentation. Optional `language` is a display label such as `ts` or `c++`, up to 32 ASCII letters, digits or `_+#.-`, starting with a letter or digit.
- String limits count UTF-16 code units. Text must be well-formed, nonblank and free of NUL. The server trims outer whitespace except in code text. The 64 KiB batch and 128 KiB Board limits still apply.
- On `editNode` or `editEdge`, omit `details` to preserve the blocks, supply the whole new array to replace them or use `"details": null` to clear them. Empty arrays are invalid. Never send `null` on addition.

When enabled, a folding example could add `"details": [{"type":"list","ordered":true,"items":["Open the strip.","Compare the two parts."]},{"type":"paragraph","text":"If one part sticks out when you fold it back, move the crease and try again."}]` to the card’s content.

## Measurements

Use up to two visual blocks within the same array and byte limit. All use `"type":"measure"`. The reader chooses typography, geometry and motion. Use short literal labels and units in the viewer’s language. Supply raw numbers. The viewer formats them for the interface locale.

- A `fact` highlights one quantity with its condition, for example `{"type":"measure","variant":"fact","label":"Battery life","value":60,"unit":"days","context":"One reading per hour."}`.
- A `pair` has exactly two `items`, each with a label, value, unit and optional context. Explain what connects them. The fourth call below compares lengths before and after folding.
- Use `bars` for 2–5 nonnegative values measured in one unit, for example `{"type":"measure","variant":"bars","unit":"ms","items":[{"label":"Server","value":38},{"label":"Network","value":44}]}`. Bars start at zero and rank largest first. Investigate a slow stage before claiming an optimization will help.

Labels must be distinct within a block. Use single-line text with up to 48 characters per label, 16 per unit and 100 per optional context. Values range from −999,999,999 to 999,999,999 with at most six decimal places. Keep critical conditions visible in the lead or context. Do not supply styles, image sources, links or actions.

Check the tool description for `dryRun` support before previewing. With `dryRun: true`, inspect the returned current `revision`, changed content sizes and `writeBlocked`. The preview reserves nothing and cannot measure pagination. Only save measures when the description also says `Visual writes enabled` and the preview has no blocker. On `VISUALS_DISABLED`, preserve existing measurements, explain the limitation and leave the proposed visuals unsaved. To commit an authorized change, omit `dryRun` and use a fresh request ID with the confirmed revision.

## Worked calls

These four requests are examples on a disposable private Board. Use the actual Board ID and current revision and generate a fresh request ID for each new request; never replay these example IDs on someone's Board. Reuse an ID only to retry the identical request after a lost response. The example uses editorial choices for one way to explain fractions. Do not copy this classification onto facts that need evidence.

1. Give the viewer two connected cards and a spoken handoff. The focus step points to the connection, not its destination.

```json
{
  "boardId": "11111111-1111-4111-8111-111111111111",
  "baseRevision": 0,
  "requestId": "22222222-2222-4222-8222-222222222222",
  "ops": [
    {
      "op": "addNode",
      "id": "whole",
      "kind": "question",
      "content": {
        "label": "What counts as one whole?",
        "explanation": "Choose one strip of paper as the whole.",
        "evidence": { "kind": "editorial" }
      }
    },
    {
      "op": "addNode",
      "id": "halves",
      "near": "whole",
      "kind": "step",
      "content": {
        "label": "Fold it in half",
        "explanation": "Compare the two pieces. Do their edges line up?",
        "evidence": { "kind": "editorial" }
      }
    },
    {
      "op": "addEdge",
      "id": "fold",
      "from": "whole",
      "to": "halves",
      "kind": "sequence",
      "content": {
        "label": "Keep the whole fixed",
        "explanation": "Use the same strip before and after the fold.",
        "evidence": { "kind": "editorial" }
      }
    },
    { "op": "addFocusStep", "id": "compare", "label": "Show the fold", "targetId": "fold" }
  ]
}
```

2. If the presenter requests a card-level explanation instead, edit the existing elements. Their IDs and positions stay put; a content patch need not re-send evidence.

```json
{
  "boardId": "11111111-1111-4111-8111-111111111111",
  "baseRevision": 1,
  "requestId": "33333333-3333-4333-8333-333333333333",
  "ops": [
    {
      "op": "editNode",
      "id": "halves",
      "content": {
        "explanation": "Fold until the ends meet. Open the strip and compare the two parts."
      }
    },
    { "op": "editEdge", "id": "fold", "content": { "label": "Compare before and after" } },
    { "op": "editFocusStep", "id": "compare", "targetId": "halves", "label": "Compare the parts" }
  ]
}
```

3. Only if the Owner asks to remove this branch, remove its step and connection with it. The original question remains.

```json
{
  "boardId": "11111111-1111-4111-8111-111111111111",
  "baseRevision": 2,
  "requestId": "44444444-4444-4444-8444-444444444444",
  "ops": [
    { "op": "removeFocusStep", "id": "compare" },
    { "op": "removeEdge", "id": "fold" },
    { "op": "removeNode", "id": "halves" }
  ]
}
```

4. Preview a measurement pair on the remaining card. Even with writes enabled, this call leaves the revision at 3.

```json
{
  "boardId": "11111111-1111-4111-8111-111111111111",
  "baseRevision": 3,
  "requestId": "55555555-5555-4555-8555-555555555555",
  "dryRun": true,
  "ops": [
    {
      "op": "editNode",
      "id": "whole",
      "content": {
        "explanation": "Example with a 20 cm strip folded exactly in half.",
        "details": [
          {
            "type": "measure",
            "variant": "pair",
            "items": [
              { "label": "Whole strip", "value": 20, "unit": "cm" },
              { "label": "One half", "value": 10, "unit": "cm" }
            ]
          }
        ]
      }
    }
  ]
}
```
