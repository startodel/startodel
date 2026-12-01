import { recordMcpActivity, type McpCredential, type AgentClient } from "./mcp-activity.ts";
import { signInMethods } from "./sign-in.ts";
import { ownedCatalogRow, type CatalogKey } from "./owned.ts";
import { forkSource } from "./public.ts";
import { forkTrack } from "./fork.ts";
import { trackWrites } from "./track-writes.ts";
import { practiceForUser } from "./practice.ts";
import { progressForUser } from "./progress.ts";
import { grillsForUser } from "./grills.ts";
import { lessonsForUser } from "./lessons.ts";
import { masteryForUser } from "./mastery.ts";
import { publicProfileSettings } from "./public-profile-settings.ts";
import { ProfilePatch } from "@startodel/core";
import { catalogForUser } from "./catalog.ts";
import { readingForUser } from "./reading.ts";
import { translationsForUser } from "./translations.ts";
import { trackChecks } from "./track-check.ts";
import { tokensForUser } from "./mcp-tokens.ts";
import { connectionsForUser } from "./oauth.ts";
import { and, eq, getTableColumns } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { grillSessions, profiles, tracks, users } from "./schema.ts";

export function forUser(db: Connection, userId: string) {
  const ownProfile = eq(profiles.userId, userId);
  const ownTracks = eq(tracks.userId, userId);
  const ownTrack = (id: string) => and(ownTracks, eq(tracks.id, id));

  async function getTrack(key: CatalogKey) {
    const [track] = await db
      .select()
      .from(tracks)
      .where(ownedCatalogRow(tracks, userId, key));
    return track;
  }

  async function getFork(sourceId: string) {
    const [copy] = await db
      .select()
      .from(tracks)
      .where(and(ownTracks, eq(tracks.forkedFromTrackId, sourceId)))
      .orderBy(tracks.createdAt, tracks.id)
      .limit(1);
    return copy;
  }
  const catalog = catalogForUser(db, userId);
  const checks = trackChecks(db, userId);
  const lessons = lessonsForUser(db, userId);
  const mastery = masteryForUser(db, userId);
  return {
    ...signInMethods(db, userId),
    forkTrack: (login: string, slug: string) => forkTrack(db, userId, login, slug),
    getFork,
    async publicTrackViewer(slug: string) {
      const [source] = await forkSource(db, undefined, slug, userId);
      if (!source) return undefined;
      if (source.isOwner) return { role: "owner" as const, fork: null };
      const copy = await getFork(source.id);
      const graph = copy ? await catalog.getTrackGraph(copy.id) : undefined;
      return {
        role: "learner" as const,
        fork: graph ? { slug: graph.track.slug, lessonId: graph.nextLesson?.id } : null,
      };
    },
    ...catalog,
    ...translationsForUser(db, userId),
    ...readingForUser(db, userId),
    ...checks,
    ...publicProfileSettings(db, userId),
    ...trackWrites(db, userId),
    async getTopicDetails(key: CatalogKey) {
      const topic = await catalog.getTopic(key);
      if (!topic) return undefined;
      const [assessment, summaries, related] = await Promise.all([
        mastery.getMastery(topic.id),
        lessons.listLessonSummaries(topic.id),
        catalog.relatedTopics(topic.id),
      ]);
      return {
        topic,
        mastery: assessment ?? { level: 0 as const, evidence: null },
        lessons: summaries,
        ...related,
      };
    },
    ...practiceForUser(db, userId),
    ...progressForUser(db, userId),
    ...grillsForUser(db, userId),
    ...lessons,
    ...mastery,
    recordMcpActivity: (credential: McpCredential, client?: AgentClient) =>
      recordMcpActivity(db, userId, credential, client),
    mcpTokens: tokensForUser(db, userId),
    connections: connectionsForUser(db, userId),
    async getPublicHandle() {
      const [owner] = await db
        .select({ handle: users.handle })
        .from(users)
        .where(eq(users.id, userId));
      return owner?.handle;
    },
    async getProfileWithLogin() {
      const [profile] = await db
        .select({ ...getTableColumns(profiles), login: users.login })
        .from(profiles)
        .innerJoin(users, eq(users.id, profiles.userId))
        .where(ownProfile);
      return profile;
    },
    async getProfile() {
      const [profile] = await db.select().from(profiles).where(ownProfile);
      return profile;
    },
    async updateProfile(input: string[] | ProfilePatch) {
      const [profile] = await db
        .update(profiles)
        .set({
          ...ProfilePatch.parse(Array.isArray(input) ? { goals: input } : input),
          updatedAt: new Date(),
        })
        .where(ownProfile)
        .returning();
      return profile;
    },
    listTracks() {
      return db.select().from(tracks).where(ownTracks).orderBy(tracks.createdAt, tracks.id);
    },
    getTrack,
    getTrackBySlug: (slug: string) => getTrack({ slug }),
    deleteTrack(key: CatalogKey) {
      return db.transaction(async (tx) => {
        // Block new references until existing GrillSessions have been detached.
        const [track] = await tx
          .select({ id: tracks.id })
          .from(tracks)
          .where(ownedCatalogRow(tracks, userId, key))
          .for("update");
        if (!track) return undefined;
        await tx
          .update(grillSessions)
          .set({ trackId: null, updatedAt: new Date() })
          .where(and(eq(grillSessions.userId, userId), eq(grillSessions.trackId, track.id)));
        await tx.delete(tracks).where(ownTrack(track.id));
        return track;
      });
    },
  };
}
