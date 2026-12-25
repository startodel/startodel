import { quizQuestionHash, validateBlockTranslation } from "@startodel/core";
import { readFile, readdir } from "node:fs/promises";
import { expect, test } from "vite-plus/test";
import { createDatabase, forUser } from "@startodel/db";
import { runMigrations } from "./setup.ts";

const url = process.env.DATABASE_URL_TEST;
test.skipIf(!url)("the migrations create all learning, account and traffic tables", async () => {
  const db = createDatabase(url!);
  try {
    const tables = await db.execute<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' order by tablename",
    );
    expect(tables.rows.map((row) => row.tablename)).toEqual([
      "audit_runs",
      "auth_rate_events",
      "block_audits",
      "board_changes",
      "board_compact_noops",
      "board_publications",
      "board_retired_ids",
      "board_reviews",
      "boards",
      "email_challenges",
      "enrollments",
      "exercise_attempts",
      "exercise_step_checkpoints",
      "grill_questions",
      "grill_sessions",
      "invite_codes",
      "lesson_flags",
      "lesson_progress",
      "lesson_rubrics",
      "lesson_translations",
      "lessons",
      "mcp_friction",
      "mcp_friction_limits",
      "mcp_outcomes",
      "mcp_tokens",
      "oauth_clients",
      "oauth_connections",
      "oauth_refresh_tokens",
      "oauth_requests",
      "page_visits",
      "probe_challenges",
      "probe_evidence",
      "probe_retractions",
      "probe_retries",
      "probe_versions",
      "profiles",
      "provider_identities",
      "quiz_attempts",
      "quiz_reasks",
      "review_items",
      "review_results",
      "runner_verifications",
      "signup_sources",
      "subject_audits",
      "terms_acceptances",
      "topic_edges",
      "topic_mastery",
      "topic_opens",
      "topic_translations",
      "topics",
      "track_exercise_audits",
      "track_exercise_lessons",
      "track_exercise_outcomes",
      "track_exercise_sources",
      "track_exercise_translations",
      "track_exercises",
      "track_topics",
      "track_translations",
      "track_verification_jobs",
      "tracks",
      "traffic_state",
      "users",
    ]);
  } finally {
    await db.$client.end();
  }
});

test.skipIf(!url)(
  "0048 and 0049 retire scheduling and preserve Exercise history, Mastery and Topic Reviews",
  async () => {
    const db = createDatabase(url!);
    const dir = new URL("../migrations/", import.meta.url);
    try {
      await db.transaction(async (tx) => {
        await tx.execute("create schema exercise_upgrade");
        await tx.execute("set local search_path to exercise_upgrade");
        const apply = async (file: string) => {
          const sql = await readFile(new URL(file, dir), "utf8");
          await tx.execute(sql.replaceAll('"public".', '"exercise_upgrade".'));
        };
        for (const file of (await readdir(dir))
          .filter((f) => f.endsWith(".sql") && f < "0042")
          .sort())
          await apply(file);
        await tx.execute(`
        insert into users(handle,login) values ('learner','learner');
        insert into topics(user_id,title,slug,language) select id,'Order','order','en' from users;
        insert into lessons(user_id,topic_id,title,position,language,blocks)
          select user_id,id,'Order',0,'en','[{"type":"exercise","id":"ex","prompt":"First?","solution":"A"}]' from topics;
        insert into exercise_attempts(user_id,lesson_owner_id,lesson_id,block_id,answer,assessment)
          select user_id,user_id,id,'ex',answer,assessment from lessons
          cross join (values ('B','partly'),('A',null)) attempts(answer,assessment)`);
        await apply("0042_exercise_assessment_evidence.sql");
        const { rows } = await tx.execute<{ userId: string; submissionId: string | null }>(
          'select user_id as "userId", submission_id as "submissionId" from exercise_attempts',
        );
        expect(rows.map((r) => r.submissionId)).toEqual([null, null]);
        await tx.execute(
          "update exercise_attempts set assessment_method='test_execution' where answer='B'",
        );
        await apply("0043_exercise_checks.sql");
        await tx.execute(
          "insert into topic_mastery(user_id,topic_id,level) select user_id,id,2 from topics",
        );
        await apply("0044_practice_queue.sql");
        await apply("0045_exercise_review_note.sql");
        await apply("0046_track_exercises.sql");
        await apply("0047_track_exercise_outcomes.sql");
        await tx.execute(`
          insert into practice_queue(user_id,lesson_owner_id,lesson_id,block_id,exercise_hash,box,due_at)
            select user_id,user_id,id,'ex','hash',1,now() from lessons;
          insert into exercise_solution_views(user_id,lesson_owner_id,lesson_id,block_id,exercise_hash)
            select user_id,user_id,id,'ex','hash' from lessons;
          update exercise_attempts set solution_viewed=true, review_note='Try again' where answer='B';
          update review_items set box=3, due_at=now()+interval '3 days'`);
        const reviews = async () => (await tx.execute("select * from review_items")).rows;
        const before = await reviews();
        expect(before).toMatchObject([{ box: 3 }]);
        await apply("0048_retire_exercise_scheduling.sql");
        const retired = await tx.execute(
          "select to_regclass('practice_queue') as queue, to_regclass('exercise_solution_views') as pending",
        );
        expect(retired.rows).toEqual([{ queue: null, pending: null }]);
        await apply("0049_track_exercise_sources.sql");
        expect((await tx.execute("select * from track_exercise_sources")).rows).toEqual([]);
        const views = await tx.execute(
          "select answer, solution_viewed from exercise_attempts order by answer",
        );
        expect(views.rows).toEqual([
          { answer: "A", solution_viewed: false },
          { answer: "B", solution_viewed: true },
        ]);
        expect(await reviews()).toEqual(before);
        const data = forUser(tx, rows[0]!.userId);
        const legacy = {
          versionStatus: "unknown",
          exerciseHash: null,
          feedback: null,
          assessmentMethod: null,
          serverVerified: false,
          stepId: null,
          evidence: null,
          assessedAt: null,
        };
        const attempts = (await data.getProgress()).recentExerciseAttempts;
        expect(attempts.toSorted((a, b) => a.answer.localeCompare(b.answer))).toMatchObject([
          { ...legacy, answer: "A", assessment: null },
          { ...legacy, answer: "B", assessment: "partly", assessmentMethod: "test_execution" },
        ]);
        const noted = attempts.find((attempt) => attempt.answer === "B")!;
        expect(
          (await tx.execute("select review_note from exercise_attempts where answer='B'")).rows,
        ).toEqual([{ review_note: "Try again" }]);
        expect(noted).not.toHaveProperty("reviewNote");
        expect(noted).not.toHaveProperty("solutionViewed");
        const progress = await data.getProgress();
        expect(progress.perTopic).toMatchObject([{ level: 2 }]);
        expect((await data.listReviews()).upcoming).toHaveLength(1);
        await tx.execute("drop schema exercise_upgrade cascade");
      });
    } finally {
      await db.$client.end();
    }
  },
);

test.skipIf(!url)("running startup migrations again preserves the migration journal", async () => {
  const db = createDatabase(url!);
  try {
    const journal = () =>
      db.$client.query("select * from drizzle.__drizzle_migrations order by id");
    const before = await journal();
    expect(before.rowCount).toBeGreaterThan(0);
    await runMigrations(url!);
    expect((await journal()).rows).toEqual(before.rows);
  } finally {
    await db.$client.end();
  }
});

test.skipIf(!url)(
  "the learning migration preserves populated accounts, Profiles, Tracks and MCP Tokens",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      // Other test workers share this database. Stage the upgrade in its own namespace.
      await client.query("begin");
      await client.query("create schema learning_upgrade");
      await client.query("set local search_path to learning_upgrade");
      const apply = async (file: string) => {
        const sql = await readFile(new URL(`../migrations/${file}.sql`, import.meta.url), "utf8");
        await client.query(sql.replaceAll('"public".', '"learning_upgrade".'));
      };
      await apply("0000_initial");
      await apply("0001_mcp_tokens");
      await client.query(`
      insert into users(github_id, login) values (1,'learner');
      insert into profiles(user_id, goals) select id, array['study'] from users;
      insert into tracks(user_id, title) select id, 'Existing' from users;
      insert into mcp_tokens(user_id, name, token_prefix, token_hash)
        select id, 'Existing', 'prefix', 'test-digest' from users;
    `);
      const snapshot = async () =>
        (
          await client.query(`select to_jsonb(u) as account, to_jsonb(p) as profile,
      to_jsonb(t) as track, to_jsonb(m) as token from users u join profiles p on u.id=p.user_id
      join tracks t on u.id=t.user_id join mcp_tokens m on u.id=m.user_id`)
        ).rows;
      const [before] = await snapshot();
      await apply("0002_learning_core");
      expect(await snapshot()).toEqual([
        {
          ...before,
          profile: {
            ...before.profile,
            stack: [],
            experience: null,
            years_of_experience: null,
            notes: null,
            onboarded_at: null,
          },
          track: { ...before.track, description: null, sources: {} },
        },
      ]);
      await client.query(`insert into tracks(user_id,title,created_at) select id, title, '2100-01-01'::date + n from users
        cross join (values (1,'Existing'),(2,'Existing 2'),(3,'中文')) t(n,title)`);
      await apply("0003_public_tracks");
      await apply("0004_publishing_terms");
      const migrated = await client.query(
        "select title,slug,public from tracks order by created_at",
      );
      expect(migrated.rows).toEqual([
        { title: "Existing", slug: "existing", public: false },
        { title: "Existing", slug: "existing-2", public: false },
        { title: "Existing 2", slug: "existing-2-2", public: false },
        { title: "中文", slug: "track", public: false },
      ]);
      await apply("0005_review_practice_score");
      await apply("0006_profile_preferred_language");
      await apply("0007_uuidv7_defaults");
      await client.query("update profiles set preferred_language='ru'");
      await client.query(
        "insert into tracks(user_id,title,slug) select id,'SQL · Ї','sql-uk' from users",
      );
      await apply("0008_track_language");
      const languages = await client.query("select title,language from tracks order by slug");
      expect(languages.rows).toEqual([
        { title: "Existing", language: "en" },
        { title: "Existing", language: "en" },
        { title: "Existing 2", language: "en" },
        { title: "SQL · Ї", language: "ru" },
        { title: "中文", language: "en" },
      ]);
      await client.query(`insert into users(github_id,login,updated_at) values
        (2,'learner','1999-01-01'),(3,'Mixed-Case','2000-01-01'),(4,'learner-2','2000-01-01')`);
      await apply("0009_public_profiles");
      const handles = await client.query("select handle from users order by github_id");
      expect(handles.rows).toEqual([
        { handle: "learner" },
        { handle: "learner-3" },
        { handle: "Mixed-Case" },
        { handle: "learner-2" },
      ]);
      await client.query(`insert into topics(user_id,slug,title)
        select id, slug, slug from users cross join (values ('review'),('grill')) as sample(slug)
        where github_id=1`);
      await client.query(`insert into review_items(user_id,topic_id,box,due_at,last_reviewed_at,last_result)
        select user_id,id,0,now()+interval '1 day',now(),'partial' from topics`);
      await client.query(`insert into grill_sessions(user_id,title)
        select id,'Locks' from users where github_id=1`);
      await client.query(`insert into grill_questions(user_id,session_id,topic_id,position,prompt,verdict,judged_at)
        select t.user_id,s.id,t.id,1,'Why?', 'partial',now() from topics t
        join grill_sessions s on s.user_id=t.user_id where t.slug='grill'`);
      await apply("0010_progress_review_results");
      const beforeEmail = await client.query("select id,github_id,handle from users order by id");
      await apply("0011_email_sign_in");
      expect(
        (
          await client.query(
            "select id,github_id,handle from users where email is null order by id",
          )
        ).rows,
      ).toEqual(beforeEmail.rows);
      const history = await client.query(`select t.slug,r.scheduled_for,r.verdict
        from review_results r join topics t on t.user_id=r.user_id and t.id=r.topic_id`);
      expect(history.rows).toEqual([{ slug: "review", scheduled_for: null, verdict: "partial" }]);
      const column = await client.query(
        "select is_nullable from information_schema.columns where table_schema='learning_upgrade' and table_name='tracks' and column_name='language'",
      );
      expect(column.rows).toEqual([{ is_nullable: "NO" }]);
      const existing = await client.query(
        "select id, uuid_extract_version(id) as version from users where github_id=1",
      );
      expect(existing.rows).toEqual([{ id: before.account.id, version: 4 }]);
      const inserted = await client.query(
        "insert into mcp_tokens(user_id, name, token_prefix, token_hash) select id, 'New', 'prefix', 'new-digest' from users where github_id=1 returning uuid_extract_version(id) as version",
      );
      expect(inserted.rows).toEqual([{ version: 7 }]);
      const identities = await client.query(
        "select id as user_id, 'github' as provider, github_id::text as subject, login as label from users order by id",
      );
      await client.query(
        "insert into users(email,login,handle) values ('email@example.test','email','email')",
      );
      await apply("0017_provider_identities");
      expect(
        (
          await client.query(
            "select user_id,provider,subject,label from provider_identities order by user_id",
          )
        ).rows,
      ).toEqual(identities.rows);
      expect(
        (await client.query("select user_id from tracks where title='Existing' limit 1")).rows,
      ).toEqual([{ user_id: before.account.id }]);
      await apply("0018_public_track_slugs");
      await apply("0019_email_challenge_return_to");
      const acceptedAt = new Date("2026-10-01T10:12:34Z");
      await client.query(
        "update users set accepted_terms_version='old', accepted_terms_at=$1 where id=$2",
        [acceptedAt, before.account.id],
      );
      await client.query("update tracks set public=true where slug='existing'");
      await apply("0020_terms_acceptances");
      expect(
        (
          await client.query(
            "select user_id, document, version, accepted_at, source from terms_acceptances",
          )
        ).rows,
      ).toEqual([
        {
          user_id: before.account.id,
          document: "terms",
          version: "old",
          accepted_at: acceptedAt,
          source: "backfill",
        },
      ]);
      expect(
        (
          await client.query(
            "select slug, public, published_terms_version from tracks where published_terms_version is not null",
          )
        ).rows,
      ).toEqual([{ slug: "existing", public: true, published_terms_version: "old" }]);
    } finally {
      try {
        await client.query("rollback");
      } finally {
        client.release();
        await db.$client.end();
      }
    }
  },
);

test.skipIf(!url)(
  "the Block id migration fills only missing ids and keeps a second run stable",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query(
        "create temporary table lessons (id uuid primary key, blocks jsonb not null)",
      );
      const lessonId = "11111111-1111-4111-8111-111111111111";
      const kept = { type: "quiz", id: "q", questions: [{ prompt: "Pick" }] };
      const collision = (
        await client.query<{ id: string }>("select 'b' || substr(md5($1 || ':0'), 1, 16) as id", [
          lessonId,
        ])
      ).rows[0]!.id;
      await client.query(
        "insert into lessons(id, blocks) values ($1, $2::jsonb), ($3, $4::jsonb)",
        [
          lessonId,
          JSON.stringify([
            { type: "theory", markdown: "Hi" },
            { ...kept, id: collision },
          ]),
          "22222222-2222-4222-8222-222222222222",
          JSON.stringify([kept, { type: "theory", id: "intro", markdown: "Stay" }]),
        ],
      );
      const sql = await readFile(
        new URL("../migrations/0014_lesson_block_ids.sql", import.meta.url),
        "utf8",
      );
      await client.query(sql);
      const once = await client.query("select id, blocks from lessons order by id");
      await client.query(sql);
      const twice = await client.query("select id, blocks from lessons order by id");
      expect(twice.rows).toEqual(once.rows);
      const [filled, untouched] = once.rows;
      expect(untouched.blocks).toEqual([kept, { type: "theory", id: "intro", markdown: "Stay" }]);
      expect(filled.blocks[0]).toEqual({ type: "theory", id: collision + "-2", markdown: "Hi" });
      expect(filled.blocks[1]).toEqual({ ...kept, id: collision });
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "the review score migration recognizes only complete legacy score notes",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query(
        "create temporary table review_items (id serial primary key, reason text)",
      );
      const reasons = [
        "Practice Quiz: 0 of 3 correct",
        "Practice Quiz: 12 of 12 correct",
        "Practice Quiz: 1 of 1 correct — repeat later",
        "I wrote Practice Quiz: 1 of 1 correct",
        "Practice Quiz: 2 of 1 correct",
        "Practice Quiz: 1 of 2147483648 correct",
        "Practice Quiz: 01 of 2 correct",
        "Practice Quiz: 1 of 1 correct\n",
        null,
      ];
      await client.query("insert into review_items (reason) select unnest($1::text[])", [reasons]);
      await client.query(
        await readFile(
          new URL("../migrations/0005_review_practice_score.sql", import.meta.url),
          "utf8",
        ),
      );
      const { rows } = await client.query(
        "select reason, practice_correct, practice_total from review_items order by id",
      );
      expect(rows.map((r) => r.reason)).toEqual(reasons);
      expect(rows.map((r) => [r.practice_correct, r.practice_total])).toEqual([
        [0, 3],
        [12, 12],
        ...reasons.slice(2).map(() => [null, null]),
      ]);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "the translation migration keeps existing content as the original at revision 1",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query("create schema translation_upgrade");
      await client.query("set local search_path to translation_upgrade");
      const apply = async (file: string) => {
        const sql = await readFile(new URL(`../migrations/${file}.sql`, import.meta.url), "utf8");
        await client.query(sql.replaceAll('"public".', '"translation_upgrade".'));
      };
      for (let n = 0; n <= 15; n++) {
        const names = [
          "0000_initial",
          "0001_mcp_tokens",
          "0002_learning_core",
          "0003_public_tracks",
          "0004_publishing_terms",
          "0005_review_practice_score",
          "0006_profile_preferred_language",
          "0007_uuidv7_defaults",
          "0008_track_language",
          "0009_public_profiles",
          "0010_progress_review_results",
          "0011_email_sign_in",
          "0012_mcp_oauth",
          "0013_connected_agent_identity",
          "0014_lesson_block_ids",
          "0015_topic_opens",
        ];
        await apply(names[n]!);
      }
      await client.query(
        `insert into users(github_id, login, handle) values (1, 'learner', 'learner')`,
      );
      await client.query(
        `insert into tracks(user_id, title, slug, language, created_at)
         select users.id, sample.title, sample.slug, sample.language, sample.created_at
         from users
         cross join (values
           ('Привет', 'privet', 'ru', '2020-01-01'::timestamptz),
           ('SQL', 'sql', 'en', '2024-01-01'::timestamptz)
         ) as sample(title, slug, language, created_at)`,
      );
      await client.query(
        `insert into topics(user_id, slug, title)
         select id, slug, title from users
         cross join (values
           ('shared', 'Shared'),
           ('only-en', 'Only English'),
           ('orphan', 'Queues'),
           ('cyrillic', 'Очереди'),
           ('marked', 'SQL · Ї')
         ) as sample(slug, title)`,
      );
      await client.query(
        `insert into track_topics(user_id, track_id, topic_id, position)
         select t.user_id, tr.id, t.id, 0
         from topics t
         join tracks tr on tr.user_id = t.user_id
         where (t.slug = 'shared')
            or (t.slug = 'only-en' and tr.slug = 'sql')`,
      );
      await client.query(
        `insert into lessons(user_id, topic_id, title, position)
         select user_id, id, title, 0 from topics where slug in ('shared', 'orphan')`,
      );
      await apply("0016_translations");
      const tracks = await client.query(
        `select slug, language, available_languages, revision, reading_language
         from tracks order by slug`,
      );
      expect(tracks.rows).toEqual([
        {
          slug: "privet",
          language: "ru",
          available_languages: ["ru"],
          revision: 1,
          reading_language: null,
        },
        {
          slug: "sql",
          language: "en",
          available_languages: ["en"],
          revision: 1,
          reading_language: null,
        },
      ]);
      const topics = await client.query(
        `select slug, language, revision from topics order by slug`,
      );
      expect(topics.rows).toEqual([
        { slug: "cyrillic", language: "ru", revision: 1 },
        { slug: "marked", language: "ru", revision: 1 },
        { slug: "only-en", language: "en", revision: 1 },
        { slug: "orphan", language: "en", revision: 1 },
        { slug: "shared", language: "ru", revision: 1 },
      ]);
      const lessons = await client.query(
        `select t.slug, l.language, l.revision
         from lessons l join topics t on t.id = l.topic_id order by t.slug`,
      );
      expect(lessons.rows).toEqual([
        { slug: "orphan", language: "en", revision: 1 },
        { slug: "shared", language: "ru", revision: 1 },
      ]);
      const translations = await client.query(
        `select
           (select count(*) from track_translations) as tracks,
           (select count(*) from topic_translations) as topics,
           (select count(*) from lesson_translations) as lessons`,
      );
      expect(translations.rows).toEqual([{ tracks: "0", topics: "0", lessons: "0" }]);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "Mastery backfill enrolls missing Topics once and preserves existing schedules",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query("create schema review_upgrade");
      await client.query("set local search_path to review_upgrade");
      await client.query(`create table topic_mastery(user_id int, topic_id int, level int);
      create table review_items(user_id int, topic_id int, box int, due_at timestamptz, unique(user_id,topic_id));
      insert into topic_mastery values (1,1,1),(1,2,2),(2,2,4);
      insert into review_items values (2,2,3,'2030-01-01Z')`);
      const migration = await readFile(
        new URL("../migrations/0021_mastery_review_items.sql", import.meta.url),
        "utf8",
      );
      const schedule = () => client.query("select * from review_items order by user_id, topic_id");
      await client.query(migration);
      const once = (await schedule()).rows;
      expect(once).toEqual([
        { user_id: 1, topic_id: 2, box: 0, due_at: expect.any(Date) },
        { user_id: 2, topic_id: 2, box: 3, due_at: new Date("2030-01-01Z") },
      ]);
      await client.query(migration);
      expect((await schedule()).rows).toEqual(once);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "complete level-1 Topics with Quiz questions are backfilled once and due immediately",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query(`
      create temporary table topic_mastery(user_id int, topic_id int, level int);
      create temporary table lessons(user_id int, topic_id int, id int, blocks jsonb);
      create temporary table lesson_progress(user_id int, lesson_id int, read_at timestamptz);
      create temporary table review_items(user_id int, topic_id int, box int, due_at timestamptz, unique(user_id,topic_id));
      insert into topic_mastery values (1,1,1),(1,2,1),(1,3,1),(1,4,0),(1,5,1),(1,6,1),(2,1,1);
      insert into lessons select user_id, topic_id, topic_id, '[{"type":"quiz","questions":[{}]}]' from topic_mastery;
      update lessons set blocks='[]' where topic_id=2;
      update lessons set blocks='[{"type":"quiz","questions":[]}]' where topic_id=6;
      insert into lesson_progress select user_id, id, now() from lessons where user_id=1;
      insert into lessons values (1,3,7,'[]');
      insert into review_items values (1,5,3,'2030-01-01Z');
    `);
      const migration = await readFile(
        new URL("../migrations/0024_level_one_review_items.sql", import.meta.url),
        "utf8",
      );
      const schedule = async () =>
        (await client.query("select * from review_items order by user_id, topic_id")).rows;
      const before = Date.now();
      await client.query(migration);
      const once = await schedule();
      expect(once).toEqual([
        { user_id: 1, topic_id: 1, box: 0, due_at: expect.any(Date) },
        { user_id: 1, topic_id: 5, box: 3, due_at: new Date("2030-01-01Z") },
      ]);
      expect(once[0]!.due_at.getTime()).toBeGreaterThanOrEqual(before);
      expect(once[0]!.due_at.getTime()).toBeLessThanOrEqual(Date.now());
      await client.query(migration);
      expect(await schedule()).toEqual(once);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "the glossary migration gives existing Lessons and Translations empty glossaries",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query(
        "create temporary table lessons(id int); create temporary table lesson_translations(id int); insert into lessons values(1); insert into lesson_translations values(1)",
      );
      const migration = await readFile(
        new URL("../migrations/0025_lesson_terms.sql", import.meta.url),
        "utf8",
      );
      await client.query(migration);
      expect((await client.query("select terms from lessons")).rows).toEqual([{ terms: [] }]);
      expect((await client.query("select terms from lesson_translations")).rows).toEqual([
        { terms: {} },
      ]);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "Quiz Attempt upgrade fingerprints available questions and preserves missing versions",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query("create schema analytics_upgrade");
      await client.query("set local search_path to analytics_upgrade");
      await client.query(`create table quiz_attempts(user_id int, lesson_id int, block_id text, answers jsonb);
      create table lessons(id int,user_id int,blocks jsonb);
      insert into lessons values(1,2,'[{"id":"q","type":"quiz","questions":[{"correctIndex":1,"options":["One","Two"],"prompt":"How many?"}]}]');
      insert into quiz_attempts values(2,1,'q','[0]'),(2,1,'removed','[1]');`);
      await client.query(
        await readFile(new URL("../migrations/0026_author_analytics.sql", import.meta.url), "utf8"),
      );
      const { rows } = await client.query(
        "select context, question_results from quiz_attempts order by block_id",
      );
      expect(rows).toEqual([
        {
          context: "lesson",
          question_results: [
            {
              hash: "eae07d445c65064d9976caaf790424bedc5672799240b1d3868fe574a60d5dd2",
              prompt: "How many?",
              chosen: "One",
              correct: false,
            },
          ],
        },
        { context: "lesson", question_results: [] },
      ]);
      await client.query(
        await readFile(
          new URL("../migrations/0028_quiz_answer_signals.sql", import.meta.url),
          "utf8",
        ),
      );
      expect(
        (
          await client.query(
            "select context, question_results from quiz_attempts order by block_id",
          )
        ).rows,
      ).toEqual(rows);
      const snapshot =
        await client.query(`select quiz_question_results(blocks->0->'questions','[null]') as gap,
        quiz_question_results(blocks->0->'questions','[1]') as legacy from lessons`);
      expect(snapshot.rows[0]).toMatchObject({
        gap: [
          { hash: rows[0].question_results[0].hash, chosen: null, correct: null, unknown: true },
        ],
        legacy: [{ chosen: "Two", correct: true, unknown: false }],
      });
      const choice = { ...rows[0].question_results[0], unknown: false, confidence: "unsure" };
      const unknown = {
        ...rows[0].question_results[0],
        chosen: null,
        correct: null,
        unknown: true,
      };
      await client.query(
        "insert into quiz_attempts(user_id,lesson_id,block_id,answers,question_results) values(2,1,'mixed','[null,0,0]',$1)",
        [
          JSON.stringify([
            { ...unknown, reasoning: "I need an example." },
            choice,
            { ...choice, reasoning: "A guess" },
          ]),
        ],
      );
      await client.query(
        await readFile(
          new URL("../migrations/0029_remove_quiz_reasoning.sql", import.meta.url),
          "utf8",
        ),
      );
      expect(
        (
          await client.query(
            "select context, question_results from quiz_attempts order by block_id",
          )
        ).rows,
      ).toEqual([{ context: "lesson", question_results: [unknown, choice, choice] }, ...rows]);
      const fresh = await client.query(`select quiz_question_results(blocks->0->'questions',
        '[{"choice":0,"confidence":"unsure","reasoning":"Old input"}]') as result from lessons`);
      expect(fresh.rows[0].result).toEqual([choice]);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "Review upgrade recovers only the Practice score of the matching Review result",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query("create schema practice_score_upgrade");
      await client.query("set local search_path to practice_score_upgrade");
      await client.query(`create table review_items(user_id int,topic_id int,last_reviewed_at timestamptz,last_result text,practice_correct int,practice_total int);
      create table review_results(user_id int,topic_id int,created_at timestamptz,verdict text);
      insert into review_items values(1,2,'2026-11-02','partial',2,3);
      insert into review_results values(1,2,'2026-11-01','weak'),(1,2,'2026-11-02','partial'),(3,2,'2026-11-02','partial');`);
      await client.query(
        await readFile(
          new URL("../migrations/0027_practice_result_scores.sql", import.meta.url),
          "utf8",
        ),
      );
      const { rows } = await client.query(
        "select practice_correct,practice_total from review_results order by user_id,created_at",
      );
      expect(rows).toEqual([
        { practice_correct: null, practice_total: null },
        { practice_correct: 2, practice_total: 3 },
        { practice_correct: null, practice_total: null },
      ]);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "Question Variants retain the historical Question Hash after migration",
  async () => {
    const db = createDatabase(url!);
    try {
      const original = {
        prompt: "How many?",
        options: [{ text: "One" }, { text: "Two" }],
        correctIndex: 1,
      };
      for (const q of [
        original,
        { ...original, variants: [{ prompt: "Count them." }] },
        { ...original, variants: [{ code: { language: "js", source: "1+1" } }] },
      ]) {
        const result = await db.$client.query("select quiz_question_hash($1::jsonb) as hash", [q]);
        expect(result.rows[0].hash).toBe(
          "eae07d445c65064d9976caaf790424bedc5672799240b1d3868fe574a60d5dd2",
        );
      }
      const question = {
        prompt: 'Сколько ", " и пробелов?',
        code: { language: "js", source: "/* 😀 */\n  1 + 1" },
        options: [{ text: "a, b" }, { text: "a" }, { text: "б" }],
        correctIndex: 2,
      };
      const withFeedback = {
        ...question,
        options: [
          { text: "a, b", feedback: 'Сохраните ", " внутри строки.' },
          ...question.options.slice(1),
        ],
      };
      for (const q of [original, question, withFeedback]) {
        const { rows } = await db.$client.query(
          "select quiz_question_hash($1::jsonb) as hash, quiz_translation_hash($1::jsonb) as signature",
          [q],
        );
        expect(quizQuestionHash(q)).toBe(rows[0].hash);
        const block = { type: "quiz" as const, id: "q", questions: [q] };
        expect(validateBlockTranslation(block, block).questions![0]!.sourceHash).toBe(
          rows[0].signature,
        );
      }
    } finally {
      await db.$client.end();
    }
  },
);

test.skipIf(!url).each([null, "cost"])(
  "the Track-scoped Flag index preserves recipients and enforces open targets for Block %s",
  async (blockId) => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query(`create temporary table lesson_flags (
        user_id int, track_owner_id int, track_id int, lesson_id int, block_id text, kind text,
        source_track_id int, source_lesson_id int, resolved_at timestamptz
      );
      create unique index lesson_flags_open_target on lesson_flags
        (user_id, lesson_id, coalesce(block_id, ''), kind) where resolved_at is null`);
      await client.query(
        `insert into lesson_flags values
          (1, 2, 10, 30, $1, 'error', 40, 50, null),
          (1, 2, 10, 30, $1, 'error', 40, 50, '2026-01-01')`,
        [blockId],
      );
      const rows = () => client.query("select * from lesson_flags order by resolved_at");
      const before = await rows();
      await client.query(
        await readFile(
          new URL("../migrations/0031_lesson_flags_track_scope.sql", import.meta.url),
          "utf8",
        ),
      );
      expect((await rows()).rows).toEqual(before.rows);
      const insert = (trackId: number) =>
        client.query(
          "insert into lesson_flags values (1, 2, $1, 30, $2, 'error', null, null, null)",
          [trackId, blockId],
        );
      expect((await insert(11)).rowCount).toBe(1);
      await expect(insert(10)).rejects.toMatchObject({
        code: "23505",
        constraint: "lesson_flags_open_target",
      });
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);

test.skipIf(!url)(
  "option migration preserves text, indices, and keyed Translation overlays",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      await client.query("begin");
      await client.query("create schema option_upgrade");
      await client.query("set local search_path to option_upgrade");
      await client.query(
        "create table lessons (blocks jsonb); create table lesson_translations (blocks jsonb)",
      );
      const question = {
        prompt: "Pick",
        options: ["X", "Y"],
        correctIndex: 1,
        explanation: "**A.** Keep this.",
        variants: [{ prompt: "Pick again" }],
      };
      const quiz = { id: "q", type: "quiz", questions: [question] };
      const theory = { id: "notes", type: "theory", markdown: "Notes" };
      const translation = {
        type: "quiz",
        questions: [{ prompt: "Выбери", options: ["Икс", "Игрек"], sourceHash: "stale" }],
      };
      await client.query("insert into lessons values ($1)", [JSON.stringify([theory, quiz])]);
      await client.query("insert into lesson_translations values ($1)", [
        { q: translation, notes: { type: "theory", markdown: "Заметки" } },
      ]);
      await client.query(
        await readFile(
          new URL("../migrations/0038_quiz_option_feedback.sql", import.meta.url),
          "utf8",
        ),
      );
      expect((await client.query("select blocks from lessons")).rows[0].blocks).toEqual([
        theory,
        { ...quiz, questions: [{ ...question, options: [{ text: "X" }, { text: "Y" }] }] },
      ]);
      expect((await client.query("select blocks from lesson_translations")).rows[0].blocks).toEqual(
        {
          notes: { type: "theory", markdown: "Заметки" },
          q: {
            ...translation,
            questions: [
              { ...translation.questions[0], options: [{ text: "Икс" }, { text: "Игрек" }] },
            ],
          },
        },
      );
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);
