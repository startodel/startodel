import { sql } from "drizzle-orm";
import { mcpScopes, type McpScope } from "@startodel/core";
import type {
  AnswerSource,
  BoardDocument,
  BoardReviewBatch,
  BoardReviewSubject,
  BoardSnapshot,
  BoardBatch,
  BoardAgentBatch,
  BoardCompact,
  BoardCompactResult,
  BoardInverse,
  AuditRubric,
  LessonRubric,
  BlockAudit,
  SubjectAudit,
  QuizConfidence,
  QuizReasks,
  FlagKind,
  ExerciseAssessment,
  ExerciseAssessmentMethod,
  ExerciseReport,
  EvidenceBinding,
  EvidenceEntry,
  ProbeChallenge,
  ProbeProposal,
  ProbeRetraction,
  ProbeReceipts,
  ProfileLink,
  LessonBlocks,
  LessonTerms,
  LessonTranslationTerms,
  LessonTranslationBlocks,
  MasteryLevel,
  ProfileQuestionnaire,
  PreferredLanguage,
  StoredExercise,
  TrackLanguage,
  TrackSources,
  TrackVisibility,
  ExerciseTranslation,
  TranslationLanguage,
  Verdict,
} from "@startodel/core";
import {
  type AnyPgColumn,
  bigint,
  check,
  date,
  foreignKey,
  integer,
  jsonb,
  smallint,
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

function rowColumns() {
  return {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  };
}

export const users = pgTable(
  "users",
  {
    ...rowColumns(),
    acceptedTermsVersion: text("accepted_terms_version"),
    acceptedTermsAt: timestamp("accepted_terms_at", { withTimezone: true }),
    email: text("email").unique(),
    handle: text("handle").notNull().unique(),
    login: text("login").notNull(),
    name: text("name"),
    avatarUrl: text("avatar_url"),
  },
  (t) => [check("users_normalized_email", sql`${t.email} = lower(trim(${t.email}))`)],
);

export const mcpOutcomes = pgTable(
  "mcp_outcomes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    tool: varchar("tool", { length: 64 }).notNull(),
    outcome: text("outcome").notNull(),
    calls: integer("calls").notNull(),
    durationMs: bigint("duration_ms", { mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day, t.tool, t.outcome] }),
    index("mcp_outcomes_day").on(t.day),
    check("mcp_outcomes_tool", sql`${t.tool} ~ '^[a-z][a-z0-9_]*$'`),
    check(
      "mcp_outcomes_outcome",
      sql`${t.outcome} in ('success','invalid_input','invalid_output','not_found','tool_error')`,
    ),
    check(
      "mcp_outcomes_totals",
      sql`${t.calls} between 1 and 1000000 and ${t.durationMs} between 0 and ${t.calls}::bigint * 300000`,
    ),
  ],
);

const owner = () =>
  uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
const time = (name: string) => timestamp(name, { withTimezone: true });

export const mcpFriction = pgTable(
  "mcp_friction",
  {
    userId: owner(),
    day: date("day").notNull(),
    tool: varchar("tool", { length: 64 }).notNull(),
    section: varchar("section", { length: 64 }).notNull().default(""),
    category: text("category").notNull(),
    effect: text("effect").notNull(),
    reports: integer("reports").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day, t.tool, t.section, t.category, t.effect] }),
    index("mcp_friction_day").on(t.day),
    check("mcp_friction_tool", sql`${t.tool} ~ '^[a-z][a-z0-9_]*$'`),
    check("mcp_friction_section", sql`${t.section} ~ '^[a-z0-9-]*$'`),
    check(
      "mcp_friction_category",
      sql`${t.category} in ('guide_too_broad','unclear_guidance','literal_term_match','missing_projection','schema_mismatch','missing_capability')`,
    ),
    check(
      "mcp_friction_effect",
      sql`${t.effect} in ('blocked','worked_around','retried_once','retried_2_to_3','retried_4_plus')`,
    ),
    check("mcp_friction_reports", sql`${t.reports} between 1 and 240`),
  ],
);

export const mcpFrictionLimits = pgTable(
  "mcp_friction_limits",
  {
    userId: owner().primaryKey(),
    hourUtc: timestamp("hour_utc").notNull(),
    used: integer("used").notNull(),
  },
  (t) => [
    index("mcp_friction_limits_hour").on(t.hourUtc),
    check("mcp_friction_limits_used", sql`${t.used} between 1 and 10`),
  ],
);

export const trafficState = pgTable(
  "traffic_state",
  {
    singleton: boolean("singleton").primaryKey().default(true),
    saltDay: date("salt_day").notNull(),
    salt: text("salt").notNull(),
    collectedSince: time("collected_since").defaultNow().notNull(),
  },
  (t) => [check("traffic_state_singleton", sql`${t.singleton}`)],
);

function landingColumns() {
  return {
    path: text("path").notNull(),
    referrerHost: text("referrer_host"),
    utmSource: varchar("utm_source", { length: 128 }),
    utmMedium: varchar("utm_medium", { length: 128 }),
    utmCampaign: varchar("utm_campaign", { length: 128 }),
  };
}

export const pageVisits = pgTable(
  "page_visits",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    createdAt: time("created_at").defaultNow().notNull(),
    ...landingColumns(),
    device: text("device").$type<"mobile" | "tablet" | "desktop">().notNull(),
    visitorHash: text("visitor_hash").notNull(),
  },
  (t) => [
    check("page_visits_device", sql`${t.device} in ('mobile', 'tablet', 'desktop')`),
    index("page_visits_created").on(t.createdAt),
    index("page_visits_visitor_created").on(t.visitorHash, t.createdAt),
  ],
);

export const signupSources = pgTable("signup_sources", {
  userId: owner().primaryKey(),
  ...landingColumns(),
});

export const termsAcceptances = pgTable(
  "terms_acceptances",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    userId: owner(),
    document: text("document").$type<"terms" | "privacy">().notNull(),
    version: text("version").notNull(),
    acceptedAt: time("accepted_at").defaultNow(),
    source: text("source").$type<"onboarding" | "publish" | "backfill">().notNull(),
  },
  (t) => [
    index("terms_acceptances_user_document_at").on(t.userId, t.document, t.acceptedAt),
    check("terms_acceptances_document", sql`${t.document} in ('terms', 'privacy')`),
    check("terms_acceptances_source", sql`${t.source} in ('onboarding', 'publish', 'backfill')`),
    check("terms_acceptances_time", sql`${t.acceptedAt} is not null or ${t.source} = 'backfill'`),
  ],
);

export const providerIdentities = pgTable(
  "provider_identities",
  {
    userId: owner(),
    provider: text("provider").$type<"github" | "google">().notNull(),
    subject: text("subject").notNull(),
    label: text("label").notNull(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.subject] }), unique().on(t.userId, t.provider)],
);

export const emailChallenges = pgTable(
  "email_challenges",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    purpose: text("purpose").$type<"sign_in" | "change_email">().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    tokenHash: text("token_hash"),
    returnTo: text("return_to"),
    attempts: smallint("attempts").notNull().default(0),
    createdAt: time("created_at").notNull().defaultNow(),
    expiresAt: time("expires_at")
      .notNull()
      .default(sql`now() + interval '15 minutes'`),
    consumedAt: time("consumed_at"),
  },
  (t) => [
    index("email_challenges_email_created").on(t.email, t.createdAt),
    index("email_challenges_created").on(t.createdAt),
    check(
      "email_challenges_purpose",
      sql`(${t.purpose}='sign_in' and ${t.userId} is null and ${t.tokenHash} is not null) or (${t.purpose}='change_email' and ${t.userId} is not null and ${t.tokenHash} is null)`,
    ),
  ],
);

export const authRateEvents = pgTable(
  "auth_rate_events",
  {
    key: text("key").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("auth_rate_events_key_created").on(t.key, t.createdAt),
    index("auth_rate_events_created").on(t.createdAt),
  ],
);

function ownedColumns() {
  return { ...rowColumns(), userId: owner() };
}

function parentKey(
  userId: AnyPgColumn,
  id: AnyPgColumn,
  parent: { userId: AnyPgColumn; id: AnyPgColumn },
) {
  return foreignKey({ columns: [userId, id], foreignColumns: [parent.userId, parent.id] }).onDelete(
    "cascade",
  );
}
const verdictColumn = (name: string) => text(name).$type<Verdict>();
const sourceColumn = (name: string) => text(name).$type<AnswerSource>();
const validVerdict = (name: string, column: AnyPgColumn) =>
  check(name, sql`${column} in ('strong','partial','weak')`);
const validSource = (name: string, column: AnyPgColumn) =>
  check(name, sql`${column} in ('ui','mcp')`);

export const profiles = pgTable(
  "profiles",
  {
    ...rowColumns(),
    userId: owner().unique(),
    bio: text("bio"),
    headline: text("headline"),
    links: jsonb("links").$type<ProfileLink[]>().notNull().default([]),
    publicProfileEnabled: boolean("public_profile_enabled").notNull().default(true),
    showActivityHeatmap: boolean("show_activity_heatmap").notNull().default(true),
    includePrivateActivity: boolean("include_private_activity").notNull().default(false),
    showLearningProgress: boolean("show_learning_progress").notNull().default(false),
    goals: text("goals").array().notNull().default([]),
    stack: text("stack").array().notNull().default([]),
    experience: text("experience").$type<ProfileQuestionnaire["experience"]>(),
    yearsOfExperience: integer("years_of_experience"),
    notes: text("notes"),
    preferredLanguage: text("preferred_language").$type<PreferredLanguage>(),
    onboardedAt: time("onboarded_at"),
  },
  (t) => [
    check("profiles_experience_check", sql`${t.experience} in ('junior','middle','senior','lead')`),
    check("profiles_preferred_language_check", sql`${t.preferredLanguage} in ('ru','en')`),
    check("profiles_years_check", sql`${t.yearsOfExperience} between 0 and 60`),
  ],
);

export const tracks = pgTable(
  "tracks",
  {
    ...ownedColumns(),
    slug: text("slug").notNull(),
    pinOrder: smallint("pin_order"),
    publishedTermsVersion: text("published_terms_version"),
    visibility: text("visibility").$type<TrackVisibility>().notNull().default("private"),
    title: text("title").notNull(),
    description: text("description"),
    audience: text("audience"),
    language: text("language").$type<TrackLanguage>().notNull(),
    availableLanguages: text("available_languages").array().notNull(),
    revision: integer("revision").notNull().default(1),
    readingLanguage: text("reading_language"),
    sources: jsonb("sources").$type<TrackSources>().default({}).notNull(),
  },
  (t) => [
    unique().on(t.userId, t.id),
    unique().on(t.userId, t.slug),
    check("tracks_visibility_check", sql`${t.visibility} in ('private','invite','public')`),
    uniqueIndex("tracks_shared_slug_unique")
      .on(t.slug)
      .where(sql`${t.visibility} <> 'private'`),
    check(
      "tracks_slug_check",
      sql`length(${t.slug}) <= 120 and ${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    unique().on(t.userId, t.pinOrder),
    check(
      "tracks_pin_check",
      sql`${t.pinOrder} is null or (${t.visibility} = 'public' and ${t.pinOrder} between 1 and 6)`,
    ),
    check("tracks_revision_check", sql`${t.revision} >= 1`),
    check(
      "tracks_available_languages_check",
      sql`${t.language} = any(${t.availableLanguages}) and ${t.availableLanguages} <@ array[${t.language}, 'ru', 'en']::text[]`,
    ),
    check(
      "tracks_reading_language_check",
      sql`${t.readingLanguage} is null or ${t.readingLanguage} = any(${t.availableLanguages})`,
    ),
  ],
);

export const topics = pgTable(
  "topics",
  {
    ...ownedColumns(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    objectives: jsonb("objectives").$type<string[]>().notNull().default([]),
    language: text("language").$type<TrackLanguage>().notNull(),
    revision: integer("revision").notNull().default(1),
  },
  (t) => [
    unique().on(t.userId, t.id),
    unique().on(t.userId, t.slug),
    check("topics_revision_check", sql`${t.revision} >= 1`),
  ],
);

export const topicEdges = pgTable(
  "topic_edges",
  {
    ...ownedColumns(),
    fromTopicId: uuid("from_topic_id").notNull(),
    toTopicId: uuid("to_topic_id").notNull(),
  },
  (t) => [
    parentKey(t.userId, t.fromTopicId, topics),
    parentKey(t.userId, t.toTopicId, topics),
    unique().on(t.userId, t.fromTopicId, t.toTopicId),
    check("topic_edges_distinct", sql`${t.fromTopicId} <> ${t.toTopicId}`),
  ],
);

export const trackTopics = pgTable(
  "track_topics",
  {
    ...ownedColumns(),
    trackId: uuid("track_id").notNull(),
    topicId: uuid("topic_id").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    parentKey(t.userId, t.trackId, tracks),
    parentKey(t.userId, t.topicId, topics),
    unique().on(t.trackId, t.topicId),
    unique().on(t.userId, t.trackId, t.topicId),
  ],
);

export const lessons = pgTable(
  "lessons",
  {
    ...ownedColumns(),
    topicId: uuid("topic_id").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    position: integer("position").notNull(),
    terms: jsonb("terms").$type<LessonTerms>().default([]).notNull(),
    blocks: jsonb("blocks").$type<LessonBlocks>().default([]).notNull(),
    language: text("language").$type<TrackLanguage>().notNull(),
    revision: integer("revision").notNull().default(1),
  },
  (t) => [
    unique().on(t.userId, t.id),
    parentKey(t.userId, t.topicId, topics),
    check("lessons_no_exercise_blocks", sql`not (${t.blocks} @> '[{"type":"exercise"}]'::jsonb)`),
    check("lessons_revision_check", sql`${t.revision} >= 1`),
    unique().on(t.userId, t.topicId, t.id),
  ],
);

export const trackExercises = pgTable(
  "track_exercises",
  {
    ...ownedColumns(),
    trackId: uuid("track_id").notNull(),
    position: integer("position").notNull(),
    body: jsonb("body").$type<StoredExercise>().notNull(),
    migration: text("migration").$type<"legacy">(),
    revision: integer("revision").notNull().default(1),
    translationEdits: integer("translation_edits").notNull().default(0),
  },
  (t) => [
    parentKey(t.userId, t.trackId, tracks),
    unique().on(t.userId, t.id),
    unique().on(t.userId, t.trackId, t.id),
    unique("track_exercises_order").on(t.trackId, t.position),
    check("track_exercises_migration", sql`${t.migration} is null or ${t.migration} = 'legacy'`),
    check("track_exercises_position", sql`${t.position} >= 0`),
    check("track_exercises_revision", sql`${t.revision} >= 1`),
    check(
      "track_exercises_translation_edits",
      sql`${t.translationEdits} >= 0 and ${t.translationEdits} < ${t.revision}`,
    ),
  ],
);

// Keep the original shared history independent of later edits to the Lesson links.
export const trackExerciseSources = pgTable(
  "track_exercise_sources",
  {
    userId: owner(),
    trackId: uuid("track_id").notNull(),
    exerciseId: uuid("exercise_id").primaryKey(),
    lessonId: uuid("lesson_id").notNull(),
    blockId: text("block_id").notNull(),
  },
  (t) => [
    unique("track_exercise_sources_origin").on(t.lessonId, t.blockId, t.trackId),
    parentKey(t.userId, t.lessonId, lessons),
    foreignKey({
      name: "track_exercise_sources_exercise_fk",
      columns: [t.userId, t.trackId, t.exerciseId],
      foreignColumns: [trackExercises.userId, trackExercises.trackId, trackExercises.id],
    }).onDelete("cascade"),
  ],
);

// A Lesson move carries its Topic to the link and must preserve every Track membership.
export const trackExerciseLessons = pgTable(
  "track_exercise_lessons",
  {
    userId: owner(),
    trackId: uuid("track_id").notNull(),
    exerciseId: uuid("exercise_id").notNull(),
    topicId: uuid("topic_id").notNull(),
    lessonId: uuid("lesson_id").notNull(),
    kind: text("kind").$type<"unlockedBy" | "relatedLessons">().notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.exerciseId, t.kind, t.lessonId] }),
    unique().on(t.exerciseId, t.kind, t.position),
    check("track_exercise_lessons_kind", sql`${t.kind} in ('unlockedBy','relatedLessons')`),
    check("track_exercise_lessons_position", sql`${t.position} >= 0`),
    foreignKey({
      name: "track_exercise_lessons_exercise_fk",
      columns: [t.userId, t.trackId, t.exerciseId],
      foreignColumns: [trackExercises.userId, trackExercises.trackId, trackExercises.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "track_exercise_lessons_membership_fk",
      columns: [t.userId, t.trackId, t.topicId],
      foreignColumns: [trackTopics.userId, trackTopics.trackId, trackTopics.topicId],
    }),
    foreignKey({
      name: "track_exercise_lessons_lesson_fk",
      columns: [t.userId, t.topicId, t.lessonId],
      foreignColumns: [lessons.userId, lessons.topicId, lessons.id],
    }).onUpdate("cascade"),
  ],
);

export const enrollments = pgTable(
  "enrollments",
  {
    ...ownedColumns(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    readingLanguage: text("reading_language"),
    leftAt: time("left_at"),
    revokedAt: time("revoked_at"),
  },
  (t) => [
    unique().on(t.userId, t.trackId),
    unique().on(t.userId, t.trackId, t.id),
    index("enrollments_track_idx").on(t.trackId),
  ],
);

export const inviteCodes = pgTable(
  "invite_codes",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    trackId: uuid("track_id").notNull(),
    ownerId: uuid("owner_id").notNull(),
    batchId: uuid("batch_id").notNull(),
    label: text("label").notNull(),
    codeHash: text("code_hash").notNull().unique(),
    codeTail: varchar("code_tail", { length: 4 }).notNull(),
    redeemedBy: uuid("redeemed_by"),
    enrollmentId: uuid("enrollment_id"),
    redeemedAt: time("redeemed_at"),
    revokedAt: time("revoked_at"),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    parentKey(t.ownerId, t.trackId, tracks),
    foreignKey({
      name: "invite_codes_redemption_fk",
      columns: [t.redeemedBy, t.trackId, t.enrollmentId],
      foreignColumns: [enrollments.userId, enrollments.trackId, enrollments.id],
    }).onDelete("cascade"),
    index("invite_codes_track_idx").on(t.ownerId, t.trackId),
  ],
);

export const lessonFlags = pgTable(
  "lesson_flags",
  {
    ...rowColumns(),
    userId: owner(),
    trackOwnerId: uuid("track_owner_id").notNull(),
    trackId: uuid("track_id").notNull(),
    lessonId: uuid("lesson_id").notNull(),
    blockId: text("block_id"),
    kind: text("kind").$type<FlagKind>().notNull(),
    comment: varchar("comment", { length: 500 }).notNull().default(""),
    resolvedAt: time("resolved_at"),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    parentKey(t.trackOwnerId, t.trackId, tracks),
    parentKey(t.trackOwnerId, t.lessonId, lessons),
    uniqueIndex("lesson_flags_open_target")
      .on(t.userId, t.trackId, t.lessonId, sql`coalesce(${t.blockId}, '')`, t.kind)
      .where(sql`${t.resolvedAt} is null`),
    index("lesson_flags_track_status").on(t.trackId, t.resolvedAt),
    check("lesson_flags_kind_check", sql`${t.kind} in ('unclear','error','too-hard','outdated')`),
  ],
);

const translationLanguage = () => text("language").$type<TranslationLanguage>().notNull();
const sourceRevision = () => integer("source_revision").notNull();

export const trackExerciseTranslations = pgTable(
  "track_exercise_translations",
  {
    userId: owner(),
    exerciseId: uuid("exercise_id").notNull(),
    language: translationLanguage(),
    sourceHash: text("source_hash").notNull(),
    exercise: jsonb("exercise").$type<ExerciseTranslation>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.exerciseId, t.language] }),
    parentKey(t.userId, t.exerciseId, trackExercises),
    check("track_exercise_translations_language", sql`${t.language} in ('ru','en')`),
    check("track_exercise_translations_hash", sql`${t.sourceHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const trackTranslations = pgTable(
  "track_translations",
  {
    userId: owner(),
    trackId: uuid("track_id").notNull(),
    language: translationLanguage(),
    title: text("title"),
    description: text("description"),
    audience: text("audience"),
    sourceRevision: sourceRevision(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.trackId, t.language] }),
    parentKey(t.userId, t.trackId, tracks),
    check("track_translations_language_check", sql`${t.language} in ('ru','en')`),
    check("track_translations_source_revision_check", sql`${t.sourceRevision} >= 1`),
  ],
);

export const topicTranslations = pgTable(
  "topic_translations",
  {
    userId: owner(),
    topicId: uuid("topic_id").notNull(),
    language: translationLanguage(),
    title: text("title"),
    summary: text("summary"),
    objectives: jsonb("objectives").$type<string[]>(),
    sourceRevision: sourceRevision(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.topicId, t.language] }),
    parentKey(t.userId, t.topicId, topics),
    check("topic_translations_language_check", sql`${t.language} in ('ru','en')`),
    check("topic_translations_source_revision_check", sql`${t.sourceRevision} >= 1`),
  ],
);

export const lessonTranslations = pgTable(
  "lesson_translations",
  {
    userId: owner(),
    lessonId: uuid("lesson_id").notNull(),
    language: translationLanguage(),
    title: text("title"),
    summary: text("summary"),
    terms: jsonb("terms").$type<LessonTranslationTerms>().default({}).notNull(),
    blocks: jsonb("blocks").$type<LessonTranslationBlocks>().default({}).notNull(),
    sourceRevision: sourceRevision(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.lessonId, t.language] }),
    parentKey(t.userId, t.lessonId, lessons),
    check(
      "lesson_translations_no_exercise_blocks",
      sql`not (${t.blocks} @? '$.* ? (@.type == "exercise")')`,
    ),
    check("lesson_translations_language_check", sql`${t.language} in ('ru','en')`),
    check("lesson_translations_source_revision_check", sql`${t.sourceRevision} >= 1`),
  ],
);

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    ...ownedColumns(),
    lessonOwnerId: uuid("lesson_owner_id").notNull(),
    lessonId: uuid("lesson_id").notNull(),
    readAt: time("read_at"),
  },
  (t) => [parentKey(t.lessonOwnerId, t.lessonId, lessons), unique().on(t.userId, t.lessonId)],
);

export const trackExerciseOutcomes = pgTable(
  "track_exercise_outcomes",
  {
    ...ownedColumns(),
    exerciseOwnerId: uuid("exercise_owner_id").notNull(),
    exerciseId: uuid("exercise_id").notNull(),
    outcome: text("outcome").$type<"solved" | "solved-with-help">().notNull(),
  },
  (t) => [
    parentKey(t.exerciseOwnerId, t.exerciseId, trackExercises),
    unique().on(t.userId, t.exerciseId),
    check("track_exercise_outcome", sql`${t.outcome} in ('solved','solved-with-help')`),
  ],
);

export const exerciseAttempts = pgTable(
  "exercise_attempts",
  {
    ...ownedColumns(),
    trackOwnerId: uuid("track_owner_id"),
    trackId: uuid("track_id"),
    exerciseId: uuid("exercise_id"),
    lessonOwnerId: uuid("lesson_owner_id"),
    lessonId: uuid("lesson_id"),
    blockId: text("block_id"),
    submissionId: uuid("submission_id"),
    exerciseHash: text("exercise_hash"),
    stepId: text("step_id"),
    report: jsonb("run_results").$type<ExerciseReport>(),
    serverVerified: boolean("server_verified").notNull().default(false),
    reviewNote: text("review_note"),
    solutionViewed: boolean("solution_viewed").notNull().default(false),
    answer: text("answer").notNull(),
    assessment: text("assessment").$type<ExerciseAssessment>(),
    feedback: text("feedback"),
    assessmentMethod: text("assessment_method").$type<ExerciseAssessmentMethod>(),
    evidence: text("evidence"),
    assessedAt: time("assessed_at"),
  },
  (t) => [
    check(
      "exercise_attempts_track_owner",
      sql`(${t.trackId} is null) = (${t.trackOwnerId} is null)`,
    ),
    check(
      "exercise_attempts_target",
      sql`(${t.exerciseId} is null and ${t.lessonOwnerId} is not null and ${t.lessonId} is not null and ${t.blockId} is not null)
        or (${t.exerciseId} is not null and ${t.trackId} is not null and ${t.lessonOwnerId} is null and ${t.lessonId} is null and ${t.blockId} is null)`,
    ),
    foreignKey({
      name: "exercise_attempts_track_exercise_fk",
      columns: [t.trackOwnerId, t.trackId, t.exerciseId],
      foreignColumns: [trackExercises.userId, trackExercises.trackId, trackExercises.id],
    }).onDelete("cascade"),
    index("exercise_attempts_track_exercise")
      .on(t.userId, t.exerciseId)
      .where(sql`${t.exerciseId} is not null`),
    parentKey(t.trackOwnerId, t.trackId, tracks),
    parentKey(t.lessonOwnerId, t.lessonId, lessons),
    index("exercise_attempts_latest").on(
      t.userId,
      t.lessonId,
      t.blockId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    uniqueIndex("exercise_attempts_owner_submission")
      .on(t.userId, t.submissionId)
      .where(sql`${t.submissionId} is not null`),
    check(
      "exercise_attempts_answer_length",
      sql`${t.report} is not null or length(${t.answer}) between 1 and 10000`,
    ),
    check("exercise_attempts_assessment", sql`${t.assessment} in ('got-it','partly','not-yet')`),
    check(
      "exercise_attempts_assessment_method",
      sql`${t.assessmentMethod} in ('self','agent_review','test_execution')`,
    ),
  ],
);

export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    ...ownedColumns(),
    lessonOwnerId: uuid("lesson_owner_id").notNull(),
    lessonId: uuid("lesson_id").notNull(),
    blockId: text("block_id").notNull(),
    submissionId: uuid("submission_id"),
    submissionResult: jsonb("submission_result").$type<{
      feedback: { correctIndex: number; explanation?: string; optionFeedback?: string }[];
      mastery: MasteryLevel;
      reasks: (QuizReasks[number] & { correct: boolean })[];
    }>(),
    context: text("context").$type<"lesson" | "practice">().notNull().default("lesson"),
    questionResults: jsonb("question_results")
      .$type<
        {
          hash: string | null;
          prompt: string | null;
          chosen: string | null;
          unknown?: boolean;
          confidence?: QuizConfidence;
          correct: boolean | null;
        }[]
      >()
      .notNull()
      .default([]),
    answers: jsonb("answers").$type<(number | null)[]>().notNull(),
    correct: integer("correct").notNull(),
    total: integer("total").notNull(),
    source: sourceColumn("source").notNull(),
  },
  (t) => [
    parentKey(t.lessonOwnerId, t.lessonId, lessons),
    unique().on(t.userId, t.id),
    uniqueIndex("quiz_attempts_owner_submission")
      .on(t.userId, t.submissionId)
      .where(sql`${t.submissionId} is not null`),
    check(
      "quiz_attempts_submission_result",
      sql`(${t.submissionId} is null) = (${t.submissionResult} is null)`,
    ),
    index("quiz_attempts_owner_lesson").on(t.userId, t.lessonId),
    index("quiz_attempts_authored_block_idx").on(t.lessonOwnerId, t.lessonId, t.blockId),
    check("quiz_attempts_context", sql`${t.context} in ('lesson','practice')`),
    check(
      "quiz_attempts_answer_types",
      sql`jsonb_typeof(${t.answers}) = 'array' and not jsonb_path_exists(${t.answers}, '$[*] ? (@.type() != "number" && @.type() != "null")')`,
    ),
    validSource("quiz_attempts_source_check", t.source),
  ],
);

export const quizReasks = pgTable(
  "quiz_reasks",
  {
    userId: owner(),
    attemptId: uuid("attempt_id").notNull(),
    questionIndex: smallint("question_index").notNull(),
    position: smallint("position").notNull(),
    variant: smallint("variant"),
    choice: smallint("choice"),
    confidence: text("confidence").$type<QuizConfidence>(),
    correct: boolean("correct").notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.attemptId, t.questionIndex] }),
    unique().on(t.userId, t.attemptId, t.position),
    parentKey(t.userId, t.attemptId, quizAttempts),
    check(
      "quiz_reasks_indices",
      sql`${t.questionIndex} between 0 and 9 and ${t.position} between 0 and 9 and (${t.variant} is null or ${t.variant} between 0 and 2)`,
    ),
    check(
      "quiz_reasks_response",
      sql`(${t.choice} is null and ${t.confidence} is null and not ${t.correct}) or (${t.choice} is not null and ${t.choice} between 0 and 5 and (${t.confidence} is null or ${t.confidence} in ('sure','unsure')))`,
    ),
  ],
);

/** The learner chose to open a blocked Topic. One row per Topic is enough for every Lesson. */
export const topicOpens = pgTable(
  "topic_opens",
  {
    ...ownedColumns(),
    topicId: uuid("topic_id").notNull(),
  },
  (t) => [parentKey(t.userId, t.topicId, topics), unique().on(t.userId, t.topicId)],
);

export const topicMastery = pgTable(
  "topic_mastery",
  {
    ...ownedColumns(),
    topicId: uuid("topic_id").notNull(),
    level: smallint("level").$type<MasteryLevel>().notNull(),
    evidence: text("evidence"),
  },
  (t) => [
    parentKey(t.userId, t.topicId, topics),
    unique().on(t.userId, t.topicId),
    check("topic_mastery_level_check", sql`${t.level} between 0 and 4`),
  ],
);

export const reviewItems = pgTable(
  "review_items",
  {
    ...ownedColumns(),
    topicId: uuid("topic_id").notNull(),
    box: smallint("box").notNull(),
    dueAt: time("due_at").notNull(),
    lastResult: verdictColumn("last_result"),
    reason: text("reason"),
    lastReviewedAt: time("last_reviewed_at"),
    practiceCorrect: integer("practice_correct"),
    practiceTotal: integer("practice_total"),
  },
  (t) => [
    parentKey(t.userId, t.topicId, topics),
    unique().on(t.userId, t.topicId),
    check("review_items_box_check", sql`${t.box} between 0 and 4`),
    validVerdict("review_items_result_check", t.lastResult),
    check(
      "review_items_practice_score_check",
      sql`(${t.practiceCorrect} is null and ${t.practiceTotal} is null)
      or (${t.practiceCorrect} is not null and ${t.practiceTotal} is not null
        and ${t.practiceTotal} > 0 and ${t.practiceCorrect} between 0 and ${t.practiceTotal})`,
    ),
  ],
);

// Saved on the Review result so the same reset that erases the result erases its feedback.
type QuizAttempt = typeof quizAttempts.$inferSelect;
type QuizDelivery = NonNullable<QuizAttempt["submissionResult"]>;
export type PracticeReceipt = {
  signature: string;
  results: (Pick<QuizDelivery, "feedback" | "reasks"> & {
    attemptId: string;
    translated?: true;
    perQuestion: (boolean | null)[];
  })[];
  box: number;
  dueAt: string;
  mastery: MasteryLevel;
};

// Keep the due time that applied before this result rescheduled the ReviewItem.
export const reviewResults = pgTable(
  "review_results",
  {
    ...ownedColumns(),
    topicId: uuid("topic_id").notNull(),
    submissionId: uuid("submission_id"),
    receipt: jsonb("receipt").$type<PracticeReceipt>(),
    practiceCorrect: integer("practice_correct"),
    practiceTotal: integer("practice_total"),
    scheduledFor: time("scheduled_for"),
    verdict: verdictColumn("verdict").notNull(),
  },
  (t) => [
    parentKey(t.userId, t.topicId, topics),
    check(
      "review_results_practice_score",
      sql`(${t.practiceCorrect} is null and ${t.practiceTotal} is null) or
      (${t.practiceCorrect} is not null and ${t.practiceTotal} is not null and ${t.practiceTotal}>0 and ${t.practiceCorrect} between 0 and ${t.practiceTotal})`,
    ),
    validVerdict("review_results_verdict_check", t.verdict),
    uniqueIndex("review_results_delivery_idx")
      .on(t.userId, t.topicId, t.submissionId)
      .where(sql`${t.submissionId} is not null`),
    index("review_results_owner_time_idx").on(t.userId, t.createdAt),
  ],
);

export const grillSessions = pgTable(
  "grill_sessions",
  {
    ...ownedColumns(),
    trackOwnerId: uuid("track_owner_id"),
    trackId: uuid("track_id"),
    title: text("title").notNull(),
    status: text("status").$type<"open" | "finished">().default("open").notNull(),
    targetSize: integer("target_size").default(15).notNull(),
    finishedAt: time("finished_at"),
  },
  (t) => [
    unique().on(t.userId, t.id),
    check("grill_sessions_track_owner", sql`(${t.trackId} is null) = (${t.trackOwnerId} is null)`),
    parentKey(t.trackOwnerId, t.trackId, tracks),
    check("grill_sessions_status_check", sql`${t.status} in ('open','finished')`),
  ],
);

export const grillQuestions = pgTable(
  "grill_questions",
  {
    ...ownedColumns(),
    sessionId: uuid("session_id").notNull(),
    topicId: uuid("topic_id"),
    position: integer("position").notNull(),
    prompt: text("prompt").notNull(),
    answer: text("answer"),
    answeredAt: time("answered_at"),
    answerSource: sourceColumn("answer_source"),
    verdict: verdictColumn("verdict"),
    feedback: text("feedback"),
    judgedAt: time("judged_at"),
  },
  (t) => [
    parentKey(t.userId, t.sessionId, grillSessions),
    parentKey(t.userId, t.topicId, topics),
    unique().on(t.sessionId, t.position),
    validVerdict("grill_questions_verdict_check", t.verdict),
    validSource("grill_questions_source_check", t.answerSource),
  ],
);

export const agentClientLimits = { name: 128, version: 64 };
const agentClientColumns = () => ({
  clientName: varchar("client_name", { length: agentClientLimits.name }),
  clientVersion: varchar("client_version", { length: agentClientLimits.version }),
});

export const mcpTokens = pgTable("mcp_tokens", {
  id: uuid("id")
    .default(sql`uuidv7()`)
    .primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  ...agentClientColumns(),
  tokenPrefix: text("token_prefix").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export type ClientAuthMethod = "none" | "client_secret_post" | "client_secret_basic";

const oauthScope = () => text("scope").$type<McpScope>().notNull().default("mcp");
// Only manifest constants enter the generated CHECK, never request data.
const scopeCheck = (name: string) =>
  check(name, sql.raw(`"scope" in (${mcpScopes.map((scope) => "'" + scope + "'").join(", ")})`));

export const oauthClients = pgTable(
  "oauth_clients",
  {
    scope: oauthScope(),
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    createdAt: time("created_at").notNull().defaultNow(),
    name: text("name"),
    redirectUris: text("redirect_uris").array().notNull(),
    authMethod: text("auth_method").$type<ClientAuthMethod>().notNull(),
    secretHash: text("secret_hash"),
  },
  () => [scopeCheck("oauth_clients_scope")],
);

const authorizationFields = () => ({
  scope: oauthScope(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => oauthClients.id),
  redirectUri: text("redirect_uri").notNull(),
  resource: text("resource").notNull(),
  challenge: text("challenge").notNull(),
});

export const oauthRequests = pgTable(
  "oauth_requests",
  {
    hash: text("hash").primaryKey(),
    ...authorizationFields(),
    state: text("state"),
    expiresAt: time("expires_at")
      .notNull()
      .default(sql`now() + interval '15 minutes'`),
  },
  (t) => [index("oauth_requests_expiry").on(t.expiresAt), scopeCheck("oauth_requests_scope")],
);

export const oauthConnections = pgTable(
  "oauth_connections",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    userId: owner(),
    ...authorizationFields(),
    codeHash: text("code_hash").unique().notNull(),
    codeExpiresAt: time("code_expires_at")
      .notNull()
      .default(sql`now() + interval '5 minutes'`),
    exchangedAt: time("exchanged_at"),
    ...agentClientColumns(),
    lastActiveAt: time("last_active_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    lastUsedAt: time("last_used_at").defaultNow().notNull(),
    revokedAt: time("revoked_at"),
  },
  (t) => [unique().on(t.userId, t.id), scopeCheck("oauth_connections_scope")],
);

export const auditRuns = pgTable(
  "audit_runs",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    ownerId: uuid("owner_id").notNull(),
    trackId: uuid("track_id").notNull(),
    connectionId: uuid("connection_id"),
    createdAt: time("created_at").defaultNow().notNull(),
    finishedAt: time("finished_at"),
    rubric: jsonb("rubric").$type<AuditRubric>(),
    snapshotHash: text("snapshot_hash"),
  },
  (t) => [
    check(
      "audit_runs_rubric_object",
      sql`${t.rubric} is null or jsonb_typeof(${t.rubric}) = 'object'`,
    ),
    unique().on(t.ownerId, t.id),
    unique().on(t.ownerId, t.trackId, t.id),
    parentKey(t.ownerId, t.trackId, tracks),
    parentKey(t.ownerId, t.connectionId, oauthConnections),
    index("audit_runs_track_idx").on(t.ownerId, t.trackId),
  ],
);

// Append-only through forUser. Source IDs inside a proposal are historical
// selectors, so removing a Lesson must not delete its challenge history.
function probeColumns() {
  return {
    id: uuid("id").primaryKey(),
    userId: owner(),
    trackId: uuid("track_id").notNull(),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  };
}

export const probeVersions = pgTable(
  "probe_versions",
  {
    ...probeColumns(),
    predecessorId: uuid("predecessor_id"),
    proposal: jsonb("proposal").$type<ProbeProposal>().notNull(),
    exposure: jsonb("exposure")
      .$type<{
        protocol: number;
        reviewVersion?: number;
        audience: string | null;
        partial: boolean;
        issues: string[];
        translations: string;
      }>()
      .notNull(),
    commitment: text("commitment").notNull(),
  },
  (t) => [
    parentKey(t.userId, t.trackId, tracks),
    unique().on(t.userId, t.trackId, t.id),
    foreignKey({
      name: "probe_previous_version",
      columns: [t.userId, t.trackId, t.predecessorId],
      foreignColumns: [t.userId, t.trackId, t.id],
    }),
    index("probe_successor").on(t.userId, t.trackId, t.predecessorId),
  ],
);

export const probeChallenges = pgTable(
  "probe_challenges",
  {
    ...probeColumns(),
    versionId: uuid("version_id").notNull(),
    ordinal: integer("ordinal").notNull(),
    challenge: jsonb("challenge").$type<ProbeChallenge>().notNull(),
    disputed: boolean("disputed").notNull(),
    caseId: uuid("case_id"),
    packetHash: text("packet_hash"),
    commitment: text("commitment").notNull(),
  },
  (t) => [
    foreignKey({
      name: "probe_challenge_version",
      columns: [t.userId, t.trackId, t.versionId],
      foreignColumns: [probeVersions.userId, probeVersions.trackId, probeVersions.id],
    }).onDelete("cascade"),
    unique("probe_owned_challenge").on(t.userId, t.trackId, t.versionId, t.id),
    unique("probe_case").on(t.userId, t.trackId, t.versionId, t.id, t.caseId),
    unique("probe_challenge_order").on(t.userId, t.trackId, t.versionId, t.ordinal),
    check("probe_challenge_packet", sql`(${t.caseId} is null) = (${t.packetHash} is null)`),
  ],
);

export const probeRetries = pgTable(
  "probe_retries",
  {
    userId: owner(),
    trackId: uuid("track_id").notNull(),
    retryKey: text("retry_key").notNull(),
    requestHash: text("request_hash").notNull(),
    result: jsonb("result").$type<ProbeReceipts>().notNull(),
  },
  (t) => [
    parentKey(t.userId, t.trackId, tracks),
    primaryKey({ columns: [t.userId, t.trackId, t.retryKey] }),
  ],
);

// One immutable event per request. A Track lock orders evidence independently
// of client clocks, server timestamp precision and concurrent retry attempts.
export const probeEvidence = pgTable(
  "probe_evidence",
  {
    userId: owner(),
    trackId: uuid("track_id").notNull(),
    versionId: uuid("version_id").notNull(),
    challengeId: uuid("challenge_id").notNull(),
    caseId: uuid("case_id").notNull(),
    ordinal: integer("ordinal").notNull(),
    parent: integer("parent"),
    retryKey: text("retry_key").notNull(),
    requestHash: text("request_hash").notNull(),
    entry: jsonb("entry").$type<EvidenceEntry>().notNull(),
    binding: jsonb("binding").$type<EvidenceBinding>().notNull(),
    commitment: text("commitment").notNull(),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.trackId, t.ordinal] }),
    foreignKey({
      name: "evidence_case",
      columns: [t.userId, t.trackId, t.versionId, t.challengeId, t.caseId],
      foreignColumns: [
        probeChallenges.userId,
        probeChallenges.trackId,
        probeChallenges.versionId,
        probeChallenges.id,
        probeChallenges.caseId,
      ],
    }).onDelete("cascade"),
    unique("evidence_retry").on(t.userId, t.trackId, t.retryKey),
    unique("evidence_history").on(t.userId, t.trackId, t.caseId, t.ordinal),
    foreignKey({
      name: "evidence_parent",
      columns: [t.userId, t.trackId, t.caseId, t.parent],
      foreignColumns: [t.userId, t.trackId, t.caseId, t.ordinal],
    }),
    check(
      "evidence_order",
      sql`(${t.parent} is null) = (${t.entry}->>'operation' = 'freeze') and ${t.parent} < ${t.ordinal}`,
    ),
    uniqueIndex("evidence_first")
      .on(t.userId, t.trackId, t.caseId)
      .where(sql`${t.parent} is null`),
    index("evidence_version").on(t.userId, t.trackId, t.versionId, t.ordinal),
    index("evidence_children").on(t.userId, t.trackId, t.parent, t.ordinal),
  ],
);

// A challenge may have no case or no response. Preserve the existing
// evidence register and bind each correction to its exact historical target.
export const probeRetractions = pgTable(
  "probe_retractions",
  {
    userId: owner(),
    trackId: uuid("track_id").notNull(),
    ordinal: integer("ordinal").notNull(),
    afterEvidence: integer("after_evidence").notNull(),
    versionId: uuid("version_id").notNull(),
    challengeId: uuid("challenge_id").notNull(),
    caseId: uuid("case_id"),
    first: integer("first"),
    correction: jsonb("correction").$type<ProbeRetraction["correction"]>().notNull(),
    retryKey: text("retry_key").notNull(),
    commitment: text("commitment").notNull(),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.trackId, t.ordinal] }),
    unique("retraction_retry").on(t.userId, t.trackId, t.retryKey),
    uniqueIndex("retraction_target").on(
      t.userId,
      t.trackId,
      t.challengeId,
      sql`(${t.first} is null)`,
    ),
    foreignKey({
      name: "retraction_challenge",
      columns: [t.userId, t.trackId, t.versionId, t.challengeId],
      foreignColumns: [
        probeChallenges.userId,
        probeChallenges.trackId,
        probeChallenges.versionId,
        probeChallenges.id,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "retraction_response",
      columns: [t.userId, t.trackId, t.caseId, t.first],
      foreignColumns: [
        probeEvidence.userId,
        probeEvidence.trackId,
        probeEvidence.caseId,
        probeEvidence.ordinal,
      ],
    }).onDelete("cascade"),
    check(
      "retraction_order",
      sql`(${t.first} is null) = (${t.caseId} is null)
      and (${t.first} is null) = (${t.correction}->'target'->>'kind' = 'challenge')
      and ${t.first} <= ${t.afterEvidence}`,
    ),
  ],
);

export const lessonRubrics = pgTable(
  "lesson_rubrics",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    ownerId: uuid("owner_id").notNull(),
    trackId: uuid("track_id").notNull(),
    runId: uuid("run_id").notNull(),
    lessonId: uuid("lesson_id").notNull(),
    revision: integer("revision").notNull(),
    contentHash: text("content_hash").notNull(),
    rubric: jsonb("rubric").$type<LessonRubric>().notNull(),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    parentKey(t.ownerId, t.lessonId, lessons),
    foreignKey({
      name: "lesson_rubrics_run_fk",
      columns: [t.ownerId, t.trackId, t.runId],
      foreignColumns: [auditRuns.ownerId, auditRuns.trackId, auditRuns.id],
    }).onDelete("cascade"),
    unique().on(t.runId, t.lessonId),
    index("lesson_rubrics_latest_idx").on(
      t.ownerId,
      t.trackId,
      t.lessonId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    check("lesson_rubrics_revision", sql`${t.revision} >= 1`),
    check("lesson_rubrics_hash", sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "lesson_rubrics_scores",
      sql`jsonb_typeof(${t.rubric}) = 'object'
      and ${t.rubric} ?& array['accuracy','clarity','practice','pacing','style']
      and ${t.rubric}->'accuracy' in ('1','2','3','4','5')
      and ${t.rubric}->'clarity' in ('1','2','3','4','5')
      and ${t.rubric}->'practice' in ('1','2','3','4','5')
      and ${t.rubric}->'pacing' in ('1','2','3','4','5')
      and ${t.rubric}->'style' in ('1','2','3','4','5')`,
    ),
  ],
);

export const blockAudits = pgTable(
  "block_audits",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    runId: uuid("run_id").notNull(),
    ownerId: uuid("owner_id").notNull(),
    lessonId: uuid("lesson_id").notNull(),
    blockId: text("block_id").notNull(),
    blockHash: text("block_hash").notNull(),
    level: text("level").$type<BlockAudit["level"]>().notNull(),
    category: text("category").$type<NonNullable<BlockAudit["category"]>>(),
    comment: text("comment"),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    parentKey(t.ownerId, t.lessonId, lessons),
    foreignKey({
      columns: [t.ownerId, t.runId],
      foreignColumns: [auditRuns.ownerId, auditRuns.id],
    }).onDelete("cascade"),
    unique().on(t.runId, t.lessonId, t.blockId),
    index("block_audits_latest_idx").on(
      t.ownerId,
      t.lessonId,
      t.blockId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    check("block_audits_hash", sql`${t.blockHash} ~ '^[0-9a-f]{64}$'`),
    check("block_audits_level", sql`${t.level} in ('green','yellow','red')`),
    check("block_audits_category", sql`${t.category} in ('facts','code','fluff','gaps','clarity')`),
    check(
      "block_audits_feedback",
      sql`${t.level} = 'green' or (${t.category} is not null and ${t.comment} is not null and ${t.comment} ~ '[^[:space:]]')`,
    ),
  ],
);

export const trackExerciseAudits = pgTable(
  "track_exercise_audits",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    runId: uuid("run_id").notNull(),
    ownerId: uuid("owner_id").notNull(),
    trackId: uuid("track_id").notNull(),
    exerciseId: uuid("exercise_id").notNull(),
    blockHash: text("block_hash").notNull(),
    level: text("level").$type<BlockAudit["level"]>().notNull(),
    category: text("category").$type<NonNullable<BlockAudit["category"]>>(),
    comment: text("comment"),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    foreignKey({
      name: "track_exercise_audits_exercise_fk",
      columns: [t.ownerId, t.trackId, t.exerciseId],
      foreignColumns: [trackExercises.userId, trackExercises.trackId, trackExercises.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "track_exercise_audits_run_fk",
      columns: [t.ownerId, t.runId],
      foreignColumns: [auditRuns.ownerId, auditRuns.id],
    }).onDelete("cascade"),
    unique().on(t.runId, t.exerciseId),
    index("track_exercise_audits_latest_idx").on(
      t.ownerId,
      t.exerciseId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    check("track_exercise_audits_hash", sql`${t.blockHash} ~ '^[0-9a-f]{64}$'`),
    check("track_exercise_audits_level", sql`${t.level} in ('green','yellow','red')`),
    check(
      "track_exercise_audits_category",
      sql`${t.category} in ('facts','code','fluff','gaps','clarity')`,
    ),
    check(
      "track_exercise_audits_feedback",
      sql`${t.level} = 'green' or (${t.category} is not null and ${t.comment} is not null and ${t.comment} ~ '[^[:space:]]')`,
    ),
  ],
);

export type ExerciseProbe = {
  kind: "empty" | "first-example";
  status: "rejected" | "accepted" | "skipped" | "inconclusive";
  reason?: string;
  stepId?: string;
};

export type VerificationDetails =
  | { exitCode: number | null; diff?: string }
  | { findings: Record<string, unknown>[]; probes?: ExerciseProbe[] };

export const runnerVerifications = pgTable(
  "runner_verifications",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    ownerId: uuid("owner_id").notNull(),
    targetKind: text("target_kind").$type<"code_block_output" | "track_exercise">().notNull(),
    lessonId: uuid("lesson_id"),
    blockId: text("block_id"),
    trackId: uuid("track_id"),
    exerciseId: uuid("exercise_id"),
    contentHash: text("content_hash").notNull(),
    status: text("status").$type<"passed" | "failed">().notNull(),
    details: jsonb("details").$type<VerificationDetails>(),
    verifiedAt: time("verified_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    parentKey(t.ownerId, t.lessonId, lessons),
    foreignKey({
      name: "runner_verifications_exercise_fk",
      columns: [t.ownerId, t.trackId, t.exerciseId],
      foreignColumns: [trackExercises.userId, trackExercises.trackId, trackExercises.id],
    }).onDelete("cascade"),
    unique("runner_verifications_target")
      .on(t.ownerId, t.targetKind, t.lessonId, t.blockId, t.exerciseId)
      .nullsNotDistinct(),
    index("runner_verifications_lesson_idx").on(t.ownerId, t.lessonId),
    index("runner_verifications_track_idx").on(t.ownerId, t.trackId),
    check(
      "runner_verifications_shape",
      sql`(${t.targetKind} = 'code_block_output' and ${t.lessonId} is not null and ${t.blockId} is not null and ${t.trackId} is null and ${t.exerciseId} is null) or (${t.targetKind} = 'track_exercise' and ${t.lessonId} is null and ${t.blockId} is null and ${t.trackId} is not null and ${t.exerciseId} is not null)`,
    ),
    check("runner_verifications_status", sql`${t.status} in ('passed','failed')`),
    check("runner_verifications_hash", sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export type JobStatus = "queued" | "running" | "completed" | "failed" | "canceled";
export type JobTarget =
  | { kind: "code_block_output"; lessonId: string; blockId: string }
  | { kind: "track_exercise"; exerciseId: string; stepId?: string };
export type JobWait = {
  reason: "runner_rate_limited" | "runner_busy";
  resumeAt: string;
  startedAtMs?: number;
};
type WaitTotal = { count: number; durationMs: number };
export function emptyVerificationSummary() {
  return {
    codeBlocks: {
      total: 0,
      cached: 0,
      matched: 0,
      mismatched: 0,
      notVerified: 0,
      issues: [] as Record<string, unknown>[],
    },
    exercises: {
      total: 0,
      cached: 0,
      passed: 0,
      failed: 0,
      notVerified: 0,
      probes: { rejected: 0, accepted: 0, skipped: 0, inconclusive: 0 },
      findings: [] as Record<string, unknown>[],
    },
  };
}
export type VerificationSummary = ReturnType<typeof emptyVerificationSummary> & {
  waiting?: JobWait;
  waits?: WaitTotal & {
    byReason: Partial<Record<JobWait["reason"], WaitTotal>>;
    partial?: true;
  };
};
export const exerciseStepCheckpoints = pgTable(
  "exercise_step_checkpoints",
  {
    ownerId: uuid("owner_id").notNull(),
    trackId: uuid("track_id").notNull(),
    exerciseId: uuid("exercise_id").notNull(),
    stepKey: text("step_key").notNull(),
    contentHash: text("content_hash").notNull(),
    findings: jsonb("findings").$type<Record<string, unknown>[]>().notNull(),
    probes: jsonb("probes").$type<ExerciseProbe[]>().notNull(),
    updatedAt: time("updated_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.exerciseId, t.stepKey] }),
    foreignKey({
      name: "exercise_step_checkpoints_exercise_fk",
      columns: [t.ownerId, t.trackId, t.exerciseId],
      foreignColumns: [trackExercises.userId, trackExercises.trackId, trackExercises.id],
    }).onDelete("cascade"),
    check("exercise_step_checkpoints_hash", sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
export const trackVerificationJobs = pgTable(
  "track_verification_jobs",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    ownerId: uuid("owner_id").notNull(),
    trackId: uuid("track_id").notNull(),
    status: text("status").$type<JobStatus>().notNull(),
    recheck: boolean("recheck").default(false).notNull(),
    totalCodeBlocks: integer("total_code_blocks").default(0).notNull(),
    completedCodeBlocks: integer("completed_code_blocks").default(0).notNull(),
    totalExercises: integer("total_exercises").default(0).notNull(),
    completedExercises: integer("completed_exercises").default(0).notNull(),
    currentTarget: jsonb("current_target").$type<JobTarget>(),
    summary: jsonb("summary")
      .$type<VerificationSummary>()
      .notNull()
      .default(emptyVerificationSummary()),
    error: text("error"),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
    startedAt: time("started_at"),
    heartbeatAt: time("heartbeat_at"),
    finishedAt: time("finished_at"),
  },
  (t) => [
    parentKey(t.ownerId, t.trackId, tracks),
    check(
      "track_verification_jobs_status",
      sql`${t.status} in ('queued','running','completed','failed','canceled')`,
    ),
    uniqueIndex("track_verification_jobs_active")
      .on(t.ownerId, t.trackId)
      .where(sql`${t.status} in ('queued','running')`),
    index("track_verification_jobs_history").on(t.ownerId, t.trackId, t.createdAt),
  ],
);

export const subjectAudits = pgTable(
  "subject_audits",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    runId: uuid("run_id").notNull(),
    ownerId: uuid("owner_id").notNull(),
    kind: text("kind").$type<SubjectAudit["kind"]>().notNull(),
    trackId: uuid("track_id"),
    topicId: uuid("topic_id"),
    lessonId: uuid("lesson_id"),
    termId: text("term_id"),
    contentHash: text("content_hash").notNull(),
    level: text("level").$type<SubjectAudit["level"]>().notNull(),
    category: text("category").$type<NonNullable<SubjectAudit["category"]>>(),
    comment: text("comment"),
    createdAt: time("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.ownerId, t.runId],
      foreignColumns: [auditRuns.ownerId, auditRuns.id],
    }).onDelete("cascade"),
    parentKey(t.ownerId, t.trackId, tracks),
    parentKey(t.ownerId, t.topicId, topics),
    parentKey(t.ownerId, t.lessonId, lessons),
    unique("subject_audits_run_target")
      .on(t.runId, t.kind, t.trackId, t.topicId, t.lessonId, t.termId)
      .nullsNotDistinct(),
    index("subject_audits_latest_idx").on(
      t.ownerId,
      t.kind,
      t.trackId,
      t.topicId,
      t.lessonId,
      t.termId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    check(
      "subject_audits_target",
      sql`
      num_nonnulls(${t.trackId}, ${t.topicId}, ${t.lessonId}) = 1
      and case ${t.kind}
        when 'track_text' then ${t.trackId} is not null and ${t.termId} is null
        when 'track_flow' then ${t.trackId} is not null and ${t.termId} is null
        when 'topic_summary' then ${t.topicId} is not null and ${t.termId} is null
        when 'topic_flow' then ${t.topicId} is not null and ${t.termId} is null
        when 'lesson_summary' then ${t.lessonId} is not null and ${t.termId} is null
        when 'lesson_flow' then ${t.lessonId} is not null and ${t.termId} is null
        when 'lesson_term' then ${t.lessonId} is not null and ${t.termId} is not null and ${t.termId} <> ''
        else false end`,
    ),
    check("subject_audits_hash", sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
    check("subject_audits_level", sql`${t.level} in ('green','yellow','red')`),
    check(
      "subject_audits_category",
      sql`${t.category} in ('facts','code','fluff','gaps','clarity')`,
    ),
    check(
      "subject_audits_feedback",
      sql`${t.level} = 'green' or (${t.category} is not null and ${t.comment} is not null and ${t.comment} ~ '[^[:space:]]')`,
    ),
  ],
);

export const oauthRefreshTokens = pgTable(
  "oauth_refresh_tokens",
  {
    hash: text("hash").primaryKey(),
    userId: owner(),
    connectionId: uuid("connection_id").notNull(),
    rotatedAt: time("rotated_at"),
  },
  (t) => [
    foreignKey({
      columns: [t.userId, t.connectionId],
      foreignColumns: [oauthConnections.userId, oauthConnections.id],
    }).onDelete("cascade"),
    uniqueIndex("oauth_refresh_current")
      .on(t.connectionId)
      .where(sql`${t.rotatedAt} is null`),
  ],
);

export const boards = pgTable(
  "boards",
  {
    ...ownedColumns(),
    requestId: uuid("request_id").notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    creationName: varchar("creation_name", { length: 100 }),
    creationAgent: text("creation_agent"),
    editRevisions: jsonb("edit_revisions").$type<Record<string, number>>().notNull().default({}),
    focusRevision: integer("focus_revision").notNull().default(0),
    nameRevision: integer("name_revision").notNull().default(0),
    revision: integer("revision").notNull().default(0),
    document: jsonb("document").$type<BoardDocument>().notNull(),
  },
  (t) => [
    unique().on(t.userId, t.id),
    unique().on(t.userId, t.requestId),
    check("boards_revision", sql`${t.revision} >= 0`),
    check("boards_focus_revision", sql`${t.focusRevision} between 0 and ${t.revision}`),
    check("boards_name_revision", sql`${t.nameRevision} between 0 and ${t.revision}`),
    check("boards_document_v1", sql`${t.document} @> '{"v":1}'::jsonb`),
  ],
);

export const boardChanges = pgTable(
  "board_changes",
  {
    userId: owner(),
    boardId: uuid("board_id").notNull(),
    revision: integer("revision").notNull(),
    requestId: uuid("request_id").notNull(),
    baseRevision: integer("base_revision").notNull(),
    actor: text("actor").$type<"session" | "mcp">(),
    agent: jsonb("agent").$type<{
      binding: string;
      positions: { id: string; x: number; y: number }[];
      compact?: BoardCompactResult;
    }>(),
    inverse: jsonb("inverse").$type<BoardInverse>(),
    editInverse: jsonb("edit_inverse").$type<BoardInverse>(),
    undoOf: integer("undo_of"),
    ops: jsonb("ops")
      .$type<BoardBatch["ops"] | BoardAgentBatch["ops"] | Pick<BoardCompact, "targetAspect">>()
      .notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.boardId, t.revision] }),
    unique().on(t.userId, t.boardId, t.requestId),
    parentKey(t.userId, t.boardId, boards),
    uniqueIndex("board_changes_undo")
      .on(t.userId, t.boardId, t.undoOf)
      .where(sql`${t.undoOf} is not null`),
    foreignKey({
      columns: [t.userId, t.boardId, t.undoOf],
      foreignColumns: [t.userId, t.boardId, t.revision],
      name: "board_changes_undo_target",
    }),
    check("board_changes_undo_order", sql`${t.undoOf} between 1 and ${t.baseRevision}`),
    check("board_changes_actor", sql`${t.actor} in ('session', 'mcp')`),
    check(
      "board_changes_agent",
      sql`(${t.actor} is not distinct from 'mcp') = (${t.agent} is not null)
        and (${t.agent} is null or (
          ${t.undoOf} is null and
          case when ${t.ops} @> '[{"op":"renameBoard"}]'::jsonb then
            num_nonnulls(${t.inverse}, ${t.editInverse}) = 0
            and ${t.ops} = jsonb_build_array(jsonb_build_object('op', 'renameBoard', 'name', ${t.ops}->0->>'name'))
            and (char_length(btrim(${t.ops}->0->>'name')) between 1 and 100) is true
            and (jsonb_typeof(${t.agent}->'binding') = 'string') is true
          else num_nonnulls(${t.inverse}, ${t.editInverse}) = 1 end
        ))`,
    ),
    check(
      "board_changes_edit_inverse",
      sql`${t.editInverse} is null or (${t.inverse} is null and octet_length(${t.editInverse}::text) <= 163840)`,
    ),
    check("board_changes_inverse", sql`octet_length(${t.inverse}::text) <= 4096`),
    check("board_changes_base", sql`${t.baseRevision} >= 0 and ${t.baseRevision} < ${t.revision}`),
  ],
);

// A compact request can finish without producing a revision. Keep its
// receipt outside the ordered change log, including on an empty Board.
export const boardCompactNoops = pgTable(
  "board_compact_noops",
  {
    userId: owner(),
    boardId: uuid("board_id").notNull(),
    requestId: uuid("request_id").notNull(),
    binding: text("binding").notNull(),
    baseRevision: integer("base_revision").notNull(),
    targetAspect: text("target_aspect").$type<BoardCompact["targetAspect"]>().notNull(),
    result: jsonb("result").$type<BoardCompactResult>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.boardId, t.requestId] }),
    parentKey(t.userId, t.boardId, boards),
    check(
      "board_compact_noops_result",
      sql`${t.baseRevision} >= 0 and ${t.targetAspect} in ('16:9','4:3','9:16') and ${t.result} @> '{"moved":0}'::jsonb and octet_length(${t.result}::text) <= 1024`,
    ),
  ],
);

export const boardRetiredIds = pgTable(
  "board_retired_ids",
  {
    userId: owner(),
    boardId: uuid("board_id").notNull(),
    itemId: varchar("item_id", { length: 40 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.boardId, t.itemId] }),
    parentKey(t.userId, t.boardId, boards),
  ],
);

export const boardReviews = pgTable(
  "board_reviews",
  {
    userId: owner(),
    boardId: uuid("board_id").notNull(),
    requestId: uuid("request_id").notNull(),
    itemId: varchar("item_id", { length: 40 }).notNull(),
    ordinal: bigint("ordinal", { mode: "bigint" }).generatedAlwaysAsIdentity(),
    revision: integer("revision").notNull(),
    agent: text("agent").notNull(),
    requestHash: text("request_hash").notNull(),
    policy: varchar("policy", { length: 64 }).notNull(),
    identity: text("identity").notNull(),
    subject: jsonb("subject").$type<BoardReviewSubject>().notNull(),
    assessment: text("assessment")
      .$type<BoardReviewBatch["findings"][number]["assessment"]>()
      .notNull(),
    reason: varchar("reason", { length: 400 }).notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.boardId, t.requestId, t.itemId] }),
    parentKey(t.userId, t.boardId, boards),
    index("board_reviews_latest").on(t.userId, t.boardId, t.itemId, t.ordinal.desc()),
    check("board_reviews_revision", sql`${t.revision} > 0`),
    check(
      "board_reviews_hashes",
      sql`${t.agent} ~ '^[0-9a-f]{64}$' and ${t.requestHash} ~ '^[0-9a-f]{64}$' and ${t.identity} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "board_reviews_subject",
      sql`(${t.subject}->>'id' = ${t.itemId} and ${t.subject}->>'type' in ('node', 'edge', 'focusStep')) is true and octet_length(${t.subject}::text) <= 65536`,
    ),
    check(
      "board_reviews_finding",
      sql`${t.assessment} in ('acceptable', 'revise', 'uncertain') and length(trim(${t.reason})) > 0 and length(trim(${t.policy})) > 0`,
    ),
  ],
);

export const boardPublications = pgTable(
  "board_publications",
  {
    versionId: uuid("version_id").defaultRandom().primaryKey(),
    userId: owner(),
    boardId: uuid("board_id").notNull(),
    revision: integer("revision").notNull(),
    review: text("review").notNull(),
    snapshot: jsonb("snapshot").$type<BoardSnapshot>().notNull(),
    publishedTermsVersion: text("published_terms_version").notNull(),
    publishedAt: time("published_at").defaultNow().notNull(),
    revokedAt: time("revoked_at"),
  },
  (t) => [
    parentKey(t.userId, t.boardId, boards),
    unique().on(t.userId, t.boardId, t.review),
    uniqueIndex("board_publications_active_revision")
      .on(t.userId, t.boardId, t.revision)
      .where(sql`${t.revokedAt} is null`),
    check("board_publications_revision", sql`${t.revision} > 0`),
    check("board_publications_v1", sql`${t.snapshot} @> '{"v":1}'::jsonb`),
  ],
);
