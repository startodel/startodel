import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { expect, test } from "vite-plus/test";
import type { PlatformStats } from "../server/mcp/platform";
import type { UserData } from "../server/mcp/register";
import { createToolServer } from "../server/mcp/tools";

const data = {
  async getNextStepState() {
    return {
      nextStep: { kind: "first-track" },
      secondaryReview: false,
      state: { onboarded: false, tracks: 0, topics: 0, openGrills: 0, dueReviews: 0 },
      suggestions: [],
      profile: null,
    };
  },
} as unknown as UserData;

async function reportedVersion(platform?: PlatformStats) {
  const server = createToolServer(data, "https://startodel.example", platform);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "contract-test", version: "0" });
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const version = client.getServerVersion()?.version;
    const result = await client.callTool({ name: "get_guide", arguments: {} });
    const content = result.content[0];
    if (content?.type !== "text") throw new Error("Expected text content");
    const { contractVersion } = JSON.parse(content.text) as { contractVersion: string };
    return { version, contractVersion };
  } finally {
    await client.close();
    await server.close();
  }
}

test("initialize reports 1.0.0 plus the catalog contractVersion on a cold cache", async () => {
  const learner = await reportedVersion();
  const warmed = await reportedVersion();
  const owner = await reportedVersion({} as PlatformStats);
  expect(learner.contractVersion).toMatch(/^[a-f0-9]{12}$/);
  expect(learner.version).toBe(`1.0.0+${learner.contractVersion}`);
  expect(learner.version).toMatch(/^1\.0\.0\+[a-f0-9]{12}$/);
  expect(learner.version).not.toBe("1.0.0");
  expect(warmed.version).toBe(learner.version);
  expect(owner.contractVersion).toMatch(/^[a-f0-9]{12}$/);
  expect(owner.version).toBe(`1.0.0+${owner.contractVersion}`);
  expect(owner.version).not.toBe(learner.version);
});
