import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  isMcpScope,
  mcpScopes,
  registeredScopeAllows,
  scopeIncludes,
  type McpCapability,
  type McpScope,
} from "@startodel/core";
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Connection, Database } from "./index.ts";
import { ownedId } from "./owned.ts";
import {
  oauthClients as clients,
  oauthConnections as grants,
  oauthRefreshTokens as tokens,
  oauthRequests as requests,
  type ClientAuthMethod,
} from "./schema.ts";

const opaque = () => randomBytes(32).toString("base64url");
function oauthDigest(
  appSecret: string,
  purpose: "client_secret" | "request" | "code" | "refresh_token",
  value: string,
) {
  if (!appSecret) throw new Error("NUXT_APP_SECRET is required");
  const key = createHmac("sha256", appSecret).update("startodel:oauth:v1").digest();
  return createHmac("sha256", key)
    .update(purpose + "\0")
    .update(value)
    .digest("hex");
}

// Fail closed even if an incompatible writer previously stored a default
// 'mcp' request or grant under a scoped client. The client PK bounds the lookup.
function withinRegistration(row: typeof requests | typeof grants) {
  return sql`exists (select 1 from ${clients} registered where registered.id = ${row.clientId}
    and string_to_array(${row.scope}, ' ') <@ string_to_array(registered.scope, ' '))`;
}
const active = and(
  withinRegistration(grants),
  isNull(grants.revokedAt),
  gt(grants.lastUsedAt, sql`now() - interval '90 days'`),
);
export const exchangedConnection = and(active, sql`${grants.exchangedAt} is not null`);
const usedNow = sql`clock_timestamp()`;

export class InvalidOAuthScope extends Error {}
export type OAuthIssuance = { scoped: boolean; platformOwnerIds: readonly string[] };

function mayIssue(scope: McpScope, policy?: OAuthIssuance, userId?: string) {
  return (
    isMcpScope(scope) &&
    (scope === "mcp" ||
      (policy?.scoped === true &&
        (userId === undefined ||
          !scopeIncludes(scope, "platform") ||
          policy.platformOwnerIds.includes(userId))))
  );
}

function checkTokenScope(stored: McpScope, requested?: McpScope) {
  if (!isMcpScope(stored) || (requested !== undefined && requested !== stored))
    throw new InvalidOAuthScope();
}

export function grantAllows(name: McpCapability) {
  return inArray(
    grants.scope,
    mcpScopes.filter((scope) => scopeIncludes(scope, name)),
  );
}

export async function registerOAuthClient(
  db: Database,
  appSecret: string,
  input: {
    name?: string;
    redirectUris: string[];
    authMethod: ClientAuthMethod;
    scope?: McpScope;
  },
  policy?: OAuthIssuance,
) {
  if (input.scope !== undefined && !mayIssue(input.scope, policy)) throw new InvalidOAuthScope();
  const secret = input.authMethod === "none" ? undefined : opaque();
  const [client] = await db
    .insert(clients)
    .values({ ...input, secretHash: secret && oauthDigest(appSecret, "client_secret", secret) })
    .returning({ id: clients.id, createdAt: clients.createdAt });
  return { ...client!, secret };
}

export async function oauthClient(db: Database, id: string) {
  const [client] = await db.select().from(clients).where(eq(clients.id, id));
  return client;
}

export async function authenticateOAuthClient(
  db: Database,
  appSecret: string,
  id: string,
  method: ClientAuthMethod,
  secret?: string,
) {
  const client = await oauthClient(db, id);
  if (!client || client.authMethod !== method) return false;
  if (method === "none") return secret === undefined;
  return (
    !!secret &&
    !!client.secretHash &&
    timingSafeEqual(
      Buffer.from(client.secretHash, "hex"),
      Buffer.from(oauthDigest(appSecret, "client_secret", secret), "hex"),
    )
  );
}

type Authorization = Pick<
  typeof requests.$inferInsert,
  "clientId" | "redirectUri" | "resource" | "challenge" | "state" | "scope"
>;
export async function beginAuthorization(
  db: Database,
  appSecret: string,
  input: Authorization,
  policy?: OAuthIssuance,
) {
  const client = await oauthClient(db, input.clientId);
  if (!client || !isMcpScope(client.scope)) throw new InvalidOAuthScope();
  const scope = input.scope === undefined ? client.scope : input.scope;
  if (!mayIssue(scope, policy) || !registeredScopeAllows(client.scope, scope))
    throw new InvalidOAuthScope();
  const request = opaque();
  await db.transaction(async (tx) => {
    await tx.delete(requests).where(lt(requests.expiresAt, usedNow));
    await tx
      .insert(requests)
      .values({ ...input, scope, hash: oauthDigest(appSecret, "request", request) });
  });
  return request;
}

function pending(appSecret: string, request: string) {
  return and(
    withinRegistration(requests),
    eq(requests.hash, oauthDigest(appSecret, "request", request)),
    gt(requests.expiresAt, usedNow),
  );
}

export function connectionsForUser(db: Connection, userId: string) {
  return {
    async preview(appSecret: string, request: string, policy?: OAuthIssuance) {
      const [row] = await db
        .select({ name: clients.name, redirectUri: requests.redirectUri, scope: requests.scope })
        .from(requests)
        .innerJoin(clients, eq(clients.id, requests.clientId))
        .where(pending(appSecret, request));
      if (row && mayIssue(row.scope, policy, userId))
        return { name: row.name, host: new URL(row.redirectUri).host, scope: row.scope };
    },
    decide(appSecret: string, request: string, allow: boolean, policy?: OAuthIssuance) {
      return db.transaction(async (tx) => {
        const [input] = await tx.delete(requests).where(pending(appSecret, request)).returning();
        if (!input) return;
        const { clientId, redirectUri, resource, challenge, state } = input;
        let code: string | undefined;
        if (allow) {
          if (!mayIssue(input.scope, policy, userId)) throw new InvalidOAuthScope();
          code = opaque();
          await tx.insert(grants).values({
            clientId,
            redirectUri,
            resource,
            challenge,
            userId,
            scope: input.scope,
            codeHash: oauthDigest(appSecret, "code", code),
          });
        }
        return { redirectUri, state, code };
      });
    },
    async list() {
      const rows = await db
        .select({
          id: grants.id,
          scope: grants.scope,
          exchangedAt: grants.exchangedAt,
          name: clients.name,
          redirectUri: grants.redirectUri,
          createdAt: grants.createdAt,
          lastUsedAt: grants.lastUsedAt,
          lastActiveAt: grants.lastActiveAt,
          clientName: grants.clientName,
          clientVersion: grants.clientVersion,
        })
        .from(grants)
        .innerJoin(clients, eq(clients.id, grants.clientId))
        .where(
          and(
            eq(grants.userId, userId),
            active,
            or(sql`${grants.exchangedAt} is not null`, gt(grants.codeExpiresAt, usedNow)),
          ),
        )
        .orderBy(desc(grants.createdAt));
      return rows.map(({ redirectUri, ...row }) => ({ ...row, host: new URL(redirectUri).host }));
    },
    async revoke(id: string) {
      const [row] = await db
        .update(grants)
        .set({ revokedAt: usedNow })
        .where(ownedId(grants, userId, id))
        .returning({ id: grants.id });
      return row;
    },
  };
}

type Grant = typeof grants.$inferSelect;
async function issueRefresh(db: Connection, appSecret: string, grant: Grant) {
  const refreshToken = opaque();
  await db.insert(tokens).values({
    hash: oauthDigest(appSecret, "refresh_token", refreshToken),
    userId: grant.userId,
    connectionId: grant.id,
  });
  return {
    userId: grant.userId,
    clientId: grant.clientId,
    grantId: grant.id,
    resource: grant.resource,
    scope: grant.scope,
    refreshToken,
  };
}

export function exchangeOAuthCode(
  db: Database,
  appSecret: string,
  input: {
    clientId: string;
    resource: string;
    redirectUri: string;
    code: string;
    verifier: string;
    scope?: McpScope;
  },
  policy?: OAuthIssuance,
) {
  const challenge = createHash("sha256").update(input.verifier).digest("base64url");
  return db.transaction(async (tx) => {
    const [grant] = await tx
      .select()
      .from(grants)
      .where(
        and(
          withinRegistration(grants),
          eq(grants.codeHash, oauthDigest(appSecret, "code", input.code)),
          eq(grants.clientId, input.clientId),
          eq(grants.redirectUri, input.redirectUri),
          eq(grants.resource, input.resource),
          eq(grants.challenge, challenge),
          isNull(grants.revokedAt),
        ),
      )
      .for("update");
    if (!grant) return;
    checkTokenScope(grant.scope, input.scope);
    const owned = ownedId(grants, grant.userId, grant.id);
    if (grant.exchangedAt) {
      await tx.update(grants).set({ revokedAt: usedNow }).where(owned);
      return;
    }
    if (grant.codeExpiresAt.getTime() <= Date.now()) return;
    if (!mayIssue(grant.scope, policy, grant.userId)) throw new InvalidOAuthScope();
    await tx.update(grants).set({ exchangedAt: usedNow, lastUsedAt: usedNow }).where(owned);
    return issueRefresh(tx, appSecret, grant);
  });
}

export function refreshOAuthGrant(
  db: Database,
  appSecret: string,
  clientId: string,
  resource: string,
  refresh: string,
  scope?: McpScope,
) {
  const fingerprint = eq(tokens.hash, oauthDigest(appSecret, "refresh_token", refresh));
  return db.transaction(async (tx) => {
    // Serialize every generation on the parent, then read rotation time in a fresh statement.
    const [row] = await tx
      .select({ grant: grants })
      .from(tokens)
      .innerJoin(grants, and(eq(grants.id, tokens.connectionId), eq(grants.userId, tokens.userId)))
      .where(
        and(
          fingerprint,
          eq(grants.clientId, clientId),
          eq(grants.resource, resource),
          exchangedConnection,
        ),
      )
      .for("update", { of: grants });
    if (!row) return;
    const { grant } = row;
    checkTokenScope(grant.scope, scope);
    const owned = ownedId(grants, grant.userId, grant.id);
    const family = and(eq(tokens.connectionId, grant.id), eq(tokens.userId, grant.userId));
    const [token] = await tx
      .select({
        late: sql<boolean>`${tokens.rotatedAt} <= clock_timestamp() - interval '60 seconds'`,
      })
      .from(tokens)
      .where(and(family, fingerprint));
    if (!token || token.late) {
      await tx.update(grants).set({ revokedAt: usedNow }).where(owned);
      return;
    }
    await tx
      .update(tokens)
      .set({ rotatedAt: usedNow })
      .where(and(family, isNull(tokens.rotatedAt)));
    await tx.update(grants).set({ lastUsedAt: usedNow }).where(owned);
    return issueRefresh(tx, appSecret, grant);
  });
}

export function hasOAuthConnection(userId: string, capability: McpCapability) {
  return sql`exists(select 1 from ${grants} where ${grants.userId}=${userId}
    and ${exchangedConnection} and ${grantAllows(capability)})`;
}

export type AccessGrant = {
  userId: string;
  grantId: string;
  clientId: string;
  resource: string;
  scope: McpScope;
};
function matchingGrant(access: AccessGrant) {
  if (!isMcpScope(access.scope)) return sql`false`;
  return and(
    eq(grants.scope, access.scope),
    ownedId(grants, access.userId, access.grantId),
    eq(grants.clientId, access.clientId),
    eq(grants.resource, access.resource),
  );
}
export async function resolveOAuthAccess(db: Database, access: AccessGrant) {
  const [row] = await db
    .select({ userId: grants.userId })
    .from(grants)
    .where(and(matchingGrant(access), exchangedConnection));
  return row?.userId ?? null;
}
export async function revokeOAuthAccess(db: Database, access: AccessGrant) {
  await db
    .update(grants)
    .set({ revokedAt: usedNow })
    .where(and(matchingGrant(access), exchangedConnection));
}
export async function revokeOAuthRefresh(
  db: Database,
  appSecret: string,
  clientId: string,
  refresh: string,
) {
  await db
    .update(grants)
    .set({ revokedAt: usedNow })
    .where(
      and(
        eq(grants.clientId, clientId),
        sql`exists (
    select 1 from ${tokens} where ${tokens.hash} = ${oauthDigest(appSecret, "refresh_token", refresh)} and ${tokens.userId} = ${grants.userId} and ${tokens.connectionId} = ${grants.id})`,
      ),
    );
}
