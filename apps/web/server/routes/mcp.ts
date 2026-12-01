import { publicOAuthCallback } from "../../shared/oauth-callback";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { defineHandler, useRuntimeConfig } from "nuxt/server";
import { mcpData } from "../lib/database";
import { createToolServer } from "../mcp/tools";

export default defineHandler(async (event) => {
  const { req } = event;
  const publicOrigin = new URL(publicOAuthCallback(useRuntimeConfig().oauth) || req.url).origin;
  const token = /^Bearer +([^\s]+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const authenticated = token && (await mcpData(token, publicOrigin));
  if (!authenticated)
    return new Response(null, {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer resource_metadata="${publicOrigin}/.well-known/oauth-protected-resource/mcp"`,
      },
    });
  const origin = req.headers.get("origin");
  if (origin !== null) {
    if (origin !== publicOrigin) return new Response(null, { status: 403 });
  }
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });

  const { data, credential } = authenticated;
  const server = createToolServer(data, publicOrigin);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(req);
    if (response.ok) await data.recordMcpActivity(credential, server.server.getClientVersion());
    return response;
  } finally {
    await server.close();
  }
});
