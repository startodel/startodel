import {
  checkRevision,
  contentWrite,
  previewVersion,
  type ContentWriteOptions,
} from "./content-write.ts";
import { publicLinkTargets } from "./public-links.ts";
import { lockIdentity } from "./sign-in.ts";
import { enrolledTrack, workspaceTrack } from "./enrollment.ts";
import {
  contentLanguageFromTitle,
  LEGAL_TERMS_VERSION,
  resolveAvailableLanguages,
  TrackPublishError,
  inviteAuditIssues,
  InviteAuditError,
  PublicSlugConflict,
  TrackAudience,
  TrackLanguage,
  type TrackVisibility,
  TrackSlug,
  TrackSources,
  TranslationLanguage,
} from "@startodel/core";
import { and, eq, ne, inArray, isNull, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  workspaceTrackColumns,
  ownedCatalogRow,
  type CatalogKey,
  type Transaction,
} from "./owned.ts";
import { recordTermsAcceptance } from "./terms-acceptance.ts";
import { exerciseFindings, type ExerciseAuditHash } from "./track-exercise-audits.ts";
import { auditsForOwner } from "./content-audit.ts";
import { trackChecks } from "./track-check.ts";
import {
  enrollments,
  lessons,
  topics,
  trackTopics,
  profiles,
  trackTranslations,
  tracks,
  users,
} from "./schema.ts";
import { saveTrackTranslation, translationsForUser } from "./translations.ts";
import { reservedTrackSlug, trackSlugFromTitle } from "./track-slug.ts";

type TrackInput = {
  title: string;
  language?: TrackLanguage;
  slug?: string;
  description?: string | null;
  audience?: string | null;
  sources?: TrackSources;
  availableLanguages?: readonly string[];
  revision?: number;
  translation?: {
    language: string;
    title?: string | null;
    description?: string | null;
    audience?: string | null;
  };
};

function fields(input: Partial<TrackInput>) {
  return {
    title: input.title,
    language: input.language === undefined ? undefined : TrackLanguage.parse(input.language),
    description: input.description,
    audience: TrackAudience.parse(input.audience),
    sources: input.sources === undefined ? undefined : TrackSources.parse(input.sources),
    slug: input.slug === undefined ? undefined : TrackSlug.parse(input.slug),
  };
}

// Serialize claims so even simultaneous publishers receive the current public handle.
async function claimPublicSlug(tx: Transaction, slug: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${slug}, 0))`);
  const [holder] = await tx
    .select({ login: users.handle })
    .from(tracks)
    .innerJoin(users, eq(users.id, tracks.userId))
    .where(and(eq(tracks.slug, slug), ne(tracks.visibility, "private")));
  if (holder) throw new PublicSlugConflict(slug, holder.login);
}

export function trackWrites(db: Connection, userId: string, exerciseAuditHash: ExerciseAuditHash) {
  // New Tracks use the Owner's preference when available. Migration 0008 uses only the title.
  async function defaultLanguage(title: string): Promise<TrackLanguage> {
    const [profile] = await db
      .select({ preference: profiles.preferredLanguage })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    return profile?.preference ?? contentLanguageFromTitle(title);
  }
  const ownTrack = (id: string) => and(eq(tracks.userId, userId), eq(tracks.id, id));
  async function writeTrack(
    tx: Transaction,
    key: CatalogKey,
    input: string | Partial<TrackInput>,
    expectedRevision?: number,
  ) {
    const values = typeof input === "string" ? { title: input } : input;
    const patch = fields(values);
    if (patch.slug && reservedTrackSlug(patch.slug)) throw new RangeError("Reserved Track Slug");
    if (patch.slug) await lockIdentity(tx, "workspace-slug:" + userId);
    const [current] = await tx
      .select(workspaceTrackColumns(userId))
      .from(tracks)
      .where(ownedCatalogRow(tracks, userId, key))
      .for("update");
    if (!current) return undefined;
    checkRevision("Track", current, expectedRevision);
    if (
      patch.slug &&
      patch.slug !== current.slug &&
      (await tx.$count(tracks, and(eq(tracks.slug, patch.slug), enrolledTrack(userId, tracks.id))))
    )
      throw new RangeError("Track slug already in use");
    if (current.visibility !== "private" && patch.slug && patch.slug !== current.slug)
      await claimPublicSlug(tx, patch.slug);
    const language = patch.language ?? current.language;
    const nextTranslation = TranslationLanguage.safeParse(language);
    // A simultaneous Translation patch is checked after merging its omitted fields in saveTrackTranslation.
    if (
      language !== current.language &&
      nextTranslation.success &&
      values.translation?.language !== language
    ) {
      const [clash] = await tx
        .select({ language: trackTranslations.language })
        .from(trackTranslations)
        .where(
          and(
            eq(trackTranslations.userId, userId),
            eq(trackTranslations.trackId, current.id),
            eq(trackTranslations.language, nextTranslation.data),
          ),
        );
      if (clash) {
        throw new RangeError(
          `Remove the Track Translation in ${language} before making it the Primary Language`,
        );
      }
    }
    const availableLanguages = resolveAvailableLanguages(
      language,
      values.availableLanguages,
      current.availableLanguages,
    );
    // Revision follows original text. An unchanged resend, including null to null, does not advance it.
    const textChanged =
      (patch.title !== undefined && patch.title !== current.title) ||
      (patch.description !== undefined && patch.description !== current.description) ||
      (patch.audience !== undefined && patch.audience !== current.audience);
    const [track] = await tx
      .update(tracks)
      .set({
        ...patch,
        language,
        availableLanguages,
        readingLanguage:
          current.readingLanguage && availableLanguages.includes(current.readingLanguage)
            ? current.readingLanguage
            : null,
        revision: textChanged ? sql`${tracks.revision} + 1` : undefined,
        updatedAt: new Date(),
      })
      .where(and(eq(tracks.userId, userId), eq(tracks.id, current.id)))
      .returning(workspaceTrackColumns(userId));
    if (!track) return undefined;
    if (values.translation) {
      await saveTrackTranslation(
        tx,
        userId,
        track.id,
        track.language,
        values.translation.language,
        track.revision,
        values.translation,
      );
    }
    return { current, track };
  }
  return {
    async createTrack(input: string | TrackInput) {
      const values = typeof input === "string" ? { title: input } : input;
      const parsed = fields(values);
      const language = parsed.language ?? (await defaultLanguage(values.title));
      const availableLanguages = resolveAvailableLanguages(language, values.availableLanguages, [
        language,
      ]);
      const base = parsed.slug ?? trackSlugFromTitle(values.title);
      return db.transaction(async (tx) => {
        await lockIdentity(tx, "workspace-slug:" + userId);
        for (let n = reservedTrackSlug(base) ? 2 : 1; ; n++) {
          const suffix = n === 1 ? "" : "-" + n;
          const slug = base.slice(0, 120 - suffix.length).replace(/-$/, "") + suffix;
          if (await tx.$count(tracks, and(eq(tracks.slug, slug), enrolledTrack(userId, tracks.id))))
            continue;
          const [track] = await tx
            .insert(tracks)
            .values({
              ...parsed,
              language,
              availableLanguages,
              revision: values.revision ?? 1,
              title: values.title,
              slug,
              userId,
            })
            .onConflictDoNothing({ target: [tracks.userId, tracks.slug] })
            .returning(workspaceTrackColumns(userId));
          if (track) return track;
        }
      });
    },
    updateTrack(key: CatalogKey, input: string | Partial<TrackInput>) {
      return db.transaction(async (tx) => (await writeTrack(tx, key, input))?.track);
    },
    updateTrackDetails(key: CatalogKey, patch: Partial<TrackInput>, options: ContentWriteOptions) {
      return contentWrite(db, options.dryRun, async (tx) => {
        const updated = await writeTrack(tx, key, patch, options.expectedRevision);
        if (!updated) return;
        const { track, current } = updated;
        const language = patch.translation?.language ?? track.language;
        const viewed = await translationsForUser(tx, userId).presentTrack(track, language);
        const targets =
          track.visibility === "private"
            ? []
            : await publicLinkTargets(tx, { trackId: track.id }, language === "ru" ? "ru" : "en");
        return { track: { ...viewed, ...previewVersion(current, options.dryRun) }, targets };
      });
    },
    async setReadingLanguage(key: CatalogKey, language: string) {
      let tag: string;
      try {
        tag = TrackLanguage.parse(language);
      } catch {
        throw new RangeError("Reading Language must be an Available Language");
      }
      return db.transaction(async (tx) => {
        const [current] = await workspaceTrack(tx, userId, key).for("no key update", {
          of: tracks,
        });
        if (!current) return undefined;
        if (!current.availableLanguages.includes(tag)) {
          throw new RangeError("Reading Language must be an Available Language");
        }
        if (current.enrolled) {
          const [saved] = await tx
            .update(enrollments)
            .set({ readingLanguage: tag })
            .where(
              and(
                eq(enrollments.userId, userId),
                eq(enrollments.trackId, current.id),
                isNull(enrollments.leftAt),
              ),
            )
            .returning({ readingLanguage: enrollments.readingLanguage });
          return saved && { ...current, ...saved };
        }
        const [track] = await tx
          .update(tracks)
          .set({ readingLanguage: tag, updatedAt: new Date() })
          .where(and(eq(tracks.userId, userId), eq(tracks.id, current.id)))
          .returning(workspaceTrackColumns(userId));
        return track;
      });
    },
    async termsAcceptance() {
      const [row] = await db
        .select({ version: users.acceptedTermsVersion, at: users.acceptedTermsAt })
        .from(users)
        .where(eq(users.id, userId));
      return row;
    },
    setTrackVisibility(id: string, visibility: TrackVisibility, acceptTerms = false) {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select({ visibility: tracks.visibility, slug: tracks.slug })
          .from(tracks)
          .where(ownTrack(id))
          .for("update");
        if (!current) return;
        const changeVisibility = async (publishedTermsVersion?: string | null) =>
          (
            await tx
              .update(tracks)
              .set({
                visibility,
                publishedTermsVersion,
                pinOrder: visibility === "public" ? undefined : null,
                updatedAt: new Date(),
              })
              .where(ownTrack(id))
              .returning(workspaceTrackColumns(userId))
          )[0];
        if (visibility === "private") return changeVisibility(null);
        const [user] = await tx
          .select({ version: users.acceptedTermsVersion, at: users.acceptedTermsAt })
          .from(users)
          .where(eq(users.id, userId))
          .for("no key update");
        if (current.visibility === "private") await claimPublicSlug(tx, current.slug);
        if (visibility !== current.visibility) {
          // Parent row locks also exclude new memberships, Lessons and TopicEdges via their FKs.
          const members = await tx
            .select({ id: topics.id })
            .from(trackTopics)
            .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, trackTopics.topicId)))
            .where(and(eq(trackTopics.userId, userId), eq(trackTopics.trackId, id)))
            .orderBy(topics.id)
            .for("update");
          const locked = members.length
            ? await tx
                .select({ id: lessons.id, title: lessons.title, blocks: lessons.blocks })
                .from(lessons)
                .where(
                  and(
                    eq(lessons.userId, userId),
                    inArray(
                      lessons.topicId,
                      members.map((topic) => topic.id),
                    ),
                  ),
                )
                .orderBy(lessons.id)
                .for("share")
            : [];
          if (visibility === "invite") {
            const summary = await auditsForOwner(tx, userId, exerciseAuditHash).lessonBlockAudits(
              locked,
            );
            if (!summary.length) throw new InviteAuditError([]);
            const blocked = inviteAuditIssues(
              summary,
              await exerciseFindings(tx, userId, id, exerciseAuditHash),
            );
            if (blocked.length) throw new InviteAuditError(blocked);
          }
          const report = await trackChecks(tx, userId).checkTrack(id);
          if (!report) throw new Error("Locked Track disappeared");
          if (!report.ok)
            throw new TrackPublishError(
              report.issues.filter((issue) => issue.severity === "error"),
            );
        }
        if (user?.version !== LEGAL_TERMS_VERSION || !user.at) {
          if (!acceptTerms)
            throw new RangeError(
              "The user must accept the current Publishing rules and Terms of Use in the Startodel app before sharing a Track.",
            );
          await recordTermsAcceptance(tx, userId, "publish");
        }
        return changeVisibility(
          current.visibility === visibility ? undefined : LEGAL_TERMS_VERSION,
        );
      });
    },
  };
}
