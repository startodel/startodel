import { attributeSignup, type VisitorInput } from "./traffic.ts";
import { randomInt } from "node:crypto";
import { PublicHandle } from "@startodel/core";
import { and, eq, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Connection, Database } from "./index.ts";
import { profiles, providerIdentities, users } from "./schema.ts";

export const sessionFields = {
  id: users.id,
  login: users.login,
  name: users.name,
  avatarUrl: users.avatarUrl,
};
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function lockIdentity(tx: Connection, key: string) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

export type GitHubIdentity = {
  githubId: bigint;
  login: string;
  name: string | null;
  avatarUrl: string | null;
  verifiedPrimaryEmail?: string;
};

export type GoogleIdentity = {
  sub: string;
  email?: string;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
};

type Provider = typeof providerIdentities.$inferSelect.provider;
type AccountInput = Pick<typeof users.$inferInsert, "email" | "name" | "avatarUrl">;

function handleBase(value: string) {
  const local = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-|-$/g, "");
  return PublicHandle.safeParse(local).success ? local : "learner";
}

async function ensureProfile(
  tx: Connection,
  user: Pick<typeof users.$inferSelect, keyof typeof sessionFields>,
) {
  await tx
    .insert(profiles)
    .values({ userId: user.id })
    .onConflictDoNothing({ target: profiles.userId });
  return user;
}

async function createUser(
  tx: Connection,
  input: AccountInput,
  base: string,
  method: Provider | "email",
  visitor?: VisitorInput,
  githubLogin?: string,
) {
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : method === "email" ? String(randomInt(1000, 1000000)) : "-" + n;
    const handle = base.slice(0, 40 - suffix.length).replace(/-$/, "") + suffix;
    const [user] = await tx
      .insert(users)
      .values({
        ...input,
        handle,
        login: githubLogin ?? handle,
        name: method === "email" ? handle : input.name,
      })
      .onConflictDoNothing({ target: users.handle })
      .returning(sessionFields);
    if (user) {
      if (visitor) await attributeSignup(tx, user.id, visitor);
      return ensureProfile(tx, user);
    }
  }
}

export async function accountForEmail(tx: Connection, email: string, visitor?: VisitorInput) {
  // The caller holds the email lock through account creation or a change of address.
  const [existing] = await tx
    .select(sessionFields)
    .from(users)
    .where(eq(users.email, email))
    .for("update");
  if (existing) return ensureProfile(tx, existing);
  return createUser(tx, { email }, handleBase(email.split("@")[0]!), "email", visitor);
}

export class SignInConflict extends Error {}

type ProviderAccount = {
  provider: Provider;
  subject: string;
  label?: string;
  base: string;
  verifiedEmail?: string;
  name: string | null;
  avatarUrl: string | null;
};

export function signInWithGitHub(
  db: Database,
  identity: GitHubIdentity,
  linkOwner?: string,
  visitor?: VisitorInput,
) {
  const { githubId, login, name, avatarUrl, verifiedPrimaryEmail } = identity;
  const base = login.toLowerCase();
  return signInWithProvider(
    db,
    {
      provider: "github",
      subject: String(githubId),
      label: login,
      base: PublicHandle.safeParse(base).success ? base : "learner",
      verifiedEmail: verifiedPrimaryEmail,
      name,
      avatarUrl,
    },
    linkOwner,
    visitor,
  );
}

export function signInWithGoogle(
  db: Database,
  identity: GoogleIdentity,
  linkOwner?: string,
  visitor?: VisitorInput,
) {
  const { sub, email, emailVerified, name, avatarUrl } = identity;
  if (!sub) throw new Error("Missing Google subject");
  const verifiedEmail = emailVerified === true ? email : undefined;
  return signInWithProvider(
    db,
    {
      provider: "google",
      subject: sub,
      label: verifiedEmail || name || undefined,
      base: handleBase(email?.split("@")[0] || name || "learner"),
      verifiedEmail,
      name,
      avatarUrl,
    },
    linkOwner,
    visitor,
  );
}

function signInWithProvider(
  db: Database,
  identity: ProviderAccount,
  linkOwner?: string,
  visitor?: VisitorInput,
) {
  const { provider, subject, label, base, name, avatarUrl } = identity;
  const email = identity.verifiedEmail && normalizeEmail(identity.verifiedEmail);
  const githubLogin = provider === "github" ? label : undefined;
  return db.transaction(async (tx) => {
    await lockIdentity(tx, provider + ":" + subject);
    if (email) await lockIdentity(tx, "email:" + email);
    const [bound] = await tx
      .select()
      .from(providerIdentities)
      .where(
        and(eq(providerIdentities.provider, provider), eq(providerIdentities.subject, subject)),
      );
    const accounts =
      bound || email || linkOwner
        ? await tx
            .select()
            .from(users)
            .where(
              or(
                bound && eq(users.id, bound.userId),
                email ? eq(users.email, email) : undefined,
                linkOwner ? eq(users.id, linkOwner) : undefined,
              ),
            )
            .orderBy(users.id)
            .for("update")
        : [];
    const address = email ? accounts.find((u) => u.email === email) : undefined;
    const owner = accounts.find((u) => u.id === linkOwner);
    const known = accounts.find((u) => u.id === bound?.userId);
    if (known && !known.email && address && known.id !== address.id) throw new SignInConflict();
    if (
      linkOwner &&
      (!owner || (known && known.id !== linkOwner) || (address && address.id !== linkOwner))
    )
      throw new SignInConflict();

    const existing = known ?? owner ?? address;
    let user;
    if (existing) {
      const [connected] = await tx
        .select()
        .from(providerIdentities)
        .where(
          and(
            eq(providerIdentities.userId, existing.id),
            eq(providerIdentities.provider, provider),
          ),
        );
      if (connected && connected.subject !== subject) throw new SignInConflict();
      const [updated] = await tx
        .update(users)
        .set({
          ...(githubLogin && { login: githubLogin, name, avatarUrl }),
          ...(!existing.email && email && { email }),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning(sessionFields);
      user = await ensureProfile(tx, updated!);
    } else {
      user = await createUser(
        tx,
        { email: email || null, name, avatarUrl },
        base,
        provider,
        visitor,
        githubLogin,
      );
    }
    const display = label || user.login;
    await tx
      .insert(providerIdentities)
      .values({ provider, subject, userId: user.id, label: display })
      .onConflictDoUpdate({
        target: [providerIdentities.provider, providerIdentities.subject],
        set: { label: display },
      });
    return user;
  });
}

export function signInMethods(db: Connection, userId: string) {
  return {
    async getSignInMethods() {
      const github = alias(providerIdentities, "github");
      const google = alias(providerIdentities, "google");
      const [row] = await db
        .select({ email: users.email, github: github.label, google: google.label })
        .from(users)
        .leftJoin(github, and(eq(github.userId, users.id), eq(github.provider, "github")))
        .leftJoin(google, and(eq(google.userId, users.id), eq(google.provider, "google")))
        .where(eq(users.id, userId));
      return row;
    },
    async unlinkProvider(provider: Provider, available: Record<Provider | "email", boolean>) {
      return db.transaction(async (tx) => {
        const owned = eq(providerIdentities.userId, userId);
        const method = and(owned, eq(providerIdentities.provider, provider));
        const [target] = await tx.select().from(providerIdentities).where(method);
        // Match sign-in lock order. Serialize different removals on the User as well.
        if (target) await lockIdentity(tx, provider + ":" + target.subject);
        const [owner] = await tx
          .select({ ...sessionFields, email: users.email, handle: users.handle })
          .from(users)
          .where(eq(users.id, userId))
          .for("update");
        if (!owner) return;
        const { email, handle, ...session } = owner;
        const methods = await tx.select().from(providerIdentities).where(owned);
        const current = methods.find((m) => m.provider === provider);
        // A retry after disconnection leaves any newer connection intact.
        if (!target || current?.subject !== target.subject) return session;
        if (
          !(available.email && email) &&
          !methods.some((m) => m.provider !== provider && available[m.provider])
        )
          return;
        await tx.delete(providerIdentities).where(method);
        const [user] = await tx
          .update(users)
          .set({
            ...(provider === "github" && { login: handle, avatarUrl: null }),
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning(sessionFields);
        return user;
      });
    },
  };
}
