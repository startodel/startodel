import { createHash } from "node:crypto";
import { BlockAudit, SubjectAudit, blockHash, canonicalHash, subjectHash } from "@startodel/core";
import { expect, test } from "vite-plus/test";

test("the Block Hash uses sorted JSON keys, preserves array order and excludes the Block id", () => {
  const question = { prompt: "π?", options: [{ text: "α" }, { text: "β" }], correctIndex: 0 };
  const expected = createHash("sha256")
    .update('{"questions":[{"correctIndex":0,"options":["α","β"],"prompt":"π?"}],"type":"quiz"}')
    .digest("hex");
  expect(blockHash({ type: "quiz", questions: [question], id: "a" })).toBe(expected);
  const withFeedback = (feedback: string) =>
    blockHash({
      type: "quiz",
      id: "a",
      questions: [{ ...question, options: [{ text: "α" }, { text: "β", feedback }] }],
    });
  expect(withFeedback("Count both.")).not.toBe(expected);
  expect(withFeedback("Count both.")).not.toBe(withFeedback("Count the pair."));
  expect(blockHash({ id: "b", questions: [question], type: "quiz" })).toBe(expected);
  expect(
    blockHash({
      type: "quiz",
      id: "a",
      questions: [{ ...question, options: [{ text: "β" }, { text: "α" }] }],
    }),
  ).not.toBe(expected);
});

test("Subject Hashes cover only the original fields of each subject", () => {
  const text = {
    title: "Plans",
    description: "Compare plans",
    audience: null,
    objectives: [],
    summary: "Read a plan",
    term: "Cost",
    aliases: ["work", "estimate"],
    definition: "Relative work",
    position: 1,
    translation: "План",
  };
  const expected = (json: string) => createHash("sha256").update(json).digest("hex");
  const reordered = { ...text, position: 2, translation: "Планы", aliases: ["estimate", "work"] };
  for (const original of [text, reordered]) {
    expect(subjectHash.track(original)).toBe(
      expected('{"description":"Compare plans","title":"Plans"}'),
    );
    expect(subjectHash.topic(original)).toBe(expected('{"summary":"Read a plan","title":"Plans"}'));
    expect(subjectHash.lesson(original)).toBe(expected('{"summary":"Read a plan"}'));
    expect(subjectHash.term(original)).toBe(
      expected('{"aliases":["estimate","work"],"definition":"Relative work","term":"Cost"}'),
    );
  }
  for (const field of ["title", "description"] as const)
    expect(subjectHash.track({ ...text, [field]: "Edited" })).not.toBe(subjectHash.track(text));
  for (const field of ["title", "summary"] as const)
    expect(subjectHash.topic({ ...text, [field]: "Edited" })).not.toBe(subjectHash.topic(text));
  expect(subjectHash.lesson({ summary: "Edited" })).not.toBe(subjectHash.lesson(text));
  for (const patch of [{ term: "Costs" }, { aliases: ["work"] }, { definition: "Edited" }])
    expect(subjectHash.term({ ...text, ...patch })).not.toBe(subjectHash.term(text));
  expect(subjectHash.track({ title: " ", description: null, audience: null })).toBeNull();
  expect(subjectHash.topic({ title: "Plans", summary: null, objectives: [] })).toBeNull();
  expect(subjectHash.lesson({ summary: "  " })).toBeNull();
});

test("empty pedagogy fields preserve Subject Hashes and authored fields bind the verdict", () => {
  const track = { title: "Plans", description: "Compare plans" };
  const topic = { title: "Cost", summary: "Read a plan" };
  for (const audience of [null, " "])
    expect(subjectHash.track({ ...track, audience })).toBe(canonicalHash(track));
  expect(subjectHash.topic({ ...topic, objectives: [] })).toBe(canonicalHash(topic));
  expect(subjectHash.track({ ...track, audience: "For analysts." })).not.toBe(canonicalHash(track));
  const objectives = ["Locate cost", "Compare estimates"];
  expect(subjectHash.topic({ ...topic, objectives })).not.toBe(canonicalHash(topic));
  expect(subjectHash.topic({ ...topic, objectives: objectives.toReversed() })).not.toBe(
    subjectHash.topic({ ...topic, objectives }),
  );
  expect(
    subjectHash.track({ title: "", description: null, audience: "For analysts." }),
  ).not.toBeNull();
  expect(subjectHash.topic({ ...topic, summary: null, objectives })).not.toBeNull();
});

test("a clarity finding targets a Block or a whole Lesson's ordered flow", () => {
  const title = "Query plans";
  const first = { id: "intro", type: "theory" as const, markdown: "Read a plan." };
  const last = { ...first, id: "scan", markdown: "Find the scan." };
  const flow = (blocks: (typeof first)[]) => subjectHash.flow({ title, blocks });
  const hash = flow([first, last]);
  expect(hash).toBe("9839e40ddbbf9d69388f36d0944b9dc838f3273305edeff9281e0d6e71cfbc76");
  expect(flow([{ ...first, id: "renamed" }, last])).toBe(hash);
  for (const changed of [
    [last, first],
    [first],
    [first, first, last],
    [{ ...first, markdown: "Edited" }, last],
  ])
    expect(flow(changed)).not.toBe(hash);
  expect(subjectHash.flow({ title: "Scans", blocks: [first, last] })).not.toBe(hash);
  expect(flow([])).toBeNull();
  const finding = {
    lessonId: "9839e899-1759-443b-a4c9-e2cde798d395",
    level: "yellow",
    category: "clarity",
    comment: "Explain the cost before comparing scans.",
    hash,
  };
  expect(SubjectAudit.safeParse({ ...finding, kind: "lesson_flow" }).success).toBe(true);
  expect(SubjectAudit.safeParse({ ...finding, kind: "lesson_flow", termId: "cost" }).success).toBe(
    false,
  );
  expect(
    BlockAudit.safeParse({ ...finding, blockId: first.id, hash: blockHash(first) }).success,
  ).toBe(true);
});
