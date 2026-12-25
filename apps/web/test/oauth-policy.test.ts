import { test, expect, vi } from "vite-plus/test";
import { registration, scope, resourceIndicator, tokenScope } from "../server/lib/oauth-policy";

test("DCR accepts secure redirects and native loopback, rejects other origins and fragments", () => {
  for (const url of [
    "https://chatgpt.com/connector_platform_oauth_redirect",
    "http://localhost:8080/cb",
    "http://127.0.0.1/cb",
  ])
    expect(registration({ redirect_uris: [url] }).redirect_uris).toEqual([url]);
  for (const url of [
    "http://example.org/cb",
    "https://example.org/cb#frag",
    "https://name@example.org/cb",
    "http://localhost.example/cb",
    "file:///example",
  ])
    expect(() => registration({ redirect_uris: [url] })).toThrow();
  expect(() => registration({ redirect_uris: [] })).toThrow();
});
test("scope defaults to mcp and the resource indicator identifies the exact MCP endpoint", () => {
  for (const value of [undefined, "", "  ", "mcp"]) expect(scope(value)).toBe("mcp");
  expect(() => scope("mcp other")).toThrow();
  expect(() => resourceIndicator("https://example.org", "https://other.test/mcp")).toThrow();
  for (const value of [undefined, "", "https://example.org/mcp"])
    expect(resourceIndicator("https://example.org", value)).toBe("https://example.org/mcp");
});

test("access JWT verification pins the issuer, audience, signature, scope and expiration", async () => {
  const { signAccess, verifyAccess } = await import("../server/lib/oauth-jwt");
  const issuer = "https://startodel.example";
  const grant = {
    userId: crypto.randomUUID(),
    grantId: crypto.randomUUID(),
    scope: "mcp" as const,
    clientId: crypto.randomUUID(),
    resource: issuer + "/mcp",
  };
  const secret = crypto.randomUUID();
  const token = await signAccess(secret, issuer, grant);
  expect(await verifyAccess(secret, issuer, token)).toEqual(grant);
  expect(await verifyAccess(crypto.randomUUID(), issuer, token)).toBeUndefined();
  for (const jwt of [
    await signAccess(secret, "https://foreign.example", grant),
    await signAccess(secret, issuer, { ...grant, resource: issuer + "/other" }),
  ])
    expect(await verifyAccess(secret, issuer, jwt)).toBeUndefined();
  const claims = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
  expect(claims.exp - claims.iat).toBe(3600);
  expect(claims.scope).toBe("mcp");
  vi.useFakeTimers();
  try {
    vi.setSystemTime(claims.exp * 1000);
    expect(await verifyAccess(secret, issuer, token)).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

test("DCR and authorize normalize distinct scope tokens, only token requests inherit issued grants", () => {
  const client = { redirect_uris: ["https://example.test/return"], scope: "mcp:boards mcp:author" };
  expect(() => registration(client)).toThrow("invalid_scope");
  const { scope: assigned } = registration(client, true);
  expect(assigned).toBe("mcp:author mcp:boards");
  expect(scope(undefined, true, assigned)).toBe(assigned);
  expect(scope("mcp:boards", true, assigned)).toBe("mcp:boards");
  expect(() => scope(undefined, false, assigned)).toThrow("invalid_scope");
  expect(() => scope("mcp:author", true, "mcp")).toThrow("invalid_scope");
  for (const value of ["", " ", "mcp", "mcp:learner", "mcp:boards mcp:boards", "mcp mcp:author"])
    expect(() => scope(value, true, assigned)).toThrow("invalid_scope");
  for (const value of ["", " ", " mcp "]) expect(tokenScope(value)).toBe("mcp");
  expect(tokenScope(undefined)).toBeUndefined();
  expect(tokenScope(assigned)).toBe(assigned);
  expect(tokenScope(client.scope)).toBe(assigned);
  for (const value of [
    "mcp:learner mcp:learner",
    "mcp mcp:author",
    "mcp:unknown",
    "mcp:boards  mcp:author",
  ])
    expect(() => tokenScope(value)).toThrow("invalid_scope");
});

test("a valid signature cannot rescue a missing, mixed or noncanonical scope claim", async () => {
  const { verifyAccess, signAccess } = await import("../server/lib/oauth-jwt");
  const { SignJWT } = await import("jose");
  const { hkdfSync } = await import("node:crypto");
  const secret = crypto.randomUUID(),
    issuer = "https://startodel.example";
  const key = new Uint8Array(hkdfSync("sha256", secret, "startodel", "mcp:oauth:access:v1", 32));
  const grant = {
    userId: crypto.randomUUID(),
    clientId: crypto.randomUUID(),
    grantId: crypto.randomUUID(),
    resource: issuer + "/mcp",
    scope: "mcp:author mcp:boards" as const,
  };
  expect(await verifyAccess(secret, issuer, await signAccess(secret, issuer, grant))).toEqual(
    grant,
  );
  for (const scope of [
    undefined,
    null,
    "",
    "mcp:boards mcp:author",
    "mcp mcp:learner",
    ["mcp"],
    grant.scope,
  ]) {
    const jwt = await new SignJWT({ client_id: grant.clientId, grant_id: grant.grantId, scope })
      .setIssuer(issuer)
      .setIssuedAt()
      .setJti(crypto.randomUUID())
      .setSubject(grant.userId)
      .setAudience(grant.resource)
      .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
      .setExpirationTime("1h")
      .sign(key);
    expect(await verifyAccess(secret, issuer, jwt)).toEqual(
      scope === grant.scope ? grant : undefined,
    );
  }
});
