import {
  contentLanguageFromTitle,
  LEGAL_TERMS_VERSION,
  resolveAvailableLanguages,
  TrackPublishError,
  PublicSlugConflict,
  TrackLanguage,
  TrackSlug,
  TrackSources,
  TranslationLanguage,
} from "@startodel/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownerTrackColumns, ownedCatalogRow, type CatalogKey, type Transaction } from "./owned.ts";
import { recordTermsAcceptance } from "./terms-acceptance.ts";
import { trackChecks } from "./track-check.ts";
import {
  lessons,
  topics,
  trackTopics,
  profiles,
  trackTranslations,
  tracks,
  users,
} from "./schema.ts";
import { saveTrackTranslation } from "./translations.ts";
import { reservedTrackSlug, trackSlugFromTitle } from "./track-slug.ts";

type TrackInput = {
  title: string;
  language?: TrackLanguage;
  slug?: string;
  description?: string | null;
  sources?: TrackSources;
  availableLanguages?: readonly string[];
  revision?: number;
  translation?: {
    language: string;
    title?: string | null;
    description?: string | null;
  };
};
type ForkSource = { id: string; login: string; slug: string };

function fields(input: Partial<TrackInput>) {
  return {
    title: input.title,
    language: input.language === undefined ? undefined : TrackLanguage.parse(input.language),
    description: input.description,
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
    .where(and(eq(tracks.slug, slug), eq(tracks.public, true)));
  if (holder) throw new PublicSlugConflict(slug, holder.login);
}

export function trackWrites(db: Connection, userId: string) {
  // New Tracks use the Owner's preference when available. Migration 0008 uses only the title.
  async function defaultLanguage(title: string): Promise<TrackLanguage> {
    const [profile] = await db
      .select({ preference: profiles.preferredLanguage })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    return profile?.preference ?? contentLanguageFromTitle(title);
  }
  const ownTrack = (id: string) => and(eq(tracks.userId, userId), eq(tracks.id, id));
  return {
    async createTrack(input: string | TrackInput, source?: ForkSource) {
      const values = typeof input === "string" ? { title: input } : input;
      const parsed = fields(values);
      const language = parsed.language ?? (await defaultLanguage(values.title));
      const availableLanguages = resolveAvailableLanguages(language, values.availableLanguages, [
        language,
      ]);
      const base = parsed.slug ?? trackSlugFromTitle(values.title);
      for (let n = reservedTrackSlug(base) ? 2 : 1; ; n++) {
        const suffix = n === 1 ? "" : "-" + n;
        const slug = base.slice(0, 120 - suffix.length).replace(/-$/, "") + suffix;
        const [track] = await db
          .insert(tracks)
          .values({
            ...parsed,
            language,
            availableLanguages,
            revision: values.revision ?? 1,
            title: values.title,
            slug,
            userId,
            forkedFromTrackId: source?.id,
            forkedFromLogin: source?.login,
            forkedFromSlug: source?.slug,
          })
          .onConflictDoNothing({ target: [tracks.userId, tracks.slug] })
          .returning(ownerTrackColumns);
        if (track) return track;
      }
    },
    async updateTrack(key: CatalogKey, input: string | Partial<TrackInput>) {
      const values = typeof input === "string" ? { title: input } : input;
      const patch = fields(values);
      if (patch.slug && reservedTrackSlug(patch.slug)) throw new RangeError("Reserved Track Slug");
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select(ownerTrackColumns)
          .from(tracks)
          .where(ownedCatalogRow(tracks, userId, key))
          .for("update");
        if (!current) return undefined;
        if (current.public && patch.slug && patch.slug !== current.slug)
          await claimPublicSlug(tx, patch.slug);
        const language = patch.language ?? current.language;
        const nextTranslation = TranslationLanguage.safeParse(language);
        if (language !== current.language && nextTranslation.success) {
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
          const removesClash =
            values.translation?.language === language &&
            values.translation.title === null &&
            (values.translation.description === null ||
              values.translation.description === undefined);
          if (clash && !removesClash) {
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
        const textChanged = patch.title !== undefined || patch.description !== undefined;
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
          .returning(ownerTrackColumns);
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
        return track;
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
        const [current] = await tx
          .select(ownerTrackColumns)
          .from(tracks)
          .where(ownedCatalogRow(tracks, userId, key))
          .for("update");
        if (!current) return undefined;
        if (!current.availableLanguages.includes(tag)) {
          throw new RangeError("Reading Language must be an Available Language");
        }
        const [track] = await tx
          .update(tracks)
          .set({ readingLanguage: tag, updatedAt: new Date() })
          .where(and(eq(tracks.userId, userId), eq(tracks.id, current.id)))
          .returning(ownerTrackColumns);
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
    setTrackVisibility(id: string, visible: boolean, acceptTerms = false) {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select({ public: tracks.public, slug: tracks.slug })
          .from(tracks)
          .where(ownTrack(id))
          .for("update");
        if (!current) return;
        const changeVisibility = async (publishedTermsVersion?: string | null) =>
          (
            await tx
              .update(tracks)
              .set({
                public: visible,
                publishedTermsVersion,
                pinOrder: visible ? undefined : null,
                updatedAt: new Date(),
              })
              .where(ownTrack(id))
              .returning(ownerTrackColumns)
          )[0];
        if (!visible) return changeVisibility(null);
        const [user] = await tx
          .select({ version: users.acceptedTermsVersion, at: users.acceptedTermsAt })
          .from(users)
          .where(eq(users.id, userId))
          .for("no key update");
        if (!current.public) {
          await claimPublicSlug(tx, current.slug);
          // Parent row locks also exclude new memberships, Lessons and TopicEdges via their FKs.
          const members = await tx
            .select({ id: topics.id })
            .from(trackTopics)
            .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, trackTopics.topicId)))
            .where(and(eq(trackTopics.userId, userId), eq(trackTopics.trackId, id)))
            .orderBy(topics.id)
            .for("update");
          if (members.length)
            await tx
              .select({ id: lessons.id })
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
              .for("share");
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
              "The user must accept the current Publishing rules and Terms of Use in the Startodel app before publishing.",
            );
          await recordTermsAcceptance(tx, userId, "publish");
        }
        return changeVisibility(current.public ? undefined : LEGAL_TERMS_VERSION);
      });
    },
  };
}
