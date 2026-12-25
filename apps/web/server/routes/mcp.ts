import { publicOAuthCallback } from "../../shared/oauth-callback";
import {
  createMcpHandler,
  isLegacyRequest,
  type McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { defineHandler, useRuntimeConfig } from "nuxt/server";
import { mcpData } from "../lib/database";
import { createToolServer } from "../mcp/tools";

// The SDK's stateless fallback streams legacy replies. Existing clients read one JSON body.
async function legacyJsonResponse(req: Request, server: McpServer) {
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}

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
  if (origin !== null && origin !== publicOrigin) return new Response(null, { status: 403 });
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });

  const { data, credential, platform } = authenticated;
  const server = createToolServer(
    data,
    publicOrigin,
    platform,
    credential.kind === "oauth" ? credential.id : undefined,
    authenticated.capabilities,
    authenticated.record,
  );
  const response = (await isLegacyRequest(req))
    ? await legacyJsonResponse(req, server)
    : await createMcpHandler(() => server, { legacy: "reject" }).fetch(req);
  if (response.ok) await data.recordMcpActivity(credential, server.server.getClientVersion());
  return response;
});
