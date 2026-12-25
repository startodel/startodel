import { listTrackProbes } from "./track-probes.ts";
import { evidenceForOwner } from "./probe-evidence.ts";
import { probesForOwner } from "./probe-validity.ts";
import { boardsForOwner } from "./boards.ts";
import { lessonReviewView, type LessonReviewRequest } from "./lesson-review-view.ts";
import { verificationJobsForOwner } from "./verification-jobs.ts";
import { runnerVerificationsForOwner } from "./runner-verifications.ts";
import { assertTrackDeletion, type DeleteTrackOptions } from "./delete-progress.ts";
import { trackExercisesForLearner } from "./track-exercise-practice.ts";
import { trackExercisesForOwner } from "./track-exercises.ts";
import { resetsForUser } from "./track-reset.ts";
import { sharedTrackReader } from "./public.ts";
import { exerciseAuditHasher } from "./track-exercise-audits.ts";
import { auditsForOwner } from "./content-audit.ts";
import { inviteCodesForOwner } from "./invite-codes.ts";
import { analyticsForAuthor } from "./author-analytics.ts";
import { recordMcpActivity, type McpCredential, type AgentClient } from "./mcp-activity.ts";
import { signInMethods } from "./sign-in.ts";
import { workspaceTrackColumns, ownedCatalogRow, type CatalogKey } from "./owned.ts";
import { enrollmentForUser, enrolledTrack, readableTrack, workspaceTrack } from "./enrollment.ts";
import { flagsForUser } from "./flags.ts";
import { trackWrites } from "./track-writes.ts";
import { practiceForUser } from "./practice.ts";
import { progressForUser } from "./progress.ts";
import { grillsForUser } from "./grills.ts";
import { lessonsForUser } from "./lessons.ts";
import { masteryForUser } from "./mastery.ts";
import { publicProfileSettings } from "./public-profile-settings.ts";
import {
  DEFAULT_TIME_ZONE,
  ProfilePatch,
  resolveTimeZone,
  type TrackProbes,
} from "@startodel/core";
import { catalogForUser } from "./catalog.ts";
import { readingForUser } from "./reading.ts";
import { translationsForUser } from "./translations.ts";
import { trackScorecards } from "./track-scorecard.ts";
import { trackChecks } from "./track-check.ts";
import { tokensForUser } from "./mcp-tokens.ts";
import { connectionsForUser } from "./oauth.ts";
import { and, eq, isNull, ne, getTableColumns } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  exerciseAttempts,
  grillSessions,
  lessons as sourceLessons,
  mcpFriction,
  mcpFrictionLimits,
  mcpOutcomes,
  profiles,
  tracks,
  trackTopics,
  users,
} from "./schema.ts";

export function forUser(
  db: Connection,
  userId: string,
  timeZone = DEFAULT_TIME_ZONE,
  orderSeed?: (exerciseId: string) => string,
  appSecret?: string,
) {
  const zone = resolveTimeZone(timeZone);
  const auditHash = exerciseAuditHasher(appSecret);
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
    boards: boardsForOwner(db, userId, appSecret),
    listTrackProbes: (input: TrackProbes) => listTrackProbes(db, userId, input),
    ...probesForOwner(db, userId),
    ...evidenceForOwner(db, userId),
    ...trackScorecards(db, userId, auditHash),
    ...signInMethods(db, userId),
    sharedTracks: sharedTrackReader(db, userId),
    verificationJobs: verificationJobsForOwner(db, userId),
    verifications: runnerVerificationsForOwner(db, userId),
    ...auditsForOwner(db, userId, auditHash),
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
    ...trackWrites(db, userId, auditHash),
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
    ...trackExercisesForOwner(db, userId, auditHash),
    ...trackExercisesForLearner(db, userId, orderSeed),
    ...practiceForUser(db, userId, zone),
    ...progressForUser(db, userId, zone),
    ...grillsForUser(db, userId, zone),
    ...lessons,
    getLessonReviewView: (input: LessonReviewRequest) => lessonReviewView(db, userId, input),
    ...mastery,
    recordMcpActivity: (credential: McpCredential, client?: AgentClient) =>
      recordMcpActivity(db, userId, credential, client),
    deleteMcpDiagnostics: async () => {
      await db.transaction(async (tx) => {
        await tx.delete(mcpFrictionLimits).where(eq(mcpFrictionLimits.userId, userId));
        await tx.delete(mcpFriction).where(eq(mcpFriction.userId, userId));
        await tx.delete(mcpOutcomes).where(eq(mcpOutcomes.userId, userId));
      });
    },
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
    listTracks() {
      return db
        .select(workspaceTrackColumns(userId))
        .from(tracks)
        .where(readableTrack(userId))
        .orderBy(tracks.createdAt, tracks.id);
    },
    getTrack,
    getTrackHeader: async (key: CatalogKey) => (await workspaceTrack(db, userId, key, true))[0],
    getTrackBySlug: (slug: string) => getTrack({ slug }),
    deleteTrack(key: CatalogKey, options?: DeleteTrackOptions) {
      return db.transaction(async (tx) => {
        // Serialize new learner data with the check and the original delete.
        const [track] = await tx
          .select({ id: tracks.id, revision: tracks.revision })
          .from(tracks)
          .where(ownedCatalogRow(tracks, userId, key))
          .for("update");
        if (!track) return undefined;
        await assertTrackDeletion(tx, userId, track, options);
        await tx
          .update(grillSessions)
          .set({ trackOwnerId: null, trackId: null, updatedAt: new Date() })
          .where(and(eq(grillSessions.trackOwnerId, userId), eq(grillSessions.trackId, track.id)));
        await tx
          .update(exerciseAttempts)
          .set({ trackOwnerId: null, trackId: null })
          .where(
            and(
              isNull(exerciseAttempts.exerciseId),
              eq(exerciseAttempts.trackOwnerId, userId),
              eq(exerciseAttempts.trackId, track.id),
            ),
          );
        await tx.delete(tracks).where(ownTrack(track.id));
        return { id: track.id };
      });
    },
  };
}
