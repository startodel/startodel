import { randomUUID } from "node:crypto";
import { expect, test } from "vite-plus/test";
import {
  BoardDocument,
  BoardReviewBatch,
  boardReviewIdentity,
  boardReviewSubjects,
  canonicalHash,
} from "@startodel/core";

const content = {
  label: "Scale",
  explanation: "Use ratios to compare lengths.",
  presenterNote: "private cue",
  evidence: {
    kind: "observation",
    source: { kind: "web", url: "https://future.invalid", date: "2099-01-01", locator: "p.1" },
  },
};
const doc = BoardDocument.parse({
  v: 1,
  nodes: ["a", "b", "c"].map((id) => ({
    id,
    kind: "step",
    content,
    created: 1,
    position: { x: 0, y: 0, manual: false, changed: 1 },
  })),
  edges: [{ id: "e", kind: "conditional", from: "a", to: "b", content, created: 1 }],
  focusSteps: [
    { id: "first", label: "Compare", targetId: "e", created: 1 },
    { id: "second", label: "Check", targetId: "c", created: 1 },
  ],
});

function changed(edit: (draft: BoardDocument) => void) {
  const draft = structuredClone(doc);
  edit(draft);
  const prior = new Map(boardReviewSubjects(doc).map((s) => [s.id, boardReviewIdentity(s)]));
  return boardReviewSubjects(draft)
    .filter((s) => prior.get(s.id) !== boardReviewIdentity(s))
    .map((s) => s.id)
    .sort();
}

test("semantic identities exclude private cues, clocks and layout but include reviewer policy", () => {
  const subjects = boardReviewSubjects(doc);
  expect(JSON.stringify(subjects)).not.toContain("private cue");
  for (const subject of subjects)
    expect(boardReviewIdentity(subject)).not.toBe(boardReviewIdentity(subject, "board-claims/v1"));
  expect(
    changed((d) => {
      Object.assign(d.nodes[0]!, { created: 7, size: { width: 400, height: 100 }, sizeChanged: 8 });
      Object.assign(d.nodes[0]!.position, { x: 8, y: 9, manual: true, changed: 8 });
      d.edges[0]!.content.presenterNote = "different";
      d.nodes.reverse();
    }),
  ).toEqual([]);
});

test("edges bind both claims, their IDs and exact evidence, and steps follow their targets", () => {
  for (const patch of [
    { label: "New" },
    { explanation: "New" },
    { details: [{ type: "paragraph", text: "New" }] },
    { details: [{ type: "list", ordered: false, items: ["New"] }] },
    { details: [{ type: "code", language: "js", text: "const n = 2;" }] },
    { evidence: { kind: "editorial" } },
  ]) {
    expect(changed((d) => Object.assign(d.nodes[0]!.content, patch))).toEqual(["a", "e", "first"]);
    expect(changed((d) => Object.assign(d.nodes[1]!.content, patch))).toEqual(["b", "e", "first"]);
    expect(changed((d) => Object.assign(d.edges[0]!.content, patch))).toEqual(["e", "first"]);
  }
  expect(changed((d) => Object.assign(d.nodes[0]!, { kind: "question" }))).toEqual([
    "a",
    "e",
    "first",
  ]);
  for (const patch of [{ kind: "sequence" }, { to: "c" }, { from: "c" }, { from: "b", to: "a" }])
    expect(changed((d) => Object.assign(d.edges[0]!, patch))).toEqual(["e", "first"]);
  for (const patch of [
    { date: "2026-01-01" },
    { locator: "p.2" },
    { url: "https://another.invalid" },
  ])
    expect(
      changed((d) => {
        const evidence = d.edges[0]!.content.evidence;
        if (evidence.kind !== "editorial") Object.assign(evidence.source, patch);
      }),
    ).toEqual(["e", "first"]);
  expect(changed((d) => d.focusSteps.reverse())).toEqual(["first", "second"]);
  for (const patch of [{ label: "Changed" }, { targetId: "b" }])
    expect(changed((d) => Object.assign(d.focusSteps[0]!, patch))).toEqual(["first", "second"]);
});

test("long paths bind the entire order and complete target while old identities survive undo", () => {
  const draft = structuredClone(doc);
  const identity = () =>
    boardReviewIdentity(boardReviewSubjects(draft).find((s) => s.id === "first")!);
  const order = doc.focusSteps.map(({ id, label, targetId }) => ({ id, label, targetId }));
  const target = boardReviewSubjects(doc).find((s) => s.id === "e")!;
  const legacy = canonicalHash({
    policy: "board-claims/v2",
    subject: { type: "focusStep", id: "first", order, target },
  });
  expect(identity()).toBe(legacy);
  for (let i = 2; i < 100; i++) draft.focusSteps.push({ ...draft.focusSteps[1]!, id: "s" + i });
  const long = identity();
  const last = draft.focusSteps.at(-1)!;
  for (const patch of [{ id: "other" }, { label: "Other" }, { targetId: "a" }]) {
    draft.focusSteps[draft.focusSteps.length - 1] = { ...last, ...patch };
    expect(identity()).not.toBe(long);
  }
  draft.focusSteps[draft.focusSteps.length - 1] = last;
  draft.nodes[0]!.content.presenterNote = "Private";
  expect(identity()).toBe(long);
  draft.nodes[0]!.content.explanation = "Revised";
  expect(identity()).not.toBe(long);
  draft.nodes[0]!.content.explanation = content.explanation;
  draft.focusSteps.length = 2;
  expect(identity()).toBe(legacy);
});

test("findings are bounded Agent assessments, with no supplied provenance or source-reader claim", () => {
  const finding = {
    id: "a",
    token: "a".repeat(64),
    assessment: "uncertain",
    reason: "  Cannot establish. ",
  };
  const batch = { requestId: randomUUID(), findings: [finding] };
  expect(BoardReviewBatch.parse(batch).findings[0]!.reason).toBe("Cannot establish.");
  const many = Array.from({ length: 33 }, (_, i) => ({ ...finding, id: "a" + i }));
  for (const input of [
    { ...batch, userId: randomUUID() },
    { ...batch, policy: "other" },
    { ...batch, findings: [] },
    { ...batch, findings: [finding, finding] },
    { ...batch, findings: many },
    { ...batch, findings: many.slice(1).map((f) => ({ ...f, reason: "字".repeat(400) })) },
    ...[
      { assessment: "verified" },
      { sourceReading: "attested" },
      { evidence: {} },
      { presenterNote: "x" },
      { agent: "owner" },
      { reason: "\0" },
      { reason: "\ud800" },
      { reason: " " },
      { reason: "a".repeat(401) },
      { token: "short" },
    ].map((fields) => ({ ...batch, findings: [{ ...finding, ...fields }] })),
  ])
    expect(BoardReviewBatch.safeParse(input).success).toBe(false);
});
