import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expect, test } from "vite-plus/test";
import { createDatabase, forUser } from "@startodel/db";
import * as schema from "@startodel/db/schema";
import { fixtureIdentity } from "./fixture-identity.ts";

const url = process.env.DATABASE_URL_TEST;

test.skipIf(!url)("polling for the first owned or enrolled Track is one read", async () => {
  const db = createDatabase(url!);
  const queries: string[] = [];
  const observed = drizzle({
    client: db.$client,
    schema,
    logger: { logQuery: (sql) => queries.push(sql) },
  });
  const handles = ["poll-owner", "poll-learner"].map((name) => fixtureIdentity(name));
  try {
    const [owner, learner] = await db
      .insert(schema.users)
      .values(handles.map((handle) => ({ handle, login: handle })))
      .returning();
    const track = await forUser(db, owner!.id).createTrack("First Track");
    async function hasTrack(userId: string, expected: boolean) {
      expect((await forUser(db, userId).getDashboard()).tracks.length > 0).toBe(expected);
      queries.length = 0;
      expect(await forUser(observed, userId).getDashboardOnboarding()).toEqual({
        hasTrack: expected,
        hasConnectedAgent: false,
      });
      expect(queries).toHaveLength(1);
      expect(queries[0]).toMatch(/^select /i);
      expect(queries[0]).not.toMatch(/review_items|lessons|exercise_attempts/i);
    }
    await hasTrack(owner!.id, true);
    await hasTrack(learner!.id, false);
    await db
      .update(schema.tracks)
      .set({ visibility: "invite" })
      .where(eq(schema.tracks.id, track.id));
    await hasTrack(learner!.id, false);
    await db.insert(schema.enrollments).values({ trackId: track.id, userId: learner!.id });
    await hasTrack(learner!.id, true);
    await db
      .update(schema.tracks)
      .set({ visibility: "private" })
      .where(eq(schema.tracks.id, track.id));
    await hasTrack(learner!.id, true);
    await forUser(db, learner!.id).leaveTrack(track.id);
    await hasTrack(learner!.id, false);
  } finally {
    try {
      await db.delete(schema.users).where(inArray(schema.users.handle, handles));
    } finally {
      await db.$client.end();
    }
  }
});
