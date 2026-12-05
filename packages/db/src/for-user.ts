import { analyticsForAuthor } from "./author-analytics.ts";
import { recordMcpActivity, type McpCredential, type AgentClient } from "./mcp-activity.ts";
import { signInMethods } from "./sign-in.ts";
import { ownerTrackColumns, ownedCatalogRow, type CatalogKey } from "./owned.ts";
import { forkSource } from "./public.ts";
import { flagsForUser } from "./flags.ts";
import { forkTrack } from "./fork.ts";
import { recordTermsAcceptance } from "./terms-acceptance.ts";
import { trackWrites } from "./track-writes.ts";
import { practiceForUser } from "./practice.ts";
import { progressForUser } from "./progress.ts";
import { grillsForUser } from "./grills.ts";
import { exercisesForUser } from "./exercises.ts";
import { lessonsForUser } from "./lessons.ts";
import { masteryForUser } from "./mastery.ts";
import { publicProfileSettings } from "./public-profile-settings.ts";
import { DEFAULT_TIME_ZONE, ProfilePatch, resolveTimeZone } from "@startodel/core";
import { catalogForUser } from "./catalog.ts";
import { readingForUser } from "./reading.ts";
import { translationsForUser } from "./translations.ts";
import { trackChecks } from "./track-check.ts";
import { tokensForUser } from "./mcp-tokens.ts";
import { connectionsForUser } from "./oauth.ts";
import { and, eq, getTableColumns } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  exerciseAttempts,
  forkLessonSources,
  grillSessions,
  lessons as sourceLessons,
  profiles,
  termsAcceptances,
  tracks,
  trackTopics,
  users,
} from "./schema.ts";

export function forUser(db: Connection, userId: string, timeZone = DEFAULT_TIME_ZONE) {
  const zone = resolveTimeZone(timeZone);
  const ownProfile = eq(profiles.userId, userId);
  const ownTracks = eq(tracks.userId, userId);
  const ownTrack = (id: string) => and(ownTracks, eq(tracks.id, id));

  async function updateProfile(connection: Connection, patch: ProfilePatch) {
    const [profile] = await connection
      .update(profiles)
      .set({ ...ProfilePatch.parse(patch), updatedAt: new Date() })
      .where(ownProfile)
      .returning();
    return profile;
  }

  async function getTrack(key: CatalogKey) {
    const [track] = await db
      .select(ownerTrackColumns)
      .from(tracks)
      .where(ownedCatalogRow(tracks, userId, key));
    return track;
  }

  async function getFork(sourceId: string) {
    const [copy] = await db
      .select(ownerTrackColumns)
      .from(tracks)
      .where(and(ownTracks, eq(tracks.forkedFromTrackId, sourceId)))
      .orderBy(tracks.createdAt, tracks.id)
      .limit(1);
    return copy;
  }
  const catalog = catalogForUser(db, userId);
  const checks = trackChecks(db, userId);
  const lessons = lessonsForUser(db, userId);
  const mastery = masteryForUser(db, userId, zone);
  return {
    ...signInMethods(db, userId),
    forkTrack: (login: string, slug: string) => forkTrack(db, userId, login, slug),
    getFork,
    async publicTrackViewer(slug: string) {
      const [source] = await forkSource(db, undefined, slug, userId);
      if (!source) return undefined;
      const track = source.isOwner ? source : await getFork(source.id);
      const graph = track && (await catalog.getTrackGraph(track.id));
      return {
        role: source.isOwner ? ("owner" as const) : ("learner" as const),
        fork:
          !source.isOwner && graph
            ? { slug: graph.track.slug, lessonId: graph.nextLesson?.id }
            : null,
        progress:
          graph?.topics
            .filter((topic) => topic.readCount > 0 || topic.level > 0)
            .map(({ slug, level, readCount, lessonCount }) => ({
              slug,
              level,
              readCount,
              lessonCount,
            })) ?? [],
      };
    },
    async publicLessonViewer(slug: string, lessonId: string) {
      const [source] = await forkSource(db, undefined, slug, userId)
        .innerJoin(
          trackTopics,
          and(eq(trackTopics.userId, tracks.userId), eq(trackTopics.trackId, tracks.id)),
        )
        .innerJoin(
          sourceLessons,
          and(
            eq(sourceLessons.userId, trackTopics.userId),
            eq(sourceLessons.topicId, trackTopics.topicId),
            eq(sourceLessons.id, lessonId),
          ),
        );
      if (!source) return undefined;
      if (source.isOwner) return { role: "owner" as const, lessonId, trackSlug: slug };
      const copy = await getFork(source.id);
      if (!copy) return { role: "learner" as const, lessonId: null, trackSlug: null };
      const [mapping] = await db
        .select({ lessonId: forkLessonSources.lessonId })
        .from(forkLessonSources)
        .where(
          and(
            eq(forkLessonSources.userId, userId),
            eq(forkLessonSources.trackId, copy.id),
            eq(forkLessonSources.sourceLessonId, lessonId),
          ),
        );
      return {
        role: "learner" as const,
        lessonId: mapping?.lessonId ?? null,
        trackSlug: copy.slug,
      };
    },
    ...catalog,
    ...flagsForUser(db, userId),
    ...analyticsForAuthor(db, userId),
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
    ...exercisesForUser(db, userId),
    ...practiceForUser(db, userId, zone),
    ...progressForUser(db, userId, zone),
    ...grillsForUser(db, userId, zone),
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
    updateProfile(input: string[] | ProfilePatch) {
      return updateProfile(db, Array.isArray(input) ? { goals: input } : input);
    },
    saveQuestionnaire(
      answers: Pick<ProfilePatch, "stack" | "goals" | "experience" | "notes" | "yearsOfExperience">,
      acceptance?: { privacyVersion: string },
    ) {
      return db.transaction(async (tx) => {
        // Serialize the acceptance timestamp with publishing and the first Profile update.
        const [profile] = await tx
          .select({ onboardedAt: profiles.onboardedAt })
          .from(users)
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .where(ownProfile)
          .for("no key update");
        if (!profile) return;
        if (profile.onboardedAt) return updateProfile(tx, answers);
        if (!acceptance)
          throw new RangeError(
            "Accept the Terms of Use and consent to personal data processing to complete onboarding.",
          );
        const acceptedAt = new Date();
        await recordTermsAcceptance(tx, userId, "onboarding", acceptedAt);
        await tx.insert(termsAcceptances).values({
          userId,
          document: "privacy",
          version: acceptance.privacyVersion,
          source: "onboarding",
          acceptedAt,
        });
        return updateProfile(tx, { ...answers, onboardedAt: acceptedAt });
      });
    },
    listTracks() {
      return db
        .select(ownerTrackColumns)
        .from(tracks)
        .where(ownTracks)
        .orderBy(tracks.createdAt, tracks.id);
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
        await tx
          .update(exerciseAttempts)
          .set({ trackId: null })
          .where(and(eq(exerciseAttempts.userId, userId), eq(exerciseAttempts.trackId, track.id)));
        await tx.delete(tracks).where(ownTrack(track.id));
        return track;
      });
    },
  };
}
