# Board operation reference

Use this reference if your client shows `ops` as `unknown[]` or hides its nested fields. Every operation is an object with an `op` string. The generated signatures below show the remaining fields; `?` means optional. For an edit, supply at least one change. Omitted fields keep their saved values.

The optional `details` field is available for writing only when the current `apply_board_ops` description says `content.details writes enabled`. If disabled or absent, omit the field even on edits. You can still read existing blocks. A `DETAILS_DISABLED` response rejects the entire batch, including a clear or a removal that would discard details.

<!-- Generated Board signatures -->

```text
Source = { kind: "git", repository: string, commit: string, path: string, line: integer } | { kind: "web", url: string, date: string, locator?: string }
Evidence = { kind: "observation" | "instruction", source: Source } | { kind: "editorial" }
Detail = { type: "paragraph", text: string } | { type: "list", ordered: boolean, items: Array<string> } | { type: "code", language?: string, text: string } | { type: "sequence", variant: "steps", items: Array<{ label: string, text?: string }> } | { type: "sequence", variant: "timeline", spacing: "ordinal", events: Array<{ at: string, label: string }> } | { type: "relation", variant: "decision", question: string, branches: Array<{ label: string, text: string }> } | { type: "relation", variant: "pipeline", input: string, change: string, output: string } | { type: "relation", variant: "group", category: string, members: Array<string> } | { type: "relation", variant: "hierarchy", parent: string, children: Array<string> } | { type: "accent", variant: "callout", intent?: "takeaway" | "caution", text: string } | { type: "accent", variant: "checklist", items: Array<{ label: string, status: "met" | "unmet" | "unknown" }> } | { type: "measure", variant: "share", total: number, unit: string, items: Array<{ label: string, value: number }> } | { type: "measure", variant: "range", min: number, max: number, unit: string, band?: { min: number, max: number }, marker?: number } | { type: "measure", variant: "fact", label: string, value: number, unit: string, context?: string } | { type: "measure", variant: "pair", items: Array<{ label: string, value: number, unit: string, context?: string }> } | { type: "measure", variant: "bars", unit: string, items: Array<{ label: string, value: number }> } | { type: "compare", variant: "before-after", before: string, after: string } | { type: "compare", variant: "options", items: Array<{ label: string, text: string }> } | { type: "compare", variant: "tradeoff", benefit: string, limitation: string } | { type: "tabular", variant: "key-value", items: Array<{ label: string, text: string }> } | { type: "tabular", variant: "matrix", heading: string, columns: Array<string>, rows: Array<{ label: string, cells: Array<{ text: string, tone?: "positive" | "caution" }> }> } | { type: "tabular", variant: "table", heading: string, columns: Array<{ label: string, unit?: string }>, rows: Array<{ label: string, values: Array<number | string> }> }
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

## Visuals

Choose a visual only if it makes one claim easier to follow. Use up to two within the same array and byte limit, such as a matrix of conditions and one tradeoff. The reader chooses geometry, typography and motion. Supply single-line text. Keep conditions in the lead or beside the value. Make illustrative data explicit. Do not supply styles, links or actions.

Check the tool description for `dryRun` support before previewing. With `dryRun: true`, inspect the returned current `revision`, changed content sizes and `writeBlocked`. The preview reserves nothing and cannot measure pagination. Only save a visual when the description advertises `Visual writes enabled` for its family and the preview has no blocker. On `VISUALS_DISABLED`, preserve existing visuals, explain the limitation and leave the proposed visuals unsaved. To commit an authorized change, omit `dryRun` and use a fresh request ID with the confirmed revision.

### Measurements

Use `"type":"measure"` for size, rank, composition or position. Supply raw numbers. The viewer formats them for the interface locale.

- A `fact` highlights one quantity with its condition, for example `{"type":"measure","variant":"fact","label":"Battery life","value":60,"unit":"days","context":"One reading per hour."}`.
- A `pair` has exactly two `items`, each with a label, value, unit and optional context. Explain what connects them. For example, `{"type":"measure","variant":"pair","items":[{"label":"Before folding","value":12,"unit":"cm"},{"label":"After folding","value":6,"unit":"cm"}]}`.
- Use `bars` for 2–5 nonnegative values measured in one unit, for example `{"type":"measure","variant":"bars","unit":"ms","items":[{"label":"Server","value":38},{"label":"Network","value":44}]}`. Bars start at zero and rank largest first. Investigate a slow stage before claiming an optimization will help.
- Use `share` for 2–5 non-overlapping parts of one positive total in a common unit. Include zero values and name any remainder explicitly, for example `{"type":"measure","variant":"share","unit":"min","total":100,"items":[{"label":"Writing","value":60},{"label":"Research","value":25},{"label":"Other","value":15}]}`. Values must be nonnegative and sum exactly to the total. Prefer counts to rounded percentages.
- Use `range` to locate a value on a linear scale. Require `min < max`. The optional band has increasing endpoints within the scale. The optional marker may sit anywhere on it, including either endpoint. Name the band and reading in the lead. This example shows a temperature, without implying probability. `{"type":"measure","variant":"range","unit":"°C","min":14,"max":34,"band":{"min":18,"max":30},"marker":22}`

Labels must be distinct within a block. Use single-line text with up to 48 characters per label, 16 per unit and 100 per optional context. Values range from −999,999,999 to 999,999,999 with at most six decimal places.

### Accents

- State one short conclusion or caution in up to 100 characters. The default intent is `takeaway`. Example `{"type":"accent","variant":"callout","intent":"caution","text":"A single correct answer can be a guess."}`
- Show a read-only snapshot of 1–4 distinct conditions with labels up to 48 characters. Mark each as met, unmet or unknown. Use this for a state the reader can interpret without checking boxes. `{"type":"accent","variant":"checklist","items":[{"label":"Facts checked","status":"met"},{"label":"Art ready","status":"unmet"},{"label":"Caption reviewed","status":"unknown"}]}`

### Comparisons

Use `"type":"compare"` for a contrast. The interface supplies the paired role headings. Keep descriptions to one short sentence (up to 100 characters).

- Show a change to one process in order. `{"type":"compare","variant":"before-after","before":"Send another copy.","after":"Share one link."}`
- Compare 2–3 options on the same criterion with distinct labels of up to 48 characters. `{"type":"compare","variant":"options","items":[{"label":"Map","text":"Look up a value by key."},{"label":"Set","text":"Test membership."}]}`
- Weigh one choice from both sides. `{"type":"compare","variant":"tradeoff","benefit":"A cache can save a request.","limitation":"The copy can go stale."}`

### Tabular data

Use `"type":"tabular"`. In a grid, name the row axis with `heading`. Give each row a distinct label and one value for each column in order. Headers must be distinct both with and without units. Labels, headers and text cells take up to 48 characters each.

- Use a `matrix` for two dimensions, up to 3 data rows by 3 data columns. Put the meaning in each cell's text. The optional tone (`positive` or `caution`) only reinforces it. For example, one shop might offer `{"type":"tabular","variant":"matrix","heading":"Need","columns":["Courier","Locker"],"rows":[{"label":"Home delivery","cells":[{"text":"Yes","tone":"positive"},{"text":"No"}]},{"label":"Later pickup","cells":[{"text":"No"},{"text":"Within 24 h","tone":"caution"}]}]}`
- Use a `table` for exact records, up to 4 rows and 3 columns including row labels. Give numeric columns a shared unit (up to 16 characters) and use raw measurement numbers. Omit the unit for a column of text. For example, compare file sizes with `{"type":"tabular","variant":"table","heading":"File","columns":[{"label":"Size","unit":"MB"}],"rows":[{"label":"Map","values":[8]},{"label":"Photo","values":[5.5]}]}`
- Use `key-value` for 1–4 distinct fields of one object. Values take up to 100 characters. `{"type":"tabular","variant":"key-value","items":[{"label":"Status","text":"200 OK"},{"label":"Content type","text":"application/json"}]}`

### Order and dates

Use `"type":"sequence"` when order matters. Use 2–4 items with short labels (up to 48 characters).

- Show successive steps with an optional sentence per item (up to 100 characters). `{"type":"sequence","variant":"steps","items":[{"label":"Review","text":"Check the facts."},{"label":"Publish","text":"Share the link."}]}`
- Give a timeline in increasing order using either dates (`YYYY-MM-DD`) or times on one day (`HH:mm`, 24-hour clock). Always supply `"spacing":"ordinal"`. The gaps show order only. Use a table with units if durations matter. `{"type":"sequence","variant":"timeline","spacing":"ordinal","events":[{"at":"10:00","label":"Doors open"},{"at":"12:00","label":"Tour"},{"at":"18:00","label":"Closing time"}]}`

### Relationships

Use `"type":"relation"` for one connection inside a card. These examples have no controls and do not change the Board route. Keep names and branch labels within 48 characters and other text within 100.

- Ask one question. Label 2–3 mutually exclusive branches and state the outcome of each. `{"type":"relation","variant":"decision","question":"In stock?","branches":[{"label":"Yes","text":"Reserve the item."},{"label":"No","text":"Offer a restock alert."}]}`
- Follow one transformation from input to output. For example, one compression run might give `{"type":"relation","variant":"pipeline","input":"8 MB photo","change":"Compress","output":"2 MB file"}`
- Put 2–4 distinct peers in one category without implying order. `{"type":"relation","variant":"group","category":"Drawing kit","members":["Paper","Brush","Paint"]}`
- Show one parent and 2–4 distinct direct children. `{"type":"relation","variant":"hierarchy","parent":"Project","children":["Documents","Media"]}`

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
