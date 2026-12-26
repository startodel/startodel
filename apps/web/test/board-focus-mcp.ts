import { randomUUID } from "node:crypto";
import type { Client } from "@modelcontextprotocol/client";
import { CallToolResultSchema } from "@modelcontextprotocol/core";
import { expect } from "vite-plus/test";
import en from "../i18n/locales/en.json";
import { chromePath, chromium } from "./browser";

const chapters = { models: 6, agents: 7, dev: 5, economy: 7, safety: 4 };
const route = [
  "start",
  ...Object.entries(chapters).flatMap(([name, count]) => [
    name,
    ...Array.from({ length: count }, (_, i) => name + (i + 1)),
  ]),
  "end",
];

export async function checkBoardPath(client: Client, publish: (id: string) => Promise<string>) {
  async function call(name: string, args: Record<string, unknown>, error = false) {
    const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
    expect(result.isError ?? false).toBe(error);
    const [body] = result.content;
    if (body?.type !== "text") throw new Error("Missing Board result");
    const data = JSON.parse(body.text);
    expect(result.structuredContent).toEqual(data);
    return data;
  }
  const guide = await call("read_guide", { name: "boards" });
  expect(guide.body).toContain("each intended chapter entrance exactly once");
  expect(guide.body).toContain("document.focusSteps[].targetId");
  const { boardId } = await call("create_board", {
    title: "Five chapters",
    requestId: randomUUID(),
  });
  let baseRevision = 0;
  async function save(ops: object[]) {
    const receipt = await call("apply_board_ops", {
      boardId,
      baseRevision,
      ops,
      requestId: randomUUID(),
    });
    baseRevision++;
    expect(receipt.revision).toBe(baseRevision);
  }
  const content = (label: string) => ({
    label,
    explanation: "Explain " + label,
    evidence: { kind: "editorial" },
  });
  const graph = [
    ...route.map((id) => ({ op: "addNode", kind: "step", id, content: content(id) })),
    ...route.slice(1).map((to, i) => ({
      op: "addEdge",
      id: "e" + i,
      kind: "sequence",
      from: Object.hasOwn(chapters, to) ? "start" : route[i],
      to,
      content: content("Next " + to),
    })),
  ];
  for (let i = 0; i < graph.length; i += 32) await save(graph.slice(i, i + 32));
  const steps = route.map((targetId) => ({
    id: "s-" + targetId,
    label: "Show " + targetId,
    targetId,
  }));
  const missing = ["agents", "dev", "economy", "safety"];
  const old = steps.filter((s) => !missing.includes(s.targetId));
  const read = () => call("get_board", { boardId });
  await save(old.map((s) => ({ op: "addFocusStep", ...s })));
  expect((await read()).document.focusSteps).toEqual(old);
  await save(
    missing.map((targetId) => {
      const index = route.indexOf(targetId);
      return { op: "addFocusStep", ...steps[index], index };
    }),
  );
  const { document } = await read();
  expect(document.nodes).toHaveLength(36);
  expect(document.edges).toHaveLength(35);
  expect(document.focusSteps).toEqual(steps);
  const review = () => call("get_board_review", { boardId, layout: { width: 1280, height: 720 } });
  expect((await review()).layout.focus.stepIds).toEqual(steps.map((s) => s.id));
  const versionId = await publish(boardId);

  // Revisit a connection many times. The published path remains immutable.
  for (let i = 0; i < 512; i += 32) {
    const more = Array.from({ length: 32 }, (_, j) => ({
      id: "visit" + (i + j),
      label: "Return " + (i + j),
      targetId: "e0",
    }));
    await save(more.map((s) => ({ op: "addFocusStep", ...s })));
    steps.push(...more);
  }
  const end = steps.length - 1;
  await save([{ op: "editFocusStep", id: "s-end", index: end }]);
  steps.push(...steps.splice(35, 1));
  const saved = await read();
  expect(saved.document.focusSteps).toEqual(steps);
  const report = await review();
  expect(report.layout.focus.stepIds).toEqual(steps.map((s) => s.id));
  expect(report.items).toHaveLength(71 + steps.length);
  const { id, token } = report.items.at(-1);
  expect(id).toBe("s-end");
  await call("record_board_review", {
    boardId,
    requestId: randomUUID(),
    findings: [{ id, token, assessment: "acceptable", reason: "Closes the story." }],
  });
  expect((await review()).items.at(-1).latest.stale).toBe(false);
  expect(
    await call(
      "apply_board_ops",
      {
        boardId,
        baseRevision,
        requestId: randomUUID(),
        ops: [
          { op: "editFocusStep", id: "s-start", label: "Partial update" },
          { op: "editFocusStep", id, index: end + 1 },
        ],
      },
      true,
    ),
  ).toMatchObject({ error: "INVALID_GRAPH_OR_LIMIT", currentRevision: baseRevision });
  expect(await read()).toEqual(saved);
  await save([{ op: "editFocusStep", id: "visit0", index: end }]);
  expect((await review()).items.find((item: { id: string }) => item.id === id).latest.stale).toBe(
    true,
  );
  return { boardId, versionId };
}

export async function walkBoardPath(
  origin: string,
  cookie: string,
  { boardId, versionId }: { boardId: string; versionId: string },
  phone: boolean,
) {
  const snapshot = await (await fetch(origin + "/api/public/boards/" + versionId)).json();
  expect(snapshot.steps.map((s: { label: string }) => s.label)).toEqual(
    route.map((target) => "Show " + target),
  );
  if (!chromePath()) return;
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      hasTouch: phone,
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(8000);
    await page.goto(origin + "/b/" + versionId);
    await page.locator(".s-board-scene").waitFor();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    for (const [i, target] of route.entries()) {
      const advance = button(i === 0 ? en.boards.startExplanation : en.boards.nextStep);
      if (phone) await advance.tap();
      else await advance.click();
      await page
        .locator(".s-work__detail.is-step")
        .getByRole("heading", { name: target, exact: true })
        .waitFor();
      expect(await button(en.boards.overview).getAttribute("aria-description")).toBe(
        i + 1 + " / 36",
      );
    }
    await button(en.boards.overview).click();
    await page.locator(".s-work__outline").click();
    const picker = page.locator(".s-work__picker");
    const last = picker.getByRole("button", { name: "Show end", exact: true });
    await last.scrollIntoViewIfNeeded();
    expect(await picker.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await last.click();
    await page
      .locator(".s-work__detail.is-step")
      .getByRole("heading", { name: "end", exact: true })
      .waitFor();

    // The private draft has since grown to 548 steps. Its last step is a
    // connection. The Owner can still add steps and navigate across the wrap.
    const [name, value] = cookie.split("=");
    await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
    await page.goto(origin + "/boards/" + boardId);
    await page.locator(".s-board-scene").waitFor();
    await page.locator(".s-work__outline").click();
    await button(en.boards.addStep).waitFor();
    const tail = picker.getByRole("button", { name: "Return 0", exact: true });
    await tail.scrollIntoViewIfNeeded();
    expect(await picker.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await tail.click();
    await page.locator('.s-work__detail.is-step[aria-description="Return 0"]').waitFor();
    expect(await button(en.boards.overview).getAttribute("aria-description")).toBe("548 / 548");
    await page.keyboard.press("ArrowRight");
    await page.locator('.s-work__detail.is-step[aria-description="Show start"]').waitFor();
  } finally {
    await browser.close();
  }
}
