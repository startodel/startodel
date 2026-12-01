import { randomInt, randomUUID } from "node:crypto";
import { expect, test } from "vite-plus/test";
import { createDatabase, forUser, signInWithGitHub, signInWithGoogle } from "@startodel/db";

const url = process.env.DATABASE_URL_TEST;
test.skipIf(!url)(
  "Google sign-in keeps the same User and handle when the provider email changes",
  async () => {
    const db = createDatabase(url!);
    const subject = randomUUID();
    const identity = {
      sub: subject,
      email: "Study+Group@example.test",
      emailVerified: false,
      name: "Study Group",
      avatarUrl: "https://example.test/avatar",
    };
    try {
      const [first, concurrent] = await Promise.all([
        signInWithGoogle(db, identity),
        signInWithGoogle(db, identity),
      ]);
      expect(first).toMatchObject({ name: identity.name, avatarUrl: identity.avatarUrl });
      expect(first.id).toBe(concurrent.id);
      expect(first.login).toMatch(/^study-group(?:-\d+)?$/);
      const owner = forUser(db, first.id);
      expect(await owner.getSignInMethods()).toMatchObject({ email: null });
      const updated = await signInWithGoogle(db, {
        ...identity,
        email: subject + "@example.test",
        emailVerified: true,
      });
      expect(updated.id).toBe(first.id);
      expect(await owner.getPublicHandle()).toBe(first.login);
    } finally {
      await db.$client.query(
        "delete from users where id in (select user_id from provider_identities where provider='google' and subject=$1)",
        [subject],
      );
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "two linked providers without email cannot both disconnect concurrently",
  async () => {
    const db = createDatabase(url!);
    const github = await signInWithGitHub(db, {
      githubId: BigInt(-randomInt(1, 2 ** 47)),
      login: "provider-account",
      name: null,
      avatarUrl: null,
    });
    const google = {
      sub: randomUUID(),
      emailVerified: false,
      name: "Provider Account",
      avatarUrl: null,
    };
    let otherId: string | undefined;
    try {
      const other = await signInWithGoogle(db, { ...google, sub: randomUUID() });
      otherId = other.id;
      expect(other.login).toMatch(/^provider-account-\d+$/);
      expect((await signInWithGoogle(db, google, github.id)).id).toBe(github.id);
      const owner = forUser(db, github.id);
      const available = { email: false, google: true, github: true };
      const results = await Promise.all([
        owner.unlinkProvider("github", available),
        owner.unlinkProvider("google", available),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      const methods = await owner.getSignInMethods();
      expect([methods?.github, methods?.google].filter(Boolean)).toHaveLength(1);
    } finally {
      await db.$client.query("delete from users where id=any($1::uuid[])", [
        [github.id, otherId].filter(Boolean),
      ]);
      await db.$client.end();
    }
  },
);
