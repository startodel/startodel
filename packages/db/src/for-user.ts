import { resetsForUser } from "./track-reset.ts";
import { sharedTrackReader } from "./public.ts";
import { auditsForOwner } from "./content-audit.ts";
import { inviteCodesForOwner } from "./invite-codes.ts";
import { analyticsForAuthor } from "./author-analytics.ts";
import { recordMcpActivity, type McpCredential, type AgentClient } from "./mcp-activity.ts";
import { signInMethods } from "./sign-in.ts";
import { workspaceTrackColumns, ownedCatalogRow, type CatalogKey } from "./owned.ts";
import { enrollmentForUser, enrolledTrack, readableTrack, workspaceTrack } from "./enrollment.ts";
import { flagsForUser } from "./flags.ts";
import { recordTermsAcceptance } from "./terms-acceptance.ts";
import { trackWrites } from "./track-writes.ts";
import { practiceForUser } from "./practice.ts";
import { progressForUser } from "./progress.ts";
import { grillsForUser } from "./grills.ts";
import { exercisesForUser } from "./exercises.ts";
import { listPracticeQueue, practiceByTopic } from "./practice-queue.ts";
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
import { and, eq, ne, getTableColumns } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  exerciseAttempts,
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
    return (await workspaceTrack(db, userId, key))[0];
  }
  function publicSource(slug: string) {
    return db
      .select({
        id: tracks.id,
        visibility: tracks.visibility,
        isOwner: eq(tracks.userId, userId),
        enrolled: enrolledTrack(userId, tracks.id),
      })
      .from(tracks)
      .where(and(ne(tracks.visibility, "private"), eq(tracks.slug, slug)));
  }
  const catalog = catalogForUser(db, userId);
  const checks = trackChecks(db, userId);
  const lessons = lessonsForUser(db, userId);
  const mastery = masteryForUser(db, userId, zone);
  return {
    ...signInMethods(db, userId),
    sharedTracks: sharedTrackReader(db, userId),
    ...auditsForOwner(db, userId),
    ...inviteCodesForOwner(db, userId),
    ...enrollmentForUser(db, userId),
    ...resetsForUser(db, userId),
    async publicTrackViewer(slug: string) {
      const [source] = await publicSource(slug);
      if (!source) return undefined;
      const track = source.isOwner || source.enrolled ? source : undefined;
      const graph = track && (await catalog.getTrackGraph(track.id));
      return {
        role: source.isOwner
          ? ("owner" as const)
          : source.enrolled
            ? ("learner" as const)
            : ("guest" as const),
        workspace:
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
      const [source] = await publicSource(slug)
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
      if (source.visibility === "invite" && !source.isOwner && !source.enrolled) return;
      if (source.isOwner) return { role: "owner" as const, lessonId, trackSlug: slug };
      return source.enrolled
        ? { role: "learner" as const, lessonId, trackSlug: slug }
        : { role: "guest" as const, lessonId: null, trackSlug: null };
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
      const [assessment, summaries, related, practice] = await Promise.all([
        mastery.getMastery(topic.id),
        lessons.listLessonSummaries(topic.id),
        catalog.relatedTopics(topic.id),
        practiceByTopic(db, userId, [topic.id]),
      ]);
      return {
        topic,
        mastery: assessment ?? { level: 0 as const, evidence: null },
        ...practice(topic.id),
        lessons: summaries,
        ...related,
      };
    },
    ...exercisesForUser(db, userId),
    listPracticeQueue: () => listPracticeQueue(db, userId, zone),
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
        .select(workspaceTrackColumns(userId))
        .from(tracks)
        .where(readableTrack(userId))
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
          .set({ trackOwnerId: null, trackId: null, updatedAt: new Date() })
          .where(and(eq(grillSessions.trackOwnerId, userId), eq(grillSessions.trackId, track.id)));
        await tx
          .update(exerciseAttempts)
          .set({ trackOwnerId: null, trackId: null })
          .where(
            and(eq(exerciseAttempts.trackOwnerId, userId), eq(exerciseAttempts.trackId, track.id)),
          );
        await tx.delete(tracks).where(ownTrack(track.id));
        return track;
      });
    },
  };
}
