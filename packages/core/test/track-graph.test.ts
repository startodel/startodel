import { expect, test } from "vite-plus/test";
import { checkTrackGraph, cycleRejectionMessage, introducedCycles } from "@startodel/core";

const chain = [
  { from: "event-loop", to: "microtasks" },
  { from: "microtasks", to: "promises" },
];

test("a cycle is an error and includes the path", () => {
  const report = checkTrackGraph({
    topics: ["event-loop", "microtasks", "promises"],
    edges: [...chain, { from: "promises", to: "event-loop" }],
  });
  expect(report.ok).toBe(false);
  expect(report.issues[0]).toEqual({
    code: "cycle",
    severity: "error",
    slugs: ["event-loop", "microtasks", "promises", "event-loop"],
    message: "Cycle: event-loop → microtasks → promises → event-loop.",
  });
  expect(
    checkTrackGraph({
      topics: ["event-loop"],
      edges: [{ from: "event-loop", to: "event-loop" }],
    }).issues[0],
  ).toMatchObject({
    code: "cycle",
    severity: "error",
    slugs: ["event-loop", "event-loop"],
  });

  const cycles = introducedCycles(chain, [
    { from: "event-loop", to: "microtasks" },
    { from: "promises", to: "event-loop" },
  ]);
  expect(cycles).toEqual([["event-loop", "microtasks", "promises", "event-loop"]]);
  expect(cycleRejectionMessage(cycles)).toBe(
    "TopicEdges form a cycle: event-loop → microtasks → promises → event-loop.",
  );
  expect(introducedCycles(chain, [{ from: "promises", to: "streams" }])).toEqual([]);
});

test("an edge against Track order is a warning", () => {
  expect(
    checkTrackGraph({
      topics: ["event-loop", "microtasks", "promises"],
      edges: [
        { from: "event-loop", to: "promises" },
        { from: "promises", to: "microtasks" },
      ],
    }),
  ).toEqual({
    ok: true,
    issues: [
      {
        code: "backwards_edge",
        severity: "warning",
        slugs: ["promises", "microtasks"],
        message: "Prerequisite promises comes after microtasks in Track order.",
      },
    ],
  });
});

test("a Topic after the first with no incoming prerequisite is a warning", () => {
  expect(
    checkTrackGraph({
      topics: ["event-loop", "microtasks", "promises"],
      edges: [{ from: "event-loop", to: "microtasks" }],
    }),
  ).toEqual({
    ok: true,
    issues: [
      {
        code: "missing_prerequisite",
        severity: "warning",
        slugs: ["promises"],
        message: "promises has no prerequisite inside the Track.",
      },
    ],
  });
});

test("a Topic in a component the roots cannot reach is a warning", () => {
  expect(
    checkTrackGraph({
      topics: ["event-loop", "promises", "await"],
      edges: [
        { from: "promises", to: "await" },
        { from: "await", to: "promises" },
      ],
    }),
  ).toEqual({
    ok: false,
    issues: [
      {
        code: "cycle",
        severity: "error",
        slugs: ["await", "promises", "await"],
        message: "Cycle: await → promises → await.",
      },
      {
        code: "backwards_edge",
        severity: "warning",
        slugs: ["await", "promises"],
        message: "Prerequisite await comes after promises in Track order.",
      },
      {
        code: "unreachable",
        severity: "warning",
        slugs: ["await"],
        message: "await is unreachable from the Track's roots.",
      },
      {
        code: "unreachable",
        severity: "warning",
        slugs: ["promises"],
        message: "promises is unreachable from the Track's roots.",
      },
    ],
  });
});

test("proposed edges are a dry run and unknown slugs are errors", () => {
  const edges = [{ from: "event-loop", to: "microtasks" }];
  const proposedEdges = [{ from: "microtasks", to: "promises" }];
  const before = structuredClone({ edges, proposedEdges });
  expect(
    checkTrackGraph({
      topics: ["event-loop", "microtasks", "promises"],
      edges,
      proposedEdges,
    }),
  ).toEqual({ ok: true, issues: [] });
  expect({ edges, proposedEdges }).toEqual(before);

  expect(
    checkTrackGraph({
      topics: ["event-loop", "microtasks", "promises"],
      edges,
      proposedEdges: [{ from: "promises", to: "timers" }],
    }),
  ).toEqual({
    ok: false,
    issues: [
      {
        code: "unknown_slug",
        severity: "error",
        slugs: ["timers"],
        message: "Proposed TopicEdge references unknown slug timers.",
      },
      {
        code: "missing_prerequisite",
        severity: "warning",
        slugs: ["promises"],
        message: "promises has no prerequisite inside the Track.",
      },
    ],
  });
});
