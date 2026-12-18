import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createDatabase, publicOverlayActivity } from "@startodel/db";
import { expect, test } from "vite-plus/test";

test.skipIf(!process.env.DATABASE_URL_TEST)(
  "public overlay counts anonymous activity but publishes only attributable public events",
  async () => {
    const db = createDatabase(process.env.DATABASE_URL_TEST!);
    try {
      await db.transaction(async (tx) => {
        // Global counts and top-eight ordering must not depend on other suites'
        // concurrent activity. Exercise the real PostgreSQL query and real column types.
        for (const table of [
          "users",
          "profiles",
          "tracks",
          "track_topics",
          "lessons",
          "lesson_progress",
          "quiz_attempts",
          "track_exercises",
          "track_exercise_outcomes",
          "exercise_attempts",
          "enrollments",
          "grill_questions",
        ])
          await tx.execute(
            sql.raw(
              `create temporary table ${table} (like public.${table} including defaults including constraints) on commit drop`,
            ),
          );
        const [
          a,
          b,
          c,
          d,
          e,
          f,
          book,
          hidden,
          invite,
          publicTopic,
          shared,
          lesson,
          sharedLesson,
          exercise,
        ] = Array.from({ length: 14 }, () => randomUUID()) as [
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          string,
        ];
        await tx.execute(sql`
        insert into users(id,handle,login,name,email,created_at)
        select id,handle,'secret-login','Secret Name',handle||'@example.test',now()-age
        from (values (${a}::uuid,'public-a',interval '2 days'),(${b}::uuid,'private-b',interval '8 days'),
          (${c}::uuid,'heat-c',interval '8 days'),(${d}::uuid,'neither-d',interval '8 days'),
          (${e}::uuid,'progress-e',interval '8 days'),(${f}::uuid,'absent-f',interval '8 days')) v(id,handle,age)`);
        await tx.execute(sql`insert into profiles(user_id,public_profile_enabled,show_learning_progress,show_activity_heatmap)
        values (${a},true,false,false),(${b},false,true,true),(${c},true,false,true),(${d},true,false,false),(${e},true,true,false)`);
        await tx.execute(sql`insert into tracks(id,user_id,slug,title,language,available_languages,visibility)
        select id,${a},vis,name,'en',array['en'],vis from (values
        (${book}::uuid,'public','Public book'),(${hidden}::uuid,'private','Private book'),
        (${invite}::uuid,'invite','Invite book')) v(id,vis,name)`);
        await tx.execute(sql`insert into track_topics(user_id,topic_id,track_id,position) values
        (${a},${publicTopic},${book},0),(${a},${shared},${book},1),(${a},${shared},${hidden},0)`);
        await tx.execute(sql`insert into lessons(id,user_id,topic_id,title,position,language) values
        (${lesson},${a},${publicTopic},'Public lesson',0,'en'),(${sharedLesson},${a},${shared},'Private-origin read',0,'en')`);
        await tx.execute(sql`insert into lesson_progress(user_id,lesson_owner_id,lesson_id,read_at) values
        (${b},${a},${lesson},now()-interval '3 minutes'),(${a},${a},${sharedLesson},now()-interval '31 minutes')`);
        await tx.execute(sql`insert into quiz_attempts(user_id,lesson_owner_id,lesson_id,block_id,answers,correct,total,source,created_at)
        values (${c},${a},${lesson},'quiz','[]',4,5,'ui',now()),(${c},${a},${lesson},'quiz','[]',3,5,'ui',now()),
          (${c},${a},${sharedLesson},'quiz','[]',5,5,'ui',now())`);
        await tx.execute(sql`insert into track_exercises(id,user_id,track_id,position,body) values
        (${exercise},${a},${book},0,'{"title":"Public exercise","solution":"secret code"}')`);
        await tx.execute(sql`insert into track_exercise_outcomes(user_id,exercise_owner_id,exercise_id,outcome)
        values (${e},${a},${exercise},'solved')`);
        await tx.execute(sql`insert into enrollments(user_id,track_id) values
        (${d},${book}),(${b},${invite}),(${b},${hidden})`);
        await tx.execute(sql`insert into grill_questions(user_id,session_id,position,prompt,answered_at)
        values (${a},uuidv7(),1,'Private grill',now())`);
        await tx.execute(sql`insert into exercise_attempts(user_id,track_owner_id,track_id,exercise_id,answer)
        values (${f},${a},${book},${exercise},'Private answer')`);
        const beforeReveal = await publicOverlayActivity(tx);
        const revealer = randomUUID();
        await tx.execute(sql`insert into users(id,handle,login,created_at)
          values (${revealer},'revealer','never-display',now()-interval '10 days')`);
        await tx.execute(sql`insert into track_exercise_outcomes(user_id,exercise_owner_id,exercise_id,outcome)
          values (${revealer},${a},${exercise},'solved-with-help')`);
        const snapshot = await publicOverlayActivity(tx);
        expect(snapshot.feed).toEqual(beforeReveal.feed);
        expect(snapshot.metrics.onlineNow).toBe(beforeReveal.metrics.onlineNow + 1);
        expect(snapshot.metrics.completions24h).toBe(beforeReveal.metrics.completions24h);
        expect(snapshot.metrics).toEqual({ onlineNow: 7, newcomers24h: 0, completions24h: 6 });
        expect(snapshot.feed.length).toBe(5);
        const event = (kind: string) => snapshot.feed.find((row) => row.kind === kind);
        expect(event("quiz_passed")).toMatchObject({
          handle: "heat-c",
          detail: "4/5",
          itemTitle: "Public lesson",
        });
        expect(event("lesson_read")).toMatchObject({ handle: null, trackTitle: "Public book" });
        expect(event("track_joined")).toMatchObject({ handle: null, trackTitle: "Public book" });
        expect(event("exercise_solved")).toMatchObject({
          handle: "progress-e",
          itemTitle: "Public exercise",
        });
        expect(event("new_learner")).toMatchObject({
          handle: "public-a",
          trackTitle: null,
          itemTitle: null,
        });
        expect(snapshot.feed.map((x) => x.at)).toEqual(
          snapshot.feed
            .map((x) => x.at)
            .sort()
            .reverse(),
        );
        expect(JSON.stringify(snapshot)).not.toMatch(
          /secret|private|invite|@example|neither-d|absent-f/i,
        );
        expect(snapshot.feed.every((row) => !JSON.stringify(row).includes(a))).toBe(true);
        expect((await publicOverlayActivity(tx)).feed).toEqual(snapshot.feed);
        // A revoked opt-in / newly private parent is reflected on the next query.
        await tx.execute(sql`update tracks set visibility='invite' where id=${book}`);
        await tx.execute(sql`update profiles set public_profile_enabled=false where user_id=${a}`);
        expect((await publicOverlayActivity(tx)).feed).toEqual([
          { ...event("new_learner"), handle: null },
        ]);
        await tx.execute(sql`insert into users(handle,login,created_at)
        select 'brand-new-'||i,'untold',now()-i*interval '1 minute' from generate_series(1,10) i`);
        const newest = await publicOverlayActivity(tx);
        expect(newest.metrics.newcomers24h).toBe(10);
        expect(newest.feed).toHaveLength(8);
        expect(newest.feed.every((row) => row.kind === "new_learner" && row.handle === null)).toBe(
          true,
        );
        expect(new Set(newest.feed.map((row) => row.id)).size).toBe(8);
      });
    } finally {
      await db.$client.end();
    }
  },
);
