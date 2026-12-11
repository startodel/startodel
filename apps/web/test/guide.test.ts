import { expect, test } from "vite-plus/test";
import { deriveContractVersion, levelHint } from "../server/mcp/guide";

test("the contract version follows the advertised Tools and the guide content", () => {
  const tool = {
    description: "Read a section",
    inputSchema: { type: "object", properties: { name: { type: "string" } } },
    annotations: { readOnlyHint: true },
  };
  const tools = { read_guide: tool, get_guide: { ...tool, description: "Choose a workflow" } };
  const guide = [{ body: "First edition" }];
  const version = deriveContractVersion(tools, guide);
  expect(deriveContractVersion({ get_guide: tools.get_guide, read_guide: tool }, guide)).toBe(
    version,
  );
  for (const change of [
    { description: "Read a chapter or reference" },
    { inputSchema: { ...tool.inputSchema, required: ["name"] } },
    { outputSchema: { type: "object", required: ["body"] } },
    { annotations: { readOnlyHint: false } },
  ]) {
    expect(deriveContractVersion({ ...tools, read_guide: { ...tool, ...change } }, guide)).not.toBe(
      version,
    );
  }
  expect(deriveContractVersion(tools, [{ body: "Second edition" }])).not.toBe(version);
});

test("the reported grade takes precedence over years when estimating Lesson depth", () => {
  expect(levelHint("junior", 8)).toBe("beginner");
  expect(levelHint("middle", null)).toBe("intermediate");
  expect(levelHint("senior", 1)).toBe("senior");
  expect(levelHint("lead", null)).toBe("senior");
  expect(levelHint(null, 0)).toBe("beginner");
  expect(levelHint(null, 1)).toBe("beginner");
  expect(levelHint(null, 2)).toBe("intermediate");
  expect(levelHint(null, 4)).toBe("intermediate");
  expect(levelHint(null, 5)).toBe("senior");
  expect(levelHint(null, null)).toBeNull();
});
