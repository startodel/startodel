import { seedExerciseLesson, seedLessonBlocks } from "../../../packages/db/test/exercise-lesson.ts";
import { exerciseV2, exerciseTranslation, incrementReport, pythonExercise } from "./exercise-v2";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { CallToolResultSchema } from "@modelcontextprotocol/core";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  ExerciseAssessmentMethod,
  BlockInput,
  TrackExerciseInput,
  mapLegacyExercise,
  MAX_LESSON_BLOCK_OPS,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  RUN_LIMITS,
  blockHash,
  lessonCharChange,
  lessonCharCounts,
  lessonTextLength,
  trackCheckIssueCodes,
} from "@startodel/core";
import { deriveContractVersion, sections } from "../server/mcp/guide";
import type { Database } from "@startodel/db";
import { forUser, signInWithGitHub } from "@startodel/db";
import { recordTermsAcceptance } from "../../../packages/db/src/terms-acceptance.ts";
import { afterEach, describe, expect, onTestFinished, test } from "vite-plus/test";
import { fakeRunner } from "./fake-runner";
import { startBuiltServer } from "./built-server";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity";
import { createFlagSource, startFlagTrack } from "../../../packages/db/test/flag-fixtures";

export function learningMcpTests(
  environment: () => { origin: string; publicOrigin: string; db: Database },
) {
  describe("learning through Streamable HTTP", () => {
    const clients: Client[] = [];
    const owners: string[] = [];
    async function connect(login = fixtureIdentity("learner"), origin = environment().origin) {
      const { db } = environment();
      const user = await signInWithGitHub(db, {
        githubId: BigInt(-randomInt(1, 2 ** 47)),
        login,
        avatarUrl: null,
        name: null,
      });
      owners.push(user.id);
      const data = forUser(db, user.id);
      const { token } = await data.mcpTokens.create("learning test");
      const client = new Client({ name: "learner", version: "1" });
      clients.push(client);
      await client.connect(
        new StreamableHTTPClientTransport(new URL("/mcp", origin), {
          requestInit: { headers: { authorization: "Bearer " + token } },
        }),
      );
      async function call(name: string, args: Record<string, unknown> = {}, error = false) {
        const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
        const content = result.content[0];
        if (content?.type !== "text") throw new Error("Expected JSON text from " + name);
        expect(result.isError ?? false, name + " " + content.text).toBe(error);
        const value = JSON.parse(content.text);
        expect(result.structuredContent, name).toEqual(
          Array.isArray(value) ? { items: value } : value,
        );
        return value;
      }
      const seedBlocks = (id: string, blocks: unknown[]) =>
        seedLessonBlocks(db, { id, userId: user.id }, blocks);
      return { client, call, user, seedBlocks };
    }
    function finishOnboarding(userId: string) {
      return forUser(environment().db, userId).updateProfile({
        stack: ["TypeScript"],
        goals: ["Explain timers"],
        experience: "junior",
        onboardedAt: new Date(),
      });
    }
    afterEach(async () => {
      await Promise.all(clients.splice(0).map((client) => client.close()));
      await environment().db.$client.query("delete from users where id = any($1::uuid[])", [
        owners.splice(0),
      ]);
    });

    test("Track selectors identify one Track and explain ambiguous or missing input", async () => {
      const { client, call } = await connect();
      const { id, slug } = await call("create_track", { title: "Runtime", slug: "runtime" });
      for (const [name, required] of [
        ["get_track_content", {}],
        ["search_track_content", { query: "event loop" }],
        ["get_track_graph", {}],
        ["check_track", {}],
        ["get_translation_status", {}],
      ] as const) {
        expect(await call(name, { track: slug, ...required })).toEqual(
          await call(name, { trackId: id, ...required }),
        );
        for (const [args, message] of [
          [
            { trackId: id, track: slug },
            `Supply exactly one of trackId or track. Received trackId "${id}" and track "${slug}".`,
          ],
          [{}, "Supply exactly one of trackId or track. No selector was supplied."],
        ] as const) {
          const result = await client.callTool({ name, arguments: { ...required, ...args } });
          expect(result).toMatchObject({
            isError: true,
            content: [
              {
                type: "text",
                text: `Input validation error: Invalid arguments for tool ${name}: trackId: ${message}`,
              },
            ],
          });
        }
      }
    });

    test("accounts sharing a GitHub login can share a private slug and must choose distinct public slugs", async () => {
      const login = randomUUID();
      const former = await connect(login);
      const shared = { title: "Same slug", slug: fixtureIdentity("same-slug") };
      const track = await former.call("create_track", shared);
      await forUser(environment().db, former.user.id).setTrackVisibility(track.id, "public", true);
      const current = await connect(login);
      const other = await current.call("create_track", shared);
      const ref = { slug: track.slug };
      expect((await former.call("get_track", ref)).publicUrl).toBe(
        environment().publicOrigin + "/t/" + track.slug,
      );
      expect(await current.call("get_track", ref)).not.toHaveProperty("publicUrl");
      expect(
        await current.call(
          "set_track_visibility",
          { trackId: other.id, visibility: "public" },
          true,
        ),
      ).toEqual({
        error: `Track slug "${track.slug}" is already used by @${login}`,
      });
    });

    test("Lesson edits warn about exactly the existing answers whose Question Hash will change", async () => {
      const { call, user } = await connect();
      const author = forUser(environment().db, user.id);
      const topic = await author.upsertTopic({ slug: "indexes", title: "Indexes" });
      const question = {
        prompt: "Which index?",
        options: [{ text: "A" }, { text: "B" }],
        correctIndex: 0,
      };
      const quiz = {
        type: "quiz",
        id: "index",
        questions: [question, { ...question, prompt: "Which scan?" }],
      };
      const lesson = (await author.createLesson({
        topicId: topic.id,
        title: "Scans",
        blocks: [quiz],
      }))!;
      const lessonId = lesson.id;
      const revised = {
        ...quiz,
        questions: [{ ...question, prompt: "Which tree?" }, quiz.questions[1]],
      };
      await author.recordQuizAttempt(lessonId, quiz.id, [0, 0], "ui");
      await author.updateLessonBlock(lessonId, quiz.id, revised);
      await author.recordQuizAttempt(lessonId, quiz.id, [0, 1], "ui");
      await author.recordQuizAttempt(lessonId, quiz.id, [1, 0], "ui");
      for (const [tool, edit] of [
        ["update_lesson", { blocks: [quiz] }],
        ["update_lesson_block", { blockId: quiz.id, block: quiz }],
        ["edit_lesson_blocks", { ops: [{ op: "update", blockId: quiz.id, block: quiz }] }],
      ] as const) {
        expect((await call(tool, { lessonId, ...edit, dryRun: true })).warnings).toEqual([
          "Block index, question 1: 2 answers will become outdated",
        ]);
      }
      expect(
        (await call("delete_lesson_block", { lessonId, blockId: quiz.id, dryRun: true })).warnings,
      ).toEqual([
        "Block index, question 1: 2 answers will become outdated",
        "Block index, question 2: 3 answers will become outdated",
      ]);
      expect(
        (
          await call("update_lesson", {
            lessonId,
            blocks: [{ ...revised, title: "New title" }],
            dryRun: true,
          })
        ).warnings,
      ).toBeUndefined();
      expect(
        (await call("update_lesson_block", { lessonId, blockId: quiz.id, block: quiz })).warnings,
      ).toEqual(["Block index, question 1: 2 answers will become outdated"]);
      expect((await call("update_lesson", { lessonId, blocks: [quiz] })).warnings).toBeUndefined();
    });

    test("an Owner creates, edits and reads Comparison and Diagram Blocks over MCP", async () => {
      const { call } = await connect();
      const other = await connect();
      await call("upsert_topics", { topics: [{ slug: "queue", title: "Queue" }] });
      const comparison = {
        id: "change",
        type: "comparison",
        language: "text",
        labels: "before-after",
        before: "Poll",
        after: "Subscribe",
      };
      const diagram = {
        id: "flow",
        type: "diagram",
        title: "Delivery",
        caption: "The queue delivers a job to the worker.",
        source: "flowchart LR\nQueue --> Worker",
      };
      const { id } = await call("create_lesson", {
        topic: "queue",
        title: "Delivery",
        blocks: [comparison, diagram],
      });
      expect((await call("get_lesson", { id })).blocks).toEqual([comparison, diagram]);
      const blocks = [
        { ...diagram, source: "flowchart LR\nQueue --> Handler" },
        { ...comparison, labels: "bad-good", explanation: "Subscribe once." },
      ];
      for (const [tool, args] of [
        ["get_lesson", { id }],
        ["update_lesson", { id, blocks }],
      ] as const)
        expect(await other.call(tool, args, true)).toEqual({ error: "Not found" });
      expect((await call("update_lesson", { id, blocks })).blocks).toEqual(blocks);
      expect((await call("get_lesson", { id })).blocks).toEqual(blocks);
    });

    test("a Code Block group can be patched and translated only by its Owner", async () => {
      const { call, client } = await connect();
      const other = await connect();
      const { tools } = await client.listTools();
      for (const name of [
        "create_lesson",
        "update_lesson",
        "insert_lesson_block",
        "update_lesson_block",
        "edit_lesson_blocks",
      ]) {
        const tool = tools.find((t) => t.name === name)!;
        for (const key of [
          "runnable",
          "runtime",
          "mode",
          "prediction",
          "expectedOutput",
          "files",
          "entry",
          "notes",
          "line",
          "from",
          "to",
        ]) {
          expect(JSON.stringify(tool.inputSchema)).toContain('"' + key + '"');
          expect(tool.description).toContain(key);
        }
      }
      const { workers } = await call("upsert_topics", {
        topics: [{ slug: "workers", title: "Workers" }],
      });
      const group = {
        type: "code",
        id: "demo",
        language: "js",
        entry: "main.js",
        files: [
          { path: "main.js", code: "1" },
          { path: "worker.js", code: "2", notes: [{ line: 1, text: "Read" }] },
        ],
      };
      const { id } = await call("create_lesson", {
        title: "Workers",
        topic: "workers",
        blocks: [group],
      });
      const set = {
        "files[1].code": "42",
        runnable: true,
        runtime: "node-26",
        mode: "predict-output",
        prediction: "What prints?",
      };
      const ops = [{ op: "patch", blockId: "demo", set }];
      for (const [tool, args] of [
        ["create_lesson", { topic: workers, title: "Other", blocks: [group] }],
        ["update_lesson", { id, blocks: [group] }],
        ["insert_lesson_block", { id, block: group }],
        ["update_lesson_block", { id, blockId: group.id, block: group }],
        ["edit_lesson_blocks", { id, ops }],
      ] as const)
        expect(await other.call(tool, args, true)).toEqual({ error: "Not found" });
      const invalid = {
        ...group,
        files: [group.files[0], { ...group.files[1], notes: [{ line: 2, text: "Missing" }] }],
      };
      for (const [name, args] of [
        ["create_lesson", { topic: "workers", title: "Invalid", blocks: [invalid] }],
        ["update_lesson", { id, blocks: [invalid] }],
        ["insert_lesson_block", { id, block: invalid }],
        ["update_lesson_block", { id, blockId: group.id, block: invalid }],
        ["edit_lesson_blocks", { id, ops: [{ op: "update", blockId: group.id, block: invalid }] }],
        [
          "edit_lesson_blocks",
          { id, ops: [{ op: "patch", blockId: group.id, set: { "files[1].notes[0].line": 2 } }] },
        ],
      ] as const) {
        const response = await client.callTool({ name, arguments: args });
        expect(response, name).toMatchObject({
          isError: true,
          content: [{ text: expect.stringMatching(/worker\.js.*notes\[0\].line/) }],
        });
      }
      expect((await call("get_lesson", { id })).blocks).toEqual([group]);
      expect(await call("edit_lesson_blocks", { id, ops })).toMatchObject({
        codeChars: 3,
        charCount: 16,
        textChars: 16,
      });
      expect((await call("get_lesson", { id })).blocks[0].prediction).toBe("What prints?");
      const notes = [{ line: 1, text: "Translated" }];
      const translated = {
        type: "code",
        title: "Two threads",
        prediction: "Что выведет программа?",
        files: [{ path: "main.js" }, { path: "worker.js", notes }],
      };
      await call("update_lesson_block", { id, language: "ru", blockId: "demo", block: translated });
      expect((await call("get_lesson", { id, language: "ru" })).blocks).toEqual([
        {
          ...group,
          ...translated,
          runnable: true,
          runtime: "node-26",
          mode: "predict-output",
          files: [group.files[0], { path: "worker.js", code: "42", notes }],
        },
      ]);
      expect(
        await call(
          "edit_lesson_blocks",
          { id, language: "ru", ops: [{ ...ops[0], set: { "files[1].code": "3" } }] },
          true,
        ),
      ).toMatchObject({ error: expect.stringContaining("cannot change files") });
    });

    const example = {
      id: "demo",
      type: "code",
      language: "ts",
      runnable: true,
      runtime: "node-26",
      code: 'console.log("Worker ready")',
      expectedOutput: "Worker ready\n",
    };

    async function runnerFixture(perMinute = "100", authorPerMinute = "100") {
      const fake = await fakeRunner();
      onTestFinished(() => fake.close());
      const app = await startBuiltServer({
        DATABASE_URL: process.env.DATABASE_URL_TEST,
        NUXT_APP_SECRET: randomUUID(),
        NUXT_RUNNER_PER_MINUTE: perMinute,
        NUXT_RUNNER_AUTHOR_PER_MINUTE: authorPerMinute,
        ...fake.env,
      });
      onTestFinished(() => app.close());
      const author = await connect(undefined, app.origin);
      const { call } = author;
      const track = await call("create_track", {
        title: "Output",
        slug: fixtureIdentity("output"),
      });
      const ref = { trackId: track.id };
      const { output } = await call("upsert_topics", {
        topics: [{ slug: "output", title: "Output", language: "en" }],
      });
      await call("attach_topics_to_track", { ...ref, slugs: ["output"] });
      const { id } = await call("create_lesson", {
        topic: output,
        title: "Observe",
        blocks: [example],
      });
      return { fake, app, author, call, ref, id, topicId: output };
    }

    test("Expected Output dry runs check each edited program after rollback, never writes or moves", async () => {
      const { fake, call, id } = await runnerFixture();
      const group = {
        type: "code",
        language: "js",
        entry: "start.js",
        runnable: true,
        runtime: "node-26",
        files: [
          { path: "data.js", code: "export default 42" },
          { path: "start.js", code: "import './data.js'" },
        ],
        mode: "predict-output",
        prediction: "What does the import print?",
        expectedOutput: "",
      };
      const insert = { id, block: group, afterBlockId: "demo" };
      const preview = await call("insert_lesson_block", { ...insert, dryRun: true });
      expect(preview.results).toMatchObject([
        {
          index: 0,
          op: "insert",
          blockId: preview.blockIds[1],
          outputCheck: {
            status: "mismatch",
            diff: 'Line 1, expected "", actual "Worker ready\\n"',
          },
        },
      ]);
      expect(fake.requests).toEqual([
        {
          runtime: "node-26",
          version: "26.15.0",
          command: "run",
          stdin: "",
          limits: RUN_LIMITS,
          files: [
            { path: "data.js", content: "export default 42" },
            { path: "start.js", content: "import './data.js'", role: "entry" },
          ],
        },
      ]);
      const update = {
        id,
        blockId: "demo",
        block: { ...example, mode: "predict-output", prediction: "Which message prints?" },
      };
      expect(await call("update_lesson_block", { ...update, dryRun: true })).toMatchObject({
        results: [{ blockId: "demo", outputCheck: { status: "match" } }],
      });
      expect(fake.requests[1]!.files).toEqual([
        { path: "main.ts", content: example.code, role: "entry" },
      ]);
      const ops = [
        { op: "patch", blockId: "demo", set: { expectedOutput: "Worker ready" } },
        { op: "patch", blockId: "demo", set: { expectedOutput: "Worker ready\n" } },
        { op: "move", blockId: "demo" },
      ];
      const batch = await call("edit_lesson_blocks", { id, ops, dryRun: true });
      expect(batch.results.map((r: { outputCheck?: unknown }) => r.outputCheck)).toEqual([
        { status: "mismatch", diff: 'Line 1, expected "Worker ready", actual "Worker ready\\n"' },
        { status: "match" },
        undefined,
      ]);
      expect(JSON.stringify(batch)).not.toContain("console.log");
      expect((await call("get_lesson", { id })).blocks).toEqual([example]);
      await call("insert_lesson_block", insert);
      await call("update_lesson_block", update);
      await call("edit_lesson_blocks", { id, ops });
      expect((await call("get_lesson", { id })).blocks).toMatchObject([
        { mode: "predict-output", prediction: "Which message prints?" },
        { mode: "predict-output", prediction: "What does the import print?" },
      ]);
      expect(fake.requests).toHaveLength(4);
    }, 15000);

    test("Expected Output dry runs distinguish incomplete runs from nonzero exits", async () => {
      const { fake, call, id } = await runnerFixture();
      const preview = () =>
        call("update_lesson_block", { id, blockId: "demo", block: example, dryRun: true });
      fake.result.exitCode = 2;
      expect((await preview()).results[0].outputCheck).toEqual({ status: "match", exitCode: 2 });
      fake.result.stdout = "partial";
      expect((await preview()).results[0].outputCheck).toMatchObject({
        status: "mismatch",
        exitCode: 2,
      });
      fake.result.status = "timeout";
      expect((await preview()).results[0].outputCheck).toEqual({ status: "not_verified" });
      fake.result.status = "ok";
      fake.status = 503;
      expect((await preview()).results[0].outputCheck).toEqual({
        status: "not_verified",
        reason: "runner_busy",
        retryAfterSeconds: 2,
      });
    }, 15000);

    test("check_track verifies original Expected Output only for the Track Owner", async () => {
      const { fake, app, author, call, ref, id, topicId } = await runnerFixture();
      const learner = await connect(undefined, app.origin);
      const track = await call("get_track", { id: ref.trackId });
      expect(await learner.call("check_track", ref, true)).toEqual({ error: "Not found" });
      const data = forUser(environment().db, author.user.id);
      await call("update_lesson_block", {
        id,
        language: "ru",
        blockId: "demo",
        block: { type: "code", title: "Translated" },
      });
      await data.setTrackVisibility(ref.trackId, "public", true);
      await forUser(environment().db, learner.user.id).enrollTrack(
        (await data.getPublicHandle())!,
        track.slug,
      );
      expect(await learner.call("check_track", { track: track.slug }, true)).toEqual({
        error: "Not found",
      });
      expect(
        await learner.call(
          "edit_lesson_blocks",
          {
            id,
            dryRun: true,
            ops: [{ op: "patch", blockId: "demo", set: { expectedOutput: "other" } }],
          },
          true,
        ),
      ).toEqual({ error: "Not found" });
      expect(fake.requests).toHaveLength(0);
      fake.result.stdout = "actual\n";
      fake.result.exitCode = 3;
      const report = await call("check_track", ref);
      expect(report.ok).toBe(true);
      expect(report.outputChecks).toEqual({ verified: 1, notVerified: 0 });
      expect(report.issues).toContainEqual(
        expect.objectContaining({
          code: "expected_output_mismatch",
          severity: "warning",
          slugs: ["output"],
          topicId,
          lessonId: id,
          blockId: "demo",
          patchPath: "expectedOutput",
          message: expect.stringMatching(/exit.*3/i),
          diff: 'Line 1, expected "Worker ready\\n", actual "actual\\n"',
        }),
      );
      expect(fake.requests).toHaveLength(1);
      fake.status = 503;
      const unavailable = await call("check_track", ref);
      expect(unavailable.outputChecks).toEqual({
        verified: 0,
        notVerified: 1,
        reason: "runner_busy",
        retryAfterSeconds: 2,
      });
      expect(JSON.stringify(unavailable)).not.toMatch(/expected_output_mismatch|not_verified/);
      expect(fake.requests).toHaveLength(2);
    }, 15000);

    test("Expected Output checks skip nondeterministic examples and bound work per Track", async () => {
      const { fake, call, ref, id } = await runnerFixture();
      const { expectedOutput: _omitted, ...random } = {
        ...example,
        code: "console.log(Math.random())",
      };
      const op = { op: "update", blockId: "demo", block: random };
      const preview = await call("edit_lesson_blocks", { id, ops: [op], dryRun: true });
      expect(preview.results[0]).not.toHaveProperty("outputCheck");
      await call("update_lesson_block", { id, blockId: "demo", block: random });
      expect(await call("check_track", ref)).not.toHaveProperty("outputChecks");
      expect(fake.requests).toHaveLength(0);
      const programs = Array.from({ length: 12 }, (_, i) => ({
        ...example,
        id: "p" + i,
        expectedOutput: i < 2 ? "" : example.expectedOutput,
      }));
      await call("update_lesson", { id, blocks: [random, ...programs] });
      const report = await call("check_track", ref);
      expect(fake.requests).toHaveLength(10);
      expect(fake.requests.every((r) => r.files[0]?.content === example.code)).toBe(true);
      expect(report.outputChecks).toEqual({ verified: 10, notVerified: 2 });
      expect(report.runnerBudget.remaining).toBe(90);
      expect(
        report.issues.filter((i: { code: string }) => i.code === "expected_output_mismatch"),
      ).toMatchObject([{ blockId: "p0" }, { blockId: "p1" }]);
      fake.status = 429;
      const limited = await call("check_track", ref);
      expect(limited.outputChecks).toEqual({
        verified: 0,
        notVerified: 12,
        reason: "runner_rate_limited",
        retryAfterSeconds: 7,
      });
      expect(limited.runnerBudget.remaining).toBe(89);
      expect(fake.requests).toHaveLength(11);
    }, 15000);

    const incrementTests: [string, string][] = [
      ["inc.test.js", "positive"],
      ["private-case.js", "private-id"],
    ];
    function checkReport(...failures: string[]) {
      return runnerReport(incrementTests, failures);
    }

    function runnerReport(
      tests: [string, string][],
      failures: string[] = [],
      failure = { assertion: true, message: "SECRET assertion" },
    ) {
      const stdout = tests.flatMap(([file, name]) => {
        const failed = failures.includes(name);
        return [
          { file, type: "test:stdout", data: { message: "SECRET log" } },
          {
            file,
            type: failed ? "test:fail" : "test:pass",
            data: { name, ...failure },
          },
          {
            file,
            type: "test:summary",
            data: { tests: 1, passed: failed ? 0 : 1, failed: failed ? 1 : 0, success: !failed },
          },
        ];
      });
      return {
        stdout: stdout.map((row) => JSON.stringify(row)).join("\n"),
        stderr: "SECRET stack",
        exitCode: failures.length ? 1 : 0,
      };
    }

    async function learnerExercise(perMinute?: string) {
      const fixture = await runnerFixture(perMinute);
      const { id, author, app, ref } = fixture;
      const { db } = environment();
      const owner = forUser(db, author.user.id);
      const learner = await connect(undefined, app.origin);
      const reader = forUser(db, learner.user.id);
      await author.seedBlocks(id, [exerciseV2]);
      await owner.updateTrack(ref.trackId, { availableLanguages: ["en", "ru"] });
      await owner.updateLesson(id, { title: "Increment", blocks: [exerciseTranslation] }, "ru");
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      await reader.enrollTrack((await owner.getPublicHandle())!, track!.slug);
      await reader.updateProfile({ preferredLanguage: "ru" });
      const block = { lessonId: id, blockId: exerciseV2.id };
      const target = { ...block, stepId: "first" };
      return { ...fixture, owner, reader, learner, block, target };
    }

    function expectLearnerResult(value: unknown) {
      expect(JSON.stringify(value)).not.toMatch(
        /hiddenTest|private-(?:id|case|test)|SECRET|solutionViewed|solution_viewed|submissionId/,
      );
    }

    test("learner Exercise history is scoped to the reader and localizes only current Checks", async () => {
      const { author, reader, owner, learner, fake, block, target, ref } = await learnerExercise();
      const files = { "inc.js": "export const inc = n => n" };
      fake.replies.push(incrementReport(false));
      const saved = await learner.call("submit_exercise_attempt", { ...target, files });
      expectLearnerResult(saved);
      const lookup = { attemptId: saved.id };
      const lesson = await learner.call("get_lesson", { lessonId: block.lessonId });
      expect(lesson.blocks[0]).toMatchObject({
        statement: exerciseV2.statement,
        steps: [
          {
            id: "first",
            files: exerciseV2.steps[0]!.files.slice(2),
            checks: [{ id: "positive", title: "Increments two" }],
          },
        ],
      });
      expect(JSON.stringify(lesson)).not.toContain("private-");
      const attempt = await learner.call("get_exercise_attempt", lookup);
      expect(attempt).toEqual(saved);
      expect(attempt).toMatchObject({
        files,
        stepId: "first",
        assessment: "not-yet",
        versionStatus: "current",
        runResults: {
          status: "fail",
          tests: [
            {
              name: "Two becomes three",
              status: "fail",
              output: "inc(2) = 2",
              message: "Expected 3, actual 2",
            },
          ],
        },
      });
      expect(attempt.hiddenChecks).toEqual([
        { title: "private-other", onFail: "private-other-failure" },
      ]);
      expectLearnerResult(attempt);
      for (const filter of [block, target])
        expect(await learner.call("list_exercise_attempts", filter)).toEqual([attempt]);
      expect(await learner.call("list_exercise_attempts", { ...block, stepId: "other" })).toEqual(
        [],
      );
      expect(await author.call("list_exercise_attempts", block)).toEqual([]);
      expect(await author.call("get_exercise_attempt", lookup, true)).toEqual({
        error: "Not found",
      });
      await owner.updateLesson(block.lessonId, { blocks: [{ ...exerciseV2, title: "Changed" }] });
      const older = await learner.call("get_exercise_attempt", lookup);
      expect(older).toMatchObject({
        versionStatus: "outdated",
        runResults: { tests: [{ name: "Increments two" }] },
      });
      expect(older.hiddenChecks).toEqual([{ title: "private-title", onFail: "private-failure" }]);
      expectLearnerResult(older);
      await reader.leaveTrack(ref.trackId);
      expect(await learner.call("list_exercise_attempts", block, true)).toEqual({
        error: "Not found",
      });
      expect(await learner.call("get_exercise_attempt", lookup, true)).toEqual({
        error: "Not found",
      });
    });

    test("review notes on verified attempts stay private and preserve Check results", async () => {
      const { author, reader, learner, fake, block, target, ref } = await learnerExercise();
      fake.replies.push(incrementReport(true));
      const saved = await learner.call("submit_exercise_attempt", {
        ...target,
        files: { "inc.js": "export const inc = n => n+1" },
      });
      const name = "assess_exercise_attempt";
      const lookup = { attemptId: saved.id };
      const note = { ...block, ...lookup, reviewNote: "Use a descriptive name." };
      for (const extra of [
        { userId: author.user.id },
        { assessment: "not-yet" },
        { feedback: "x" },
        { evidence: "x" },
        { assessmentMethod: "self" },
        { reviewNote: "x".repeat(5001) },
      ])
        expect(
          await learner.client.callTool({ name, arguments: { ...note, ...extra } }),
        ).toMatchObject({ isError: true });
      expect(await author.call(name, note, true)).toEqual({ error: "Not found" });
      expect(await learner.call(name, { ...note, blockId: "other" }, true)).toEqual({
        error: "Not found",
      });
      for (const reviewNote of [note.reviewNote, "Keep this pure.", null]) {
        const updated = await learner.call(name, { ...note, reviewNote });
        expect(updated).toEqual({ ...lookup, reviewNote });
        const entry = await learner.call("get_exercise_attempt", lookup);
        expectLearnerResult(entry);
        expect(entry).toEqual({ ...saved, reviewNote });
        expect(await learner.call("list_exercise_attempts", target)).toEqual([entry]);
        expect(await author.call("list_exercise_attempts", target)).toEqual([]);
        expect(await author.call("get_exercise_attempt", lookup, true)).toEqual({
          error: "Not found",
        });
      }
      await reader.leaveTrack(ref.trackId);
      expect(await learner.call(name, note, true)).toEqual({ error: "Not found" });
    });

    test("learner Exercise Check shares Runner limits, keeps retries and rejects manual results", async () => {
      const { app, author, reader, owner, learner, fake, block, target, ref } =
        await learnerExercise("1");
      const files = { "inc.js": "export const inc = n => n+1" };
      const input = { ...target, files, track: ref.trackId, submissionId: randomUUID() };
      const submit = "submit_exercise_attempt";
      const other = await connect(undefined, app.origin);
      expect(await other.call(submit, input, true)).toEqual({ error: "Not found" });
      for (const extra of [
        { "inc.test.js": "" },
        { "private-case.js": "" },
        { ["__proto__"]: "" },
        { "fixture.js": "" },
      ]) {
        const denied = await learner.call(
          submit,
          { ...input, files: { ...files, ...extra } },
          true,
        );
        expect(denied.error).toContain("starter files");
      }
      for (const extra of [
        { userId: author.user.id },
        { prediction: "3" },
        { answer: "3" },
        { serverVerified: true },
      ])
        expect(
          await learner.client.callTool({ name: submit, arguments: { ...input, ...extra } }),
        ).toMatchObject({ isError: true });
      expect(fake.requests).toHaveLength(0);
      fake.replies.push(incrementReport(true));
      const [attempt, retry] = await Promise.all([
        learner.call(submit, input),
        learner.call(submit, input),
      ]);
      expect(retry).toEqual(attempt);
      expect(attempt).toMatchObject({
        files,
        assessment: "got-it",
        assessmentMethod: "test_execution",
        serverVerified: true,
        versionStatus: "current",
        runResults: {
          status: "pass",
          tests: [{ name: "Two becomes three", output: "inc(2) = 3" }],
        },
      });
      expect(attempt.hiddenChecks).toEqual([{ title: "private-other" }]);
      expectLearnerResult(attempt);
      expect(await learner.call("list_exercise_attempts", target)).toEqual([attempt]);
      expect(await learner.call(submit, { ...input, stepId: "other" }, true)).toEqual({
        error: "submissionId already used for a different Lesson, Block or Step.",
      });
      expect(await learner.call(submit, { ...target, files }, true)).toEqual({
        error: "Runner rate limit exceeded",
        retryAfterSeconds: expect.any(Number),
      });
      expect(fake.requests).toHaveLength(1);
      expect(fake.requests[0]).toMatchObject({
        limits: RUN_LIMITS,
        command: "test",
        files: [
          { path: "inc.js", content: files["inc.js"] },
          exerciseV2.steps[0]!.files[3],
          { path: "fixture.js" },
          { ...exerciseV2.steps[0]!.files[0], role: "hidden" },
        ],
      });
      const assessment = { ...block, attemptId: attempt.id, assessment: "not-yet" };
      expect(await author.call("assess_exercise_attempt", assessment, true)).toEqual({
        error: "Not found",
      });
      expect((await learner.call("assess_exercise_attempt", assessment, true)).error).toContain(
        submit,
      );
      expect(await learner.call("get_exercise_attempt", { attemptId: attempt.id })).toEqual(
        attempt,
      );
      expect(await reader.exerciseHistory(block.lessonId, block.blockId)).toHaveLength(1);
      fake.status = 502;
      expect(await author.call(submit, input, true)).toEqual({ error: "Runner unavailable" });
      expect(fake.requests).toHaveLength(2);
      expect(await owner.exerciseHistory(block.lessonId, block.blockId)).toEqual([]);
    });

    test("learner Exercise predictions use complete stdout and never run solution files", async () => {
      const { owner, learner, fake, block } = await learnerExercise();
      const { steps: _steps, command: _command, runtime: _runtime, ...shared } = exerciseV2;
      const program = { path: "main.js", role: "readonly", content: "console.log(3)" };
      await owner.updateLesson(block.lessonId, {
        blocks: [
          {
            ...shared,
            kind: "predict",
            files: [program, { path: "expected.txt", role: "solution", content: "3" }],
            checks: [],
            hints: [],
            explanation: "Prints three.",
          },
        ],
      });
      fake.replies.push({ stdout: "3\n" }, { stdout: "3\n" });
      for (const [prediction, status] of [
        ["3", "fail"],
        ["3\n", "pass"],
      ]) {
        const attempt = await learner.call("submit_exercise_attempt", { ...block, prediction });
        expect(attempt).toMatchObject({
          answer: prediction,
          serverVerified: true,
          runResults: { status, tests: [{ output: "3\n" }] },
        });
        expect(await learner.call("get_exercise_attempt", { attemptId: attempt.id })).toEqual(
          attempt,
        );
        expectLearnerResult(attempt);
      }
      expect(fake.requests).toHaveLength(2);
      for (const run of fake.requests)
        expect(run).toMatchObject({
          command: "run",
          limits: RUN_LIMITS,
          files: [{ ...program, role: "entry" }],
        });
    });

    test("learner Exercise hints are stateless and share a per-User limit with reveals", async () => {
      const { learner, author, target } = await learnerExercise();
      const hint = "get_next_exercise_hint";
      const reveal = "reveal_exercise_solution";
      const request = { ...target, learnerRequested: true };
      for (const [tier, text] of [
        ["near-solution", "private-three"],
        ["nudge", "private-one"],
        ["concept", "private-two"],
      ]) {
        const response = await learner.call(hint, { ...target, tier });
        expect(response).toEqual({ hint: { tier, text } });
        expectLearnerResult(response);
      }
      const first = { hint: { tier: "nudge", text: "private-one" } };
      expect(await learner.call(hint, target)).toEqual(first);
      for (const learnerRequested of [undefined, false]) {
        expect(
          await learner.client.callTool({
            name: reveal,
            arguments: { ...target, learnerRequested },
          }),
        ).toMatchObject({ isError: true });
      }
      for (let i = 4; i < 30; i++) expect(await learner.call(hint, target)).toEqual(first);
      for (const [name, args] of [
        [hint, target],
        [reveal, request],
      ] as const)
        expect((await learner.call(name, args, true)).error).toMatch(/rate limit/i);
      expect(await author.call(hint, target)).toEqual({
        hint: { tier: "nudge", text: "private-nudge" },
      });
      expect(await learner.call("list_exercise_attempts", target)).toEqual([]);
    }, 15000);

    test("an in-Lesson solution is private and neither a reveal nor a failed Check schedules a Review", async () => {
      const { learner, author, reader, fake, target, ref } = await learnerExercise();
      const reveal = "reveal_exercise_solution";
      const request = { ...target, learnerRequested: true };
      const solution = await learner.call(reveal, request);
      expect(solution).toEqual({
        solution: { files: [exerciseV2.steps[0]!.files[1]], explanation: "private-translated" },
      });
      expectLearnerResult(solution);
      expect(await learner.call(reveal, request)).toEqual(solution);
      expect(await reader.listReviews()).toMatchObject({ due: [], upcoming: [] });
      expect(await learner.call("list_exercise_attempts", target)).toEqual([]);
      fake.replies.push(incrementReport(false));
      const attempt = await learner.call("submit_exercise_attempt", {
        ...target,
        files: { "inc.js": "n => n" },
      });
      expectLearnerResult(attempt);
      expect(attempt.assessment).toBe("not-yet");
      expect(await reader.listReviews()).toMatchObject({ due: [], upcoming: [] });
      expectLearnerResult(await learner.call("list_exercise_attempts", target));
      expect(await author.call("list_exercise_attempts", target)).toEqual([]);
      await reader.leaveTrack(ref.trackId);
      expect(await learner.call(reveal, request, true)).toEqual({ error: "Not found" });
      expect(await learner.call("get_next_exercise_hint", target, true)).toEqual({
        error: "Not found",
      });
    });

    test("learner Exercise explanations accept self or agent assessment against the Step rubric", async () => {
      const { author, reader, owner, learner, fake, block, target } = await learnerExercise();
      const reason = {
        id: "why",
        kind: "explain",
        instructions: "Explain the addition.",
        rubric: ["Names both operands."],
        files: [],
        hints: [],
        checks: [],
        explanation: "Two plus one.",
      };
      await owner.updateLesson(block.lessonId, {
        blocks: [{ ...exerciseV2, steps: [...exerciseV2.steps, reason] }],
      });
      const step = { ...block, stepId: reason.id };
      const submission = { ...step, answer: "Add one to two.", submissionId: randomUUID() };
      const submit = "submit_exercise_attempt";
      const assess = "assess_exercise_attempt";
      await learner.call("reveal_exercise_solution", { ...step, learnerRequested: true });
      const pending = await learner.call(submit, submission);
      expect(pending).toMatchObject({
        answer: submission.answer,
        assessment: null,
        rubric: reason.rubric,
        stepId: "why",
      });
      expectLearnerResult(pending);
      expect(await learner.call(submit, submission)).toEqual(pending);
      expect(
        (await learner.call(submit, { ...submission, stepId: target.stepId }, true)).error,
      ).toMatch(/submissionId/);
      expect(await learner.call(submit, { ...target, answer: "claim" }, true)).toEqual({
        error: "Not found",
      });
      const review = {
        ...block,
        attemptId: pending.id,
        assessment: "got-it",
        assessmentMethod: "agent_review",
        feedback: "You named both numbers.",
      };
      expect(await author.call(assess, review, true)).toEqual({ error: "Not found" });
      expect(await learner.call(assess, { ...review, assessment: "partly" }, true)).toHaveProperty(
        "error",
      );
      const result = await learner.call(assess, review);
      const reviewNote = "Give the operands descriptive names.";
      await learner.call(assess, { ...block, attemptId: pending.id, reviewNote });
      expect(await learner.call(submit, submission)).toMatchObject(result.attempt);
      expectLearnerResult(result);
      expect(result).toMatchObject({
        mastery: 0,
        attempt: {
          id: pending.id,
          assessment: "got-it",
          assessmentMethod: "agent_review",
          serverVerified: false,
        },
      });
      const retry = await learner.call(submit, submission);
      expect(retry).toMatchObject({
        id: pending.id,
        assessment: "got-it",
        feedback: review.feedback,
      });
      expectLearnerResult(retry);
      expect(await learner.call("list_exercise_attempts", target)).toEqual([]);
      const self = await learner.call(assess, {
        ...review,
        assessment: "not-yet",
        assessmentMethod: "self",
      });
      expect(self.attempt).toMatchObject({ assessment: "not-yet", assessmentMethod: "self" });
      const history = await learner.call("list_exercise_attempts", step);
      expect(history).toMatchObject([
        {
          id: pending.id,
          assessment: "not-yet",
          answer: submission.answer,
          reviewNote,
          feedback: review.feedback,
        },
      ]);
      expectLearnerResult(history);
      // A retry of a Session Check must keep a later assessment made through MCP.
      const selfId = randomUUID();
      const sessionCheck = () =>
        reader.checkExercise(
          block.lessonId,
          block.blockId,
          {
            stepId: reason.id,
            answer: "Two plus one.",
            assessment: "not-yet",
            submissionId: selfId,
          },
          async () => {
            throw new Error("An explanation cannot use the Runner");
          },
        );
      const original = await sessionCheck();
      await learner.call(assess, { ...review, attemptId: original!.id });
      expect(await sessionCheck()).toMatchObject({
        id: original!.id,
        assessment: "got-it",
        assessmentMethod: "agent_review",
      });
      const cleared = await learner.call(assess, {
        ...block,
        attemptId: pending.id,
        assessment: "not-yet",
      });
      expect(cleared.attempt).toMatchObject({
        feedback: null,
        evidence: null,
        assessmentMethod: null,
      });
      expect(fake.requests).toHaveLength(0);
    });

    test("Lesson writes reject new Exercise Blocks and leave the Lesson unchanged", async () => {
      const { call } = await connect();
      const topic = "addition";
      await call("upsert_topics", { topics: [{ slug: topic, title: "Addition" }] });
      const theory = { id: "idea", type: "theory", markdown: "Add one." };
      const input = { topic, title: "Increment", blocks: [theory] };
      const { id, revision } = await call("create_lesson", input);
      const legacy = { id: "old", type: "exercise", prompt: "Add one.", solution: "n + 1" };
      for (const block of [legacy, exerciseV2]) {
        const replacement = { ...block, id: theory.id };
        for (const [name, args] of [
          ["create_lesson", { ...input, blocks: [block] }],
          ["create_lesson", { ...input, blocks: [block], dryRun: true }],
          ["insert_lesson_block", { id, block }],
          [
            "edit_lesson_blocks",
            {
              id,
              ops: [
                { op: "delete", blockId: theory.id },
                { op: "insert", block },
              ],
            },
          ],
          ["update_lesson", { id, blocks: [theory, block] }],
          ["update_lesson", { id, blocks: [replacement] }],
          ["update_lesson_block", { id, blockId: theory.id, block: replacement }],
          [
            "edit_lesson_blocks",
            { id, ops: [{ op: "update", blockId: theory.id, block: replacement }] },
          ],
        ] as const) {
          expect(await call(name, args, true)).toEqual({
            error: expect.stringContaining("create_track_exercise"),
          });
        }
      }
      expect(await call("get_lesson", { id })).toMatchObject({ revision, blocks: [theory] });
    });

    test("deleting an existing Exercise Block prevents restoring it with the same id", async () => {
      const { call, seedBlocks } = await connect();
      await call("upsert_topics", { topics: [{ slug: "addition", title: "Addition" }] });
      const { id } = await call("create_lesson", {
        topic: "addition",
        title: "Increment",
        blocks: [],
      });
      await seedBlocks(id, [exerciseV2]);
      await call("delete_lesson_block", { id, blockId: exerciseV2.id });
      expect((await call("get_lesson", { id })).blocks).toEqual([]);
      expect(await call("update_lesson", { id, blocks: [exerciseV2] }, true)).toEqual({
        error: expect.stringContaining("create_track_exercise"),
      });
    });

    test("draft_exercise_migration reads only the original Owner's legacy Block and preserves attempts", async () => {
      const { fake, app, author, call, ref, id } = await runnerFixture();
      const other = await connect(undefined, app.origin);
      const learner = await connect(undefined, app.origin);
      const { db } = environment();
      const owner = forUser(db, author.user.id);
      const reader = forUser(db, learner.user.id);
      const legacy = {
        type: "exercise" as const,
        id: "why",
        kind: "explain" as const,
        prompt: "Explain the increase.",
        solution: "Private model answer.",
        requiredForPracticeCompletion: false,
      };
      await author.seedBlocks(id, [legacy, exerciseV2]);
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      await reader.enrollTrack((await owner.getPublicHandle())!, track!.slug);
      const target = { lessonId: id, blockId: legacy.id };
      await learner.call("submit_exercise_attempt", { ...target, answer: "Add one." });
      const history = await reader.exerciseHistory(id, legacy.id);
      expect(history).toMatchObject([
        { versionStatus: "current", exerciseHash: blockHash(legacy) },
      ]);
      const before = await owner.getLesson(id);
      const report = await call("check_track", ref);
      expect(report.ok).toBe(true);
      const migrations = report.issues.filter(({ code }: { code: string }) =>
        ["exercise_legacy_format", "exercise_block_not_migrated"].includes(code),
      );
      expect(migrations).toMatchObject([
        {
          ...target,
          severity: "warning",
          code: "exercise_legacy_format",
          patchPath: "prompt",
          hasRequiredForPracticeCompletion: true,
          message: expect.stringMatching(
            /convert.*v2.*migrate_lesson_exercises.*dryRun: true.*dryRun: false/i,
          ),
        },
        {
          lessonId: id,
          blockId: exerciseV2.id,
          severity: "warning",
          code: "exercise_block_not_migrated",
          patchPath: "statement.goal",
          message: expect.stringMatching(
            /migrate_lesson_exercises.*lessonId.*dryRun: true.*dryRun: false/,
          ),
        },
      ]);

      const name = "draft_exercise_migration";
      const { draft, notes } = await call(name, target);
      expect(draft).toMatchObject({ id: legacy.id, kind: "explain", explanation: legacy.solution });
      expect(draft).not.toHaveProperty("requiredForPracticeCompletion");
      expect(notes.join(" ")).toContain("rubric");
      for (const client of [other, learner])
        expect(await client.call(name, target, true)).toEqual({ error: "Not found" });
      for (const change of [
        { lessonId: randomUUID() },
        { blockId: "missing" },
        { blockId: exerciseV2.id },
      ])
        expect(await call(name, { ...target, ...change }, true)).toEqual({ error: "Not found" });
      expect(await call("validate_exercise", target, true)).toEqual({ error: "Not found" });
      expect(
        await author.client.callTool({ name, arguments: { ...target, userId: other.user.id } }),
      ).toMatchObject({ isError: true });

      const after = await owner.getLesson(id);
      expect(after).toEqual(before);
      expect(blockHash(after!.blocks[0]!)).toBe(blockHash(legacy));
      expect(await reader.exerciseHistory(id, legacy.id)).toEqual(history);
      expect(await owner.exerciseHistory(id, legacy.id)).toEqual([]);
      expect(fake.requests).toHaveLength(0);
    }, 15000);

    test("migrating the guide's legacy Exercise in place preserves learner history", async () => {
      const { fake, app, author, call, ref, id } = await runnerFixture();
      const { body } = await call("read_guide", { name: "legacy-exercise-migration" });
      const examples = [...body.matchAll(/^```json\n([\s\S]*?)\n```$/gm)].map(([, json]) =>
        JSON.parse(json),
      );
      expect(examples).toHaveLength(2);
      const [legacy, final] = examples;
      const [starter, , visibleTest, repeatTest, hiddenTest] = final.files;
      const { db } = environment();
      const owner = forUser(db, author.user.id);
      const learner = await connect(undefined, app.origin);
      const reader = forUser(db, learner.user.id);
      const target = { lessonId: id, blockId: legacy.id };
      const translated = { lessonId: id, language: "ru" };
      await author.seedBlocks(id, [legacy]);
      await owner.updateTrack(ref.trackId, { availableLanguages: ["en", "ru"] });
      await call("update_lesson", {
        ...translated,
        blocks: [{ ...legacy, title: "Translated legacy title", prompt: "Translated prompt." }],
      });
      expect((await call("get_lesson", translated)).blocks[0].title).toBe(
        "Translated legacy title",
      );
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      await reader.enrollTrack((await owner.getPublicHandle())!, track!.slug);
      const attempt = await learner.call("submit_exercise_attempt", {
        ...target,
        answer: "send('ready')",
      });
      expect(attempt.versionStatus).toBe("current");

      const warning = expect.objectContaining({ ...target, code: "exercise_legacy_format" });
      expect((await call("check_track", ref)).issues).toContainEqual(warning);
      const original = await call("get_lesson", { id });
      expect(original.blocks).toEqual([legacy]);
      const { draft } = await call("draft_exercise_migration", target);
      const exercise = {
        ...draft,
        introduction: final.introduction,
        statement: { ...draft.statement, estimatedMinutes: final.statement.estimatedMinutes },
        difficulty: final.difficulty,
        files: [...draft.files, visibleTest, repeatTest, hiddenTest],
        checks: final.checks,
      };
      expect(exercise).toEqual(final);
      const tests: [string, string][] = [
        [visibleTest.path, "deferred"],
        [repeatTest.path, "repeat"],
        [hiddenTest.path, "order"],
      ];
      fake.replies.push(runnerReport(tests, ["deferred", "repeat", "order"]), runnerReport(tests), {
        stdout: "returned\nready\n",
      });
      expect((await call("validate_exercise", { exercise })).findings).toEqual([]);
      expect(fake.requests.map((request) => request.command)).toEqual(["test", "test", "run"]);
      await call("update_lesson_block", {
        ...target,
        block: exercise,
        expectedRevision: original.revision,
      });
      expect((await call("get_lesson", { id })).blocks).toEqual([final]);
      expect(await learner.call("list_exercise_attempts", target)).toMatchObject([
        { id: attempt.id, versionStatus: "outdated" },
      ]);
      const [visible] = (await learner.call("get_lesson", { id })).blocks;
      expect(visible).toMatchObject({ id: legacy.id, kind: "write", statement: final.statement });
      expect(visible.files).toEqual([starter, visibleTest, repeatTest]);
      expect(visible.checks).toEqual([
        { id: "deferred", title: final.checks[0].title, visibility: "visible" },
        { id: "repeat", title: final.checks[1].title, visibility: "visible" },
      ]);
      expect(visible).not.toHaveProperty("solution");
      expect(visible).not.toHaveProperty("prompt");

      const status = await call("get_translation_status", { ...ref, language: "ru" });
      expect(status.lessons[0].languages).toMatchObject([
        { status: "stale", untranslatedBlockIds: [] },
      ]);
      expect(await call("get_lesson", translated)).toMatchObject({
        translation: "stale",
        blocks: [{ title: final.title, statement: final.statement }],
      });
      const statement = { goal: "Translated goal." };
      await call("update_lesson", {
        ...translated,
        blocks: [{ type: "exercise", id: legacy.id, statement }],
      });
      expect(await learner.call("get_lesson", translated)).toMatchObject({
        translation: "up_to_date",
        blocks: [{ statement }],
      });
      const { issues } = await call("check_track", ref);
      expect(issues).not.toContainEqual(warning);
      expect(issues).toContainEqual(
        expect.objectContaining({ ...target, code: "exercise_block_not_migrated" }),
      );
    }, 15000);

    test("check_track clears the Exercise Block warning only after migrate_lesson_exercises applies", async () => {
      const { author, call, ref, id: lessonId } = await runnerFixture();
      const theory = { id: "idea", type: "theory", markdown: "Add one." };
      await author.seedBlocks(lessonId, [theory, exerciseV2]);
      const warning = expect.objectContaining({
        code: "exercise_block_not_migrated",
        lessonId,
        blockId: exerciseV2.id,
      });
      expect((await call("check_track", ref)).issues).toContainEqual(warning);
      await call("migrate_lesson_exercises", { lessonId, dryRun: true });
      expect((await call("check_track", ref)).issues).toContainEqual(warning);

      await call("migrate_lesson_exercises", { lessonId, dryRun: false });
      expect((await call("get_lesson", { lessonId })).blocks).toEqual([theory]);
      expect(await call("list_track_exercises", ref)).toMatchObject([
        { hash: blockHash(exerciseV2), unlockedBy: [lessonId] },
      ]);
      expect((await call("check_track", ref)).issues).not.toContainEqual(warning);
    }, 15000);

    test("migrate_lesson_exercises requires the original Owner and preserves private verified history", async () => {
      const { author, owner, reader, learner, fake, block, target, ref, call } =
        await learnerExercise();
      const { lessonId, blockId } = block;
      const name = "migrate_lesson_exercises";
      const preview = { lessonId, dryRun: true };
      const apply = { lessonId, dryRun: false };
      for (const args of [preview, apply]) {
        expect(await learner.call(name, args, true)).toEqual({ error: "Not found" });
        expect(await call(name, { ...args, lessonId: randomUUID() }, true)).toEqual({
          error: "Not found",
        });
      }
      for (const args of [{ lessonId }, { ...apply, userId: learner.user.id }])
        expect(await author.client.callTool({ name, arguments: args })).toMatchObject({
          isError: true,
        });

      await reader.markLessonRead(lessonId);
      await learner.call("reveal_exercise_solution", { ...target, learnerRequested: true });
      fake.replies.push(incrementReport(true));
      const files = { "inc.js": "export const inc = n => n+1" };
      const attempt = await learner.call("submit_exercise_attempt", { ...target, files });
      const reviewNote = "Private learner note.";
      await learner.call("assess_exercise_attempt", {
        ...block,
        attemptId: attempt.id,
        reviewNote,
      });
      const before = await call("get_lesson", { lessonId });
      const plan = await call(name, preview);
      expect(plan).toMatchObject({
        ...preview,
        skipped: [],
        conversions: [
          { blockId, title: exerciseV2.statement.goal, destinations: [{ ...ref, position: 0 }] },
        ],
      });
      expect(await call("get_lesson", { lessonId })).toEqual(before);
      expect(await call("list_track_exercises", ref)).toEqual([]);
      const result = await call(name, apply);
      expect(result).toMatchObject({ ...plan, dryRun: false });
      expect(JSON.stringify([plan, result])).not.toMatch(
        /private-|Private learner|solutionViewed|serverVerified/,
      );
      const { exerciseId } = result.conversions[0].destinations[0];
      expect(await call("list_track_exercises", ref)).toMatchObject([
        {
          id: exerciseId,
          hash: blockHash(exerciseV2),
          unlockedBy: [lessonId],
          relatedLessons: [lessonId],
        },
      ]);
      expect((await call("get_lesson", { lessonId })).blocks).toEqual([]);
      expect(await call(name, apply)).toMatchObject({ conversions: [], skipped: [] });
      expect(await learner.call("read_track_exercise", { exerciseId })).toMatchObject({
        outcome: "solved",
        steps: [{ solved: true, latest: { id: attempt.id } }],
      });
      const history = await learner.call("list_exercise_attempts", { exerciseId });
      expect(history).toMatchObject([
        {
          id: attempt.id,
          exerciseId,
          reviewNote,
          files,
          versionStatus: "current",
          serverVerified: true,
        },
      ]);
      expectLearnerResult(history);
      await owner.markLessonRead(lessonId);
      expect(await call("list_exercise_attempts", { exerciseId })).toEqual([]);
      expect(fake.requests).toHaveLength(1);
    }, 15000);

    test("auto-migrated Track Exercises unlock the reference only after a saved text answer", async () => {
      const { fake, author, call, ref, id } = await runnerFixture();
      const db = environment().db;
      const owner = forUser(db, author.user.id);
      await owner.markLessonRead(id);
      // Seed just this Owner's row, never run the operator across concurrent HTTP fixtures.
      for (const kind of ["write", "predict", "explain"] as const) {
        const { id: _id, ...ordinary } = exerciseV2;
        const saved = await call("create_track_exercise", {
          ...ref,
          body: ordinary,
          unlockedBy: [id],
        });
        const target = { exerciseId: saved.id };
        const { body } = mapLegacyExercise({
          type: "exercise",
          id: "source",
          kind,
          prompt: "Compare values.",
          solution: "private-reference",
        });
        await db.$client.query(
          "update track_exercises set migration='legacy', body=$1 where user_id=$2 and id=$3",
          [JSON.stringify(body), author.user.id, saved.id],
        );
        const read = () => call("read_track_exercise", target);
        expect(await read()).toMatchObject({ migration: "legacy", outcome: "not-started" });
        expect(JSON.stringify(await read())).not.toContain("private-reference");
        expect(
          (await call("submit_exercise_attempt", { ...target, prediction: "5" }, true)).error,
        ).toContain("no executable Checks");
        const savedAnswer = await call("submit_exercise_attempt", { ...target, answer: "5" });
        expect(savedAnswer).toMatchObject({
          assessment: null,
          solution: {
            explanation: "private-reference",
            files: [{ role: "solution", content: "private-reference" }],
          },
        });
        const assessment = { ...target, attemptId: savedAnswer.id };
        expect((await read()).outcome).toBe("not-started");
        await call("assess_exercise_attempt", { ...assessment, assessment: "partly" }, true);
        expect(
          await author.client.callTool({
            name: "assess_exercise_attempt",
            arguments: { ...assessment, assessment: "got-it", assessmentMethod: "test_execution" },
          }),
        ).toMatchObject({ isError: true });
        await call("assess_exercise_attempt", {
          ...assessment,
          assessment: "got-it",
          assessmentMethod: "agent_review",
        });
        expect((await read()).outcome).toBe("solved");
      }
      expect(fake.requests).toHaveLength(0);
    }, 15000);

    test("only the original Owner can author Track Exercises and read private v2 bodies", async () => {
      const { author, app, call, ref, id, topicId } = await runnerFixture();
      const { id: _blockId, ...body } = exerciseV2;
      const input = { ...ref, body, unlockedBy: [id] };
      const first = await call("create_track_exercise", input);
      expect(first).toMatchObject({
        ...ref,
        hash: blockHash(exerciseV2),
        position: 0,
        revision: 1,
        unlockedBy: [id],
        relatedLessons: [id],
      });
      const target = { exerciseId: first.id };
      expect((await call("get_track_exercise", target)).body).toEqual(body);
      const { id: next } = await call("create_lesson", {
        topic: topicId,
        title: "Next",
        blocks: [example],
      });
      const second = await call("create_track_exercise", { ...input, unlockedBy: [next] });
      const edited = { ...body, title: "One more" };
      const change = {
        ...target,
        position: 1,
        body: edited,
        expectedRevision: first.revision,
        unlockedBy: [id, next],
        relatedLessons: [next],
      };
      const updated = await call("update_track_exercise", change);
      expect(updated).toMatchObject({
        id: first.id,
        position: 1,
        revision: 2,
        hash: blockHash({ ...exerciseV2, title: edited.title }),
      });
      expect((await call("update_track_exercise", change, true)).error).toContain("at revision 2");
      const list = await call("list_track_exercises", ref);
      expect(list).toMatchObject([
        { id: second.id, position: 0 },
        { id: first.id, position: 1, unlockedBy: [id, next], relatedLessons: [next] },
      ]);
      expect(JSON.stringify([first, updated, list])).not.toContain("private-");
      const owner = forUser(environment().db, author.user.id);
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      const learner = await connect(undefined, app.origin);
      await forUser(environment().db, learner.user.id).enrollTrack(
        (await owner.getPublicHandle())!,
        track!.slug,
      );
      for (const [name, args] of [
        ["create_track_exercise", input],
        ["update_track_exercise", { ...target, position: 0 }],
        ["list_track_exercises", ref],
        ["get_track_exercise", target],
        ["validate_exercise", target],
      ] as const) {
        expect(await learner.call(name, args, true)).toEqual({ error: "Not found" });
      }
      expect(await call("get_track_exercise", target)).toMatchObject({
        id: first.id,
        body: edited,
        revision: 2,
        position: 1,
      });
    }, 15000);

    test("Track Exercise practice requires an unlocked Enrollment and keeps Check and help private", async () => {
      const { fake, app, author, call, ref, id } = await runnerFixture();
      const { id: _blockId, ...body } = exerciseV2;
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      const target = { exerciseId: saved.id };
      const step = { ...target, stepId: "first" };
      const submission = {
        ...step,
        files: { "inc.js": "export const inc = n => n+1" },
        submissionId: randomUUID(),
      };
      const learner = await connect(undefined, app.origin);
      const owner = forUser(environment().db, author.user.id);
      const data = forUser(environment().db, learner.user.id);
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      async function inaccessible() {
        for (const [name, args] of [
          ["read_track_exercise", target],
          ["submit_exercise_attempt", submission],
          ["get_next_exercise_hint", step],
          ["reveal_exercise_solution", { ...step, learnerRequested: true }],
          ["list_exercise_attempts", target],
        ] as const)
          expect(await learner.call(name, args, true)).toEqual({ error: "Not found" });
      }
      await inaccessible();
      await data.enrollTrack((await owner.getPublicHandle())!, track!.slug);
      await inaccessible();
      expect(fake.requests).toHaveLength(0);
      expect((await learner.call("get_track_graph", ref)).exercises).toMatchObject([
        { id: saved.id, locked: true, remaining: [{ id }] },
      ]);
      await data.markLessonRead(id);
      const read = () => learner.call("read_track_exercise", target);
      expect(JSON.stringify(await read())).not.toMatch(
        /private-|onFail|hiddenTest|rubric|explanation/,
      );
      expect(await learner.call("get_next_exercise_hint", { ...step, tier: "concept" })).toEqual({
        hint: { tier: "concept", text: "private-concept" },
      });
      fake.replies.push(incrementReport(false));
      const failed = await learner.call("submit_exercise_attempt", {
        ...step,
        files: { "inc.js": "export const inc = n => n" },
        submissionId: randomUUID(),
      });
      expect(failed.runResults.status).toBe("fail");
      expect(JSON.stringify(failed)).not.toMatch(/SECRET|private-case|private-id|private-solution/);
      expect(JSON.stringify(await read())).not.toMatch(/private-|SECRET|onFail/);
      fake.replies.push(incrementReport(true));
      const attempt = await learner.call("submit_exercise_attempt", submission);
      expect(attempt).toMatchObject({
        files: submission.files,
        serverVerified: true,
        runResults: { status: "pass" },
      });
      expect(JSON.stringify(attempt)).not.toMatch(
        /SECRET|private-case|private-id|private-solution/,
      );
      expect(await learner.call("submit_exercise_attempt", submission)).toEqual(attempt);
      expect(
        (
          await learner.call(
            "submit_exercise_attempt",
            { ...submission, submissionId: randomUUID() },
            true,
          )
        ).error,
      ).toMatch(/closed/);
      expect(fake.requests).toHaveLength(2);
      expect(await learner.call("list_exercise_attempts", target)).toEqual([attempt, failed]);
      expect(await read()).toMatchObject({ outcome: "solved" });
      expect(JSON.stringify(await read())).not.toMatch(/private-|SECRET/);
      await owner.markLessonRead(id);
      expect(await call("list_exercise_attempts", target)).toEqual([]);
      expect(
        await call("reveal_exercise_solution", { ...step, learnerRequested: true }),
      ).toMatchObject({
        outcome: "solved-with-help",
        solution: { explanation: "private-explanation" },
      });
      expect((await call("submit_exercise_attempt", submission, true)).error).toMatch(/closed/);
      expect(await read()).toMatchObject({ outcome: "solved" });
      await data.leaveTrack(ref.trackId);
      await inaccessible();
    }, 15000);

    test("Track Exercise writes reject invalid bodies and Lesson links without changing the saved Exercise", async () => {
      const { author, call, ref, id } = await runnerFixture();
      const { id: _blockId, ...body } = exerciseV2;
      const input = { ...ref, body, unlockedBy: [id] };
      const saved = await call("create_track_exercise", input);
      const target = { exerciseId: saved.id };
      const other = await call("create_track", { title: "Other", slug: fixtureIdentity("other") });
      await call("upsert_topics", { topics: [{ slug: "other", title: "Other" }] });
      await call("attach_topics_to_track", { trackId: other.id, slugs: ["other"] });
      const outside = await call("create_lesson", { topic: "other", title: "Other", blocks: [] });
      const linkError = { error: "Link only distinct Lessons from this Track" };
      for (const patch of [{ unlockedBy: [outside.id] }, { relatedLessons: [id, outside.id] }]) {
        expect(await call("create_track_exercise", { ...input, ...patch }, true)).toEqual(
          linkError,
        );
        expect(await call("update_track_exercise", { ...target, ...patch }, true)).toEqual(
          linkError,
        );
      }
      const { runtime: _runtime, command: _command, steps, ...shared } = body;
      const step = steps[0]!;
      const unchecked = {
        ...step,
        files: step.files.filter(({ role }) => role === "starter" || role === "solution"),
        checks: [],
      };
      for (const invalid of [
        { unlockedBy: [] },
        { unlockedBy: [id, id] },
        { relatedLessons: [id, id] },
        { body: { ...shared, steps: [unchecked] } },
        { body: { ...shared, steps: [{ ...unchecked, kind: "write" }] } },
      ]) {
        for (const [name, args] of [
          ["create_track_exercise", input],
          ["update_track_exercise", target],
        ] as const)
          expect(
            await author.client.callTool({ name, arguments: { ...args, ...invalid } }),
          ).toMatchObject({ isError: true });
      }
      expect(await call("list_track_exercises", ref)).toEqual([saved]);
    }, 15000);

    test("check_track reports Track Exercise warnings by Step and only validate_exercise runs the saved files", async () => {
      const { author, call, id, ref, fake } = await runnerFixture();
      await call("update_lesson", { id, blocks: [{ type: "theory", markdown: "Add one." }] });
      const { id: _blockId, ...original } = exerciseV2;
      const step = { ...original.steps[0]!, kind: "write", hints: [] };
      const body = {
        ...original,
        statement: { ...original.statement, examples: [] },
        steps: [
          {
            ...step,
            files: step.files.filter(({ role }) => role !== "test"),
            checks: step.checks.filter(({ visibility }) => visibility === "hidden"),
          },
        ],
      };
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      const target = { exerciseId: saved.id };
      const place = { ...target, stepId: step.id, severity: "warning" };
      const warnings = [
        expect.objectContaining({
          ...place,
          code: "exercise_too_few_checks",
          patchPath: "steps[0].checks",
        }),
        expect.objectContaining({
          ...place,
          code: "exercise_no_hints",
          patchPath: "steps[0].hints",
        }),
      ];
      const report = await call("check_track", ref);
      expect(report.ok).toBe(true);
      expect(report.issues).not.toContainEqual(
        expect.objectContaining({ code: "exercise_block_not_migrated" }),
      );
      expect(report.issues).toEqual(
        expect.arrayContaining([
          ...warnings,
          expect.objectContaining({
            ...target,
            code: "exercise_without_examples",
            patchPath: "statement.examples",
          }),
          expect.objectContaining({
            ...target,
            stepId: step.id,
            code: "exercise_no_visible_check",
            patchPath: "steps[0].checks",
          }),
        ]),
      );
      expect(JSON.stringify(report)).not.toContain("private-");
      for (const extra of [{ lessonId: id }, { blockId: exerciseV2.id }, { exercise: original }])
        expect(
          await author.client.callTool({
            name: "validate_exercise",
            arguments: { ...target, ...extra },
          }),
        ).toMatchObject({ isError: true });
      expect(fake.requests).toHaveLength(0);
      await call("update_track_exercise", { ...target, body: { ...original, steps: [step] } });
      fake.replies.push(incrementReport(false), incrementReport(false));
      const { findings } = await call("validate_exercise", { ...target, stepId: step.id });
      expect(findings).toEqual(expect.arrayContaining(warnings));
      expect(findings).toContainEqual(
        expect.objectContaining({
          ...target,
          stepId: step.id,
          code: "exercise_solution_fails_checks",
          hiddenCheckIds: ["private-id"],
        }),
      );
      expect(fake.requests).toHaveLength(2);
      expect((await call("get_progress")).recentExerciseAttempts).toEqual([]);
    }, 15000);

    test("validate_exercise checks the original Owner's files without recording learner state", async () => {
      const { fake, app, author, call, ref, id } = await runnerFixture();
      const learner = await connect(undefined, app.origin);
      const db = environment().db;
      const data = forUser(db, author.user.id);
      const { tools } = await author.client.listTools();
      expect(tools.find((tool) => tool.name === "validate_exercise")?.description).toMatch(
        /Track Exercise.*existing Exercise v2 Block.*lessonId.*blockId.*inline.*stepId/,
      );
      expect(tools.find((tool) => tool.name === "check_track")?.description).toContain(
        "validate_exercise",
      );
      await author.seedBlocks(id, [exerciseV2]);
      const track = await data.setTrackVisibility(ref.trackId, "public", true);
      await forUser(db, learner.user.id).enrollTrack((await data.getPublicHandle())!, track!.slug);
      const target = { lessonId: id, blockId: exerciseV2.id, stepId: "first" };
      for (const lessonId of [id, randomUUID()]) {
        const denied = await learner.call("validate_exercise", { ...target, lessonId }, true);
        expect(denied).toEqual({ error: "Not found" });
        expect(JSON.stringify(denied)).not.toContain("private-");
      }
      expect(fake.requests).toHaveLength(0);
      fake.replies.push(checkReport(), incrementReport(false));
      const result = await call("validate_exercise", target);
      expect(result.findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ...target,
            code: "exercise_starter_passes_all_checks",
            patchPath: "steps[0].files[2].content",
          }),
          expect.objectContaining({
            ...target,
            code: "exercise_solution_fails_checks",
            patchPath: "steps[0].files[1].content",
            checkIds: ["positive"],
            hiddenCheckIds: ["private-id"],
            failures: [
              { id: "private-id", visibility: "hidden", message: "SECRET assertion" },
              { id: "positive", visibility: "visible", message: "Expected 3, actual 2" },
            ],
          }),
        ]),
      );
      expect(JSON.stringify(result)).not.toMatch(
        /SECRET (output|stack)|private-(test|failure|visible|solution)/,
      );
      const files = exerciseV2.steps[0]!.files;
      expect(fake.requests).toEqual(
        [files[2], files[1]].map((file) =>
          expect.objectContaining({
            command: "test",
            limits: RUN_LIMITS,
            files: [
              { path: "inc.js", content: file!.content },
              files[3],
              { path: "fixture.js", content: files[4]!.content },
              { ...files[0], role: "hidden" },
            ],
          }),
        ),
      );
      for (const table of ["exercise_attempts", "lesson_progress"])
        expect(
          (await db.$client.query(`select 1 from ${table} where lesson_id=$1`, [id])).rows,
        ).toEqual([]);
    }, 15000);

    test("validate_exercise accepts a throwing starter and rejects a throwing solution when Checks ran", async () => {
      const { fake, call } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const exercise = { ...shared, ...steps[0]!, kind: "write" };
      exercise.files[2]!.content = "export function inc() { throw new Error('TODO') }";
      exercise.files[1]!.content = "export function inc() { throw new Error('Oops') }";
      for (const message of ["TODO", "Oops"])
        fake.replies.push(
          runnerReport(incrementTests, ["positive", "private-id"], { assertion: false, message }),
        );
      expect((await call("validate_exercise", { exercise })).findings).toMatchObject([
        { code: "exercise_too_few_checks", patchPath: "checks" },
        {
          code: "exercise_solution_fails_checks",
          failures: [
            { id: "private-id", visibility: "hidden", message: "Oops" },
            { id: "positive", visibility: "visible", message: "Oops" },
          ],
        },
        { target: "example", reason: "ambiguous_example" },
      ]);
    }, 15000);

    test("validate_exercise reports a Node import error even when the Runner has empty stderr", async () => {
      const { fake, call } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const exercise = { ...shared, ...steps[0]!, kind: "write" };
      exercise.files[1]!.content =
        "console.error('Loading'); throw new Error('Import failed'); export function inc() {}";
      const file = "inc.test.js";
      const data = {
        name: "/tmp/work-123456/inc.test.js",
        assertion: false,
        message: "Import failed",
      };
      fake.replies.push(checkReport("positive"), {
        stdout: [
          JSON.stringify({ file, type: "test:stderr", data: { message: "Loading\n" } }),
          JSON.stringify({ file, type: "test:fail", data }),
        ].join("\n"),
        exitCode: 1,
      });
      expect((await call("validate_exercise", { exercise })).findings).toContainEqual(
        expect.objectContaining({
          code: "exercise_not_verified",
          target: "solution",
          reason: "incomplete_report",
          message: expect.stringContaining("Import failed"),
          stderr: "Loading\n",
        }),
      );
    }, 15000);

    test("validate_exercise distinguishes unverified runs from Check failures and stops at the author budget", async () => {
      const { fake, call } = await runnerFixture("100", "3");
      const args = { exercise: exerciseV2 };
      const offline = await connect();
      const expected = (target: string, reason: string) =>
        expect.objectContaining({
          status: "not_verified",
          stepId: "first",
          target,
          reason,
        });
      expect((await offline.call("validate_exercise", args)).findings).toEqual(
        expect.arrayContaining([
          expected("starter", "runner_unavailable"),
          expected("solution", "runner_unavailable"),
        ]),
      );
      const stderr = "Error: import failed\n    at inc.js:1:1\n" + "x".repeat(3000);
      fake.replies.push(
        { ...incrementReport(true), status: "timeout" },
        { stdout: "SECRET partial", stderr, exitCode: 1 },
      );
      const incomplete = await call("validate_exercise", args);
      expect(incomplete.runnerBudget).toEqual({
        remaining: 1,
        resetsInSeconds: expect.any(Number),
      });
      expect(incomplete).not.toHaveProperty("retryAfterSeconds");
      expect(incomplete.findings).toEqual(
        expect.arrayContaining([
          expected("starter", "timeout"),
          expected("solution", "incomplete_report"),
        ]),
      );
      expect(JSON.stringify(incomplete)).not.toMatch(/SECRET|passes_all_checks|fails_checks/);
      expect(incomplete.findings[1].stderr).toBe(stderr.slice(0, 1024));
      fake.result.status = "error";
      const limited = await call("validate_exercise", args);
      expect(limited.retryAfterSeconds).toBeGreaterThan(0);
      expect(limited.runnerBudget).toEqual({
        remaining: 0,
        resetsInSeconds: limited.retryAfterSeconds,
      });
      expect(limited.findings).toEqual(
        expect.arrayContaining([
          expected("starter", "error"),
          expected("solution", "runner_rate_limited"),
        ]),
      );
      expect(fake.requests).toHaveLength(3);
    }, 15000);

    test("validate_exercise pairs files in order and withholds a verdict for an incomplete solution", async () => {
      const { fake, call } = await runnerFixture();
      const exercise = structuredClone(exerciseV2);
      const files = exercise.steps[0]!.files;
      files.push({ path: "other.js", role: "starter", content: "" });
      fake.replies.push(checkReport("positive"));
      expect((await call("validate_exercise", { exercise })).findings[0]).toMatchObject({
        status: "not_verified",
        target: "solution",
        reason: "unpaired_files",
      });
      expect(fake.requests).toHaveLength(1);
      files.push({ path: "other-answer.js", role: "solution", content: "export const one = 1" });
      fake.replies.push(checkReport("positive"), checkReport("private-id"));
      expect((await call("validate_exercise", { exercise })).findings[0]).toMatchObject({
        code: "exercise_solution_fails_checks",
        checkIds: [],
        hiddenCheckIds: ["private-id"],
        failures: [{ id: "private-id", visibility: "hidden", message: "SECRET assertion" }],
      });
      expect(fake.requests[2]!.files).toContainEqual({
        path: "other.js",
        content: "export const one = 1",
      });
    }, 15000);

    test("validate_exercise shares check_track's static warnings and only checks the rubric for explain", async () => {
      const { fake, call, author, id, ref } = await runnerFixture();
      const first = structuredClone(exerciseV2.steps[0]!);
      first.files[3]!.content += "\n" + first.files[0]!.content;
      const second = {
        ...first,
        id: "second",
        kind: "write",
        hints: first.hints.slice(0, 1),
        files: first.files.filter((file) => file.role !== "test"),
        checks: first.checks.filter((check) => check.visibility === "hidden"),
      };
      const explain = {
        id: "why",
        instructions: "Explain the result.",
        kind: "explain",
        files: [],
        checks: [],
        hints: [],
        rubric: ["Names both operands."],
        explanation: "Add one.",
      };
      const exercise = {
        ...exerciseV2,
        statement: { ...exerciseV2.statement, examples: [] },
        steps: [first, second, explain],
      };
      await author.seedBlocks(id, [exercise]);
      const expected = [
        { code: "exercise_without_examples", patchPath: "statement.examples" },
        {
          code: "exercise_hidden_test_leaks",
          patchPath: "steps[0].files[3].content",
          stepId: "first",
        },
        { code: "exercise_no_visible_check", patchPath: "steps[1].checks", stepId: "second" },
        { code: "exercise_too_few_checks", patchPath: "steps[1].checks", stepId: "second" },
        { code: "exercise_single_hint_tier", patchPath: "steps[1].hints", stepId: "second" },
      ];
      expect((await call("check_track", ref)).issues).toEqual(
        expect.arrayContaining(expected.map((warning) => expect.objectContaining(warning))),
      );
      const args = { lessonId: id, blockId: exercise.id, stepId: "why" };
      expect((await call("validate_exercise", args)).findings).toEqual([]);
      for (const invalid of [
        { ...args, exercise },
        { exercise, userId: author.user.id },
        { exercise: { ...exercise, steps: [first, { ...explain, rubric: [] }] } },
      ])
        expect(
          await author.client.callTool({ name: "validate_exercise", arguments: invalid }),
        ).toMatchObject({ isError: true });
      expect(fake.requests).toHaveLength(0);
      const result = await call("validate_exercise", { exercise: { ...exercise, id: undefined } });
      expect(result.findings.slice(0, expected.length)).toMatchObject(expected);
      expect(JSON.stringify(result)).not.toContain("private-test");
      expect(fake.requests).toHaveLength(4);
    }, 15000);

    test("Python check_track and validate_exercise use the pinned interpreter for Checks, stdin and predictions", async () => {
      const { fake, call, id, ref, author } = await runnerFixture();
      const plain = { type: "code", id: "plain", language: "python", code: "print(3)" };
      await author.seedBlocks(id, [
        plain,
        { ...plain, id: "demo", runnable: true, runtime: "python-3.15", expectedOutput: "3\n" },
        pythonExercise,
      ]);
      fake.replies.push({ stdout: "3\n" });
      const report = await call("check_track", ref);
      expect(report.outputChecks).toEqual({ verified: 1, notVerified: 0 });
      expect(report.issues).toContainEqual(
        expect.objectContaining({
          blockId: "plain",
          code: "code_not_runnable_when_runtime_available",
          message: expect.stringContaining("python-3.15"),
        }),
      );
      const cases: [string, string][] = [["test_main.py", "test_two"]];
      fake.replies.push(runnerReport(cases, ["test_two"]), runnerReport(cases), { stdout: "3\n" });
      expect(
        (await call("validate_exercise", { lessonId: id, blockId: pythonExercise.id })).findings,
      ).toEqual([]);
      const prediction = {
        ...pythonExercise,
        runtime: undefined,
        command: undefined,
        steps: undefined,
        kind: "predict",
        statement: { ...pythonExercise.statement, examples: [{ input: "", output: "3\n" }] },
        files: [
          { path: "show.py", role: "readonly", content: plain.code },
          { path: "answer.txt", role: "solution", content: "3\n" },
        ],
        checks: [],
        hints: [],
        explanation: "Print three.",
      };
      fake.replies.push({ stdout: "3\n" });
      expect((await call("validate_exercise", { exercise: prediction })).findings).toEqual([]);
      const python = { runtime: "python-3.15", version: "3.15.3", limits: RUN_LIMITS };
      expect(fake.requests).toMatchObject([
        { ...python, command: "run", files: [{ path: "main.py", content: plain.code }] },
        ...["print(input())", "print(int(input()) + 1)"].map((content) => ({
          ...python,
          command: "test",
          files: [
            { path: "main.py", content },
            { path: "test_main.py", role: "test" },
          ],
        })),
        {
          ...python,
          command: "run",
          stdin: "2\n",
          files: [{ path: "main.py", content: "print(int(input()) + 1)" }],
        },
        { ...python, command: "run", stdin: "", files: [{ path: "show.py" }] },
      ]);
    }, 15000);

    test("validate_exercise compares exact solution stdout for main.js and leaves function examples unverified", async () => {
      const { fake, call } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const exercise = { ...shared, ...steps[0]!, kind: "write" };
      fake.replies.push(checkReport("private-id"), checkReport());
      expect((await call("validate_exercise", { exercise })).findings).toMatchObject([
        { code: "exercise_too_few_checks", patchPath: "checks" },
        { status: "not_verified", target: "example", patchPath: "statement.examples[0].output" },
      ]);
      expect(fake.requests).toHaveLength(2);
      exercise.files[2]!.path = "main.js";
      exercise.files[1]!.content = 'console.log(+require("node:fs").readFileSync(0, "utf8") + 1)';
      exercise.statement.examples = [
        { input: "2\n", output: "3\n" },
        { input: "3", output: "4" },
        { input: "4", output: "5" },
      ];
      fake.replies.push(
        checkReport("positive"),
        checkReport(),
        { stdout: "3\n" },
        { stdout: "4\n", stderr: "SECRET" },
        { stdout: "SECRET", stdoutTruncated: true },
      );
      const result = await call("validate_exercise", { exercise });
      expect(result.findings).toMatchObject([
        { code: "exercise_too_few_checks", patchPath: "checks" },
        { code: "exercise_example_mismatch", patchPath: "statement.examples[1].output" },
        { status: "not_verified", target: "example", patchPath: "statement.examples[2].output" },
      ]);
      expect(JSON.stringify(result)).not.toContain("SECRET");
      expect(fake.requests.slice(4)).toMatchObject(
        ["2\n", "3", "4"].map((stdin) => ({
          command: "run",
          stdin,
          limits: RUN_LIMITS,
          files: [
            { path: "main.js", role: "entry", content: exercise.files[1]!.content },
            { path: "fixture.js", content: exercise.files[4]!.content },
          ],
        })),
      );
    }, 15000);

    test("validate_exercise compares an empty prediction and the answer against the same visible run", async () => {
      const { fake, call } = await runnerFixture();
      const exercise = {
        ...exerciseV2,
        statement: { ...exerciseV2.statement, examples: [{ input: "", output: "OK\n" }] },
        runtime: undefined,
        command: undefined,
        steps: undefined,
        kind: "predict",
        checks: [],
        hints: [],
        explanation: "The call prints OK.",
        files: [
          { path: "show.mjs", role: "readonly", content: 'console.log("OK")' },
          { path: "answer.txt", role: "solution", content: "OK\n" },
        ],
      };
      fake.result.stdout = "";
      expect((await call("validate_exercise", { exercise })).findings).toMatchObject([
        { code: "exercise_starter_passes_all_checks", patchPath: "files[0].content" },
        { code: "exercise_solution_fails_checks", patchPath: "files[1].content" },
        { code: "exercise_example_mismatch", patchPath: "statement.examples[0].output" },
      ]);
      expect(fake.requests).toMatchObject([
        {
          command: "run",
          stdin: "",
          files: [{ ...exercise.files[0], role: "entry" }],
        },
      ]);
      fake.result.stdout = "OK\n";
      expect((await call("validate_exercise", { exercise })).findings).toEqual([]);
    }, 15000);

    test("validate_exercise caps runs across Steps and stops after a Runner rate limit", async () => {
      const { fake, call } = await runnerFixture();
      const steps = Array.from({ length: 6 }, (_, i) => ({ ...exerciseV2.steps[0]!, id: "s" + i }));
      const exercise = { ...exerciseV2, steps };
      for (let i = 0; i < 5; i++) fake.replies.push(checkReport("positive"), checkReport());
      const result = await call("validate_exercise", { exercise });
      expect(result.findings).toMatchObject([
        { stepId: "s5", status: "not_verified", target: "starter", reason: "run_limit" },
        { stepId: "s5", status: "not_verified", target: "solution", reason: "run_limit" },
        { status: "not_verified", target: "example", reason: "ambiguous_example" },
      ]);
      expect(fake.requests).toHaveLength(10);
      fake.status = 429;
      const limited = await call("validate_exercise", { exercise, stepId: "s5" });
      expect(limited.retryAfterSeconds).toBe(7);
      expect(limited.findings).toMatchObject([
        { patchPath: "steps[5].files[2].content", reason: "runner_rate_limited" },
        { patchPath: "steps[5].files[1].content", reason: "runner_rate_limited" },
        { target: "example", status: "not_verified" },
      ]);
      expect(fake.requests).toHaveLength(11);
    }, 15000);

    test("Exercise v2 private fields survive author edits but never appear in write responses, previews, search or enrolled reads", async () => {
      const author = await connect();
      const learner = await connect();
      const data = forUser(environment().db, author.user.id);
      const track = await data.createTrack({
        title: "Functions",
        slug: fixtureIdentity("functions"),
        language: "en",
      });
      const topic = await data.upsertTopic({ slug: "addition", title: "Addition", language: "en" });
      await data.attachTopics(track.id, [topic.slug]);
      await data.updateTrack(track.id, { availableLanguages: ["en", "ru"] });
      const { tools } = await author.client.listTools();
      for (const name of [
        "create_lesson",
        "update_lesson",
        "insert_lesson_block",
        "update_lesson_block",
        "edit_lesson_blocks",
      ]) {
        const tool = tools.find((t) => t.name === name)!;
        expect(tool.description).toContain("create_track_exercise");
        for (const key of ["statement", "steps", "hiddenTest", "onFail", "capstone"])
          expect(JSON.stringify(tool.inputSchema)).toContain('"' + key + '"');
      }
      const { id } = await seedExerciseLesson(environment().db, data, {
        topicId: topic.id,
        title: "Increment",
        blocks: [exerciseV2],
      });
      const ref = { trackId: track.id };
      const blockId = exerciseV2.id;
      const translated = { id, language: "ru" };
      const patch = {
        op: "patch",
        blockId,
        set: { "steps[0].files[1].content": "private-edited", "statement.goal": "Increment once." },
      };
      const edit = { id, ops: [patch], includeBlocks: true };
      const preview = await author.call("edit_lesson_blocks", { ...edit, dryRun: true });
      expect(preview.blocks[0].statement.goal).toBe("Increment once.");
      expect(preview.results[0].codeCharsDelta).toBe(0);
      expect((await author.call("get_lesson", { id })).blocks).toEqual([exerciseV2]);
      expect(await learner.call("get_lesson", { id }, true)).toEqual({ error: "Not found" });
      const responses = [
        preview,
        await author.call("insert_lesson_block", {
          id,
          block: { type: "theory", markdown: "Add one.", id: "second" },
        }),
        await author.call("delete_lesson_block", { id, blockId: "second" }),
        await author.call("update_lesson", { id, blocks: [exerciseV2] }),
        await author.call("update_lesson_block", { id, blockId, block: exerciseV2 }),
        await author.call("move_lesson", { id, includeBlocks: true }),
        await author.call("edit_lesson_blocks", edit),
        await author.call("update_lesson_block", {
          ...translated,
          blockId,
          block: exerciseTranslation,
        }),
        await author.call("edit_lesson_blocks", {
          ...translated,
          includeBlocks: true,
          ops: [
            { op: "patch", blockId, set: { "steps[0].instructions": "Translate this function." } },
          ],
        }),
        await author.call("get_lesson", translated),
        await author.call("get_track_content", { ...ref, exclude: ["solutions"] }),
        await author.call("get_track_content", { ...ref, format: "markdown" }),
      ];
      for (const response of responses) {
        expect(JSON.stringify(response)).toContain("inc.test.js");
        expect(JSON.stringify(response)).not.toContain("private-");
      }
      const original = (await author.call("get_lesson", { id })).blocks[0];
      expect(original.steps[0].files[1].content).toBe("private-edited");
      expect(
        (await author.call("get_track_content", ref)).topics[0].lessons[0].blocks[0],
      ).toMatchObject(original);
      expect(
        (await author.call("list_lessons", { topic: topic.id, includeBlocks: true }))[0].blocks,
      ).toEqual([original]);
      const invalid = await author.call(
        "edit_lesson_blocks",
        { id, ops: [{ op: "patch", blockId, set: { "steps[0].checks[1].id": "private-id" } }] },
        true,
      );
      expect(invalid.error).not.toContain("private-");
      expect(invalid.error).toMatch(/cannot change id/);
      const missingReference = await author.call(
        "edit_lesson_blocks",
        {
          id,
          ops: [{ op: "patch", blockId, set: { "steps[0].files[0].content": "private-unmapped" } }],
        },
        true,
      );
      expect(missingReference.error).toContain("Quote the Check id");
      expect(missingReference.error).not.toContain("private-");
      const rejected = await author.call(
        "edit_lesson_blocks",
        { ...translated, ops: [patch] },
        true,
      );
      expect(rejected.error).not.toContain("private-");
      expect(JSON.stringify(await author.call("check_track", ref))).not.toContain("private-");
      await data.setTrackVisibility(track.id, "public", true);
      await forUser(environment().db, learner.user.id).enrollTrack(
        (await data.getPublicHandle())!,
        track.slug,
      );
      for (const params of [{ id }, translated]) {
        const read = await learner.call("get_lesson", params);
        if ("language" in params)
          expect(read.blocks[0].steps[0]).toMatchObject({
            instructions: "Translate this function.",
            checks: [{ title: "Two becomes three" }],
          });
        const list = await learner.call("list_lessons", {
          topic: topic.id,
          includeBlocks: true,
          language: "language" in params ? params.language : undefined,
        });
        expect(list[0].blocks).toEqual(read.blocks);
        expect(JSON.stringify([read, list])).not.toContain("private-");
      }
      for (const format of ["json", "markdown"]) {
        const read = JSON.stringify(await learner.call("get_track_content", { ...ref, format }));
        expect(read).toContain("inc.test.js");
        expect(read).not.toContain("private-");
      }
      for (const { call } of [author, learner])
        for (const language of ["en", "ru"]) {
          expect(
            (await call("search_track_content", { ...ref, language, query: "private-" })).matches,
          ).toEqual([]);
          expect(
            (await call("search_track_content", { ...ref, language, query: "inc(2)" })).matches,
          ).toMatchObject([{ patchPath: "steps[0].files[3].content" }]);
        }
      expect(
        JSON.stringify(
          await author.call("get_track_analytics", { id: track.id, breakdown: "lesson" }),
        ),
      ).not.toContain("private-");
      expect(JSON.stringify(await learner.call("get_progress"))).not.toContain("private-");
      expect(
        await learner.call("update_lesson_block", { id, blockId, block: exerciseV2 }, true),
      ).toEqual({ error: "Not found" });
      expect(
        await learner.call(
          "submit_exercise_attempt",
          { lessonId: id, blockId, answer: "claim" },
          true,
        ),
      ).toEqual({ error: "Not found" });
    });

    test("only the author reading original Blocks receives Expected Output", async () => {
      const { db } = environment();
      const author = await connect();
      const learner = await connect();
      const data = forUser(db, author.user.id);
      const track = await data.createTrack({ title: "Output", slug: fixtureIdentity("output") });
      const topic = await data.upsertTopic({ slug: "output", title: "Output", language: "en" });
      await data.attachTopics(track.id, [topic.slug]);
      const block = {
        ...example,
        prediction: "Which message prints?",
        expectedOutput: "private-mark\n",
      };
      const { id } = await author.call("create_lesson", {
        topic: topic.id,
        title: "Observe",
        blocks: [block],
      });
      const ref = { trackId: track.id };
      expect((await author.call("get_lesson", { id })).blocks).toEqual([block]);
      expect(await author.call("check_track", ref)).toMatchObject({
        outputChecks: { verified: 0, notVerified: 1 },
      });
      expect(
        (await author.call("get_track_content", ref)).topics[0].lessons[0].blocks[0],
      ).toMatchObject(block);
      const translated = { id, language: "ru" };
      const patch = {
        op: "patch",
        blockId: block.id,
        set: { title: "Translated", prediction: "Что выведет программа?" },
      };
      const original = await author.call("edit_lesson_blocks", { id, ops: [patch], dryRun: true });
      expect(original.results).toMatchObject([{ outputCheck: { status: "not_verified" } }]);
      const preview = await author.call("update_lesson_block", {
        ...translated,
        blockId: block.id,
        block: { type: "code", title: "Translated" },
        dryRun: true,
      });
      expect(preview).not.toHaveProperty("results[0].outputCheck");
      const patched = await author.call("edit_lesson_blocks", {
        ...translated,
        ops: [patch],
        dryRun: true,
      });
      expect(patched.results[0]).not.toHaveProperty("outputCheck");
      expect(patched.results[0]).not.toHaveProperty("outputBlock");
      await author.call("edit_lesson_blocks", { ...translated, ops: [patch] });
      for (const expectedOutput of [block.expectedOutput, "different"])
        expect(
          await author.call(
            "edit_lesson_blocks",
            {
              ...translated,
              ops: [{ ...patch, set: { expectedOutput } }],
            },
            true,
          ),
        ).toMatchObject({ error: expect.stringContaining("expectedOutput") });
      await data.setTrackVisibility(track.id, "public", true);
      await forUser(db, learner.user.id).enrollTrack((await data.getPublicHandle())!, track.slug);
      const reads = [
        await author.call("get_lesson", translated),
        await author.call("get_track_content", { ...ref, exclude: ["solutions"] }),
        await learner.call("get_lesson", { id }),
        await learner.call("get_lesson", translated),
        await learner.call("list_lessons", { topic: topic.id, includeBlocks: true }),
        await learner.call("list_lessons", {
          topic: topic.id,
          includeBlocks: true,
          language: "ru",
        }),
        await learner.call("get_track_content", ref),
        await learner.call("get_track_content", { ...ref, format: "markdown" }),
      ];
      expect(reads[3].blocks[0].title).toBe("Translated");
      expect(reads[3].blocks[0].prediction).toBe("Что выведет программа?");
      for (const read of reads) {
        const json = JSON.stringify(read);
        expect(json).toMatch(/Which message prints\?|Что выведет программа\?/);
        expect(json).toContain("Worker ready");
        expect(json).not.toMatch(/expectedOutput|private-mark/);
      }
    });

    test("Quiz snippets round-trip and invalid Quiz text fails at every Lesson write", async () => {
      const { client, call } = await connect();
      const { tools } = await client.listTools();
      const create = tools.find((tool) => tool.name === "create_lesson")!;
      const schema = JSON.stringify(create.inputSchema);
      expect(schema).toContain('"required":["language","source"]');
      expect(schema).toContain("What will this print?");
      const topic = "snippets";
      const track = await call("create_track", { title: "Snippets", language: "en" });
      await call("upsert_topics", { topics: [{ slug: topic, title: "Outputs" }] });
      const ref = { trackId: track.id };
      await call("attach_topics_to_track", { ...ref, slugs: [topic] });
      const code = { language: "js", source: "console.log(42)" };
      const prompt = "What will this print?";
      const q = { prompt, options: [{ text: "42" }, { text: "0" }], correctIndex: 0, code };
      const quiz = { id: "output", type: "quiz", questions: [q] };
      const lesson = await call("create_lesson", { topic, title: "Trace", blocks: [quiz] });
      const lessonId = lesson.id;
      const blockId = quiz.id;
      const replace = { path: "questions[0].code.source", find: "42", with: "100" };
      const ops = [{ op: "patch", blockId, replace }];
      const preview = await call("edit_lesson_blocks", { lessonId, ops, dryRun: true });
      expect(preview).toMatchObject({
        codeCharsBefore: 15,
        codeCharsAfter: 16,
        results: [{ codeCharsDelta: 1, textCharsDelta: 0 }],
      });
      expect((await call("get_track_content", ref)).topics[0].lessons[0]).toMatchObject({
        blocks: [quiz],
        codeChars: 15,
        codeBlockCount: 0,
      });
      const markdown = await call("get_track_content", {
        ...ref,
        format: "markdown",
        exclude: ["solutions"],
      });
      expect(markdown.topics[0].lessons[0].markdown).toContain(
        "   ```js\n   console.log(42)\n   ```",
      );
      const search = { ...ref, query: "console" };
      expect(
        (await call("search_track_content", { ...search, fields: ["code"] })).matches,
      ).toMatchObject([{ lessonId, blockId, patchPath: "questions[0].code.source" }]);
      expect((await call("search_track_content", { ...search, fields: ["text"] })).matches).toEqual(
        [],
      );
      const path = "questions[0].options[1].text";
      const bad = {
        ...quiz,
        questions: [{ ...q, options: ["42", "[zero](url)"] }],
      };
      async function reject(tool: string, args: object, context = lessonId) {
        const { error } = await call(tool, { ...args }, true);
        for (const text of [
          `lessonId ${context}`,
          `blockId ${blockId}`,
          `patchPath ${path}`,
          "questionIndex 0",
          "optionIndex 1",
          "questions[0].code",
        ])
          expect(error).toContain(text);
      }
      await reject("create_lesson", { topic, title: "Invalid", blocks: [bad] }, "(new)");
      await reject("insert_lesson_block", { lessonId, block: bad });
      for (const language of ["en", "ru"]) {
        const args = { lessonId, language };
        await reject("update_lesson", { ...args, blocks: [bad] });
        await reject("update_lesson_block", { ...args, blockId, block: bad });
        for (const op of [
          { op: "update", blockId, block: bad },
          { op: "patch", blockId, set: { [path]: "# heading" } },
          { op: "patch", blockId, replace: { path, find: "0", with: "<b>0</b>" } },
          ...(language === "en" ? [{ op: "insert", block: bad }] : []),
        ])
          await reject("edit_lesson_blocks", { ...args, ops: [op] });
      }
      expect((await call("get_lesson", { lessonId })).revision).toBe(lesson.revision);
      const oversized = [
        { op: "patch", blockId, set: { "questions[0].code.source": "x".repeat(6001) } },
      ];
      const { error } = await call(
        "edit_lesson_blocks",
        { lessonId, ops: oversized, failOnWarning: true },
        true,
      );
      expect(error).toContain("6001 characters of code");
    });

    test("Lesson writes store string Quiz options as objects for cached MCP clients", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "queues", title: "Queues" }] });
      const question = { prompt: "Which item leaves a FIFO queue next?", correctIndex: 0 };
      const quiz = {
        type: "quiz",
        id: "q",
        questions: [{ ...question, options: ["Oldest", "Newest"] }],
      };
      const { id } = await call("create_lesson", {
        topic: "queues",
        title: "FIFO",
        language: "en",
        blocks: [quiz],
      });
      const options = async (blockId = "q", language = "en") => {
        const lesson = await call("get_lesson", { id, language });
        return lesson.blocks.find((block: { id: string }) => block.id === blockId).questions[0]
          .options;
      };
      expect(await options()).toEqual([{ text: "Oldest" }, { text: "Newest" }]);
      const wrong = { text: "Last arrival", feedback: "A stack removes the last arrival." };
      await call("update_lesson", {
        id,
        blocks: [{ ...quiz, questions: [{ ...question, options: ["First arrival", wrong] }] }],
      });
      expect(await options()).toEqual([{ text: "First arrival" }, wrong]);
      const translated = { text: "Последний", feedback: "Так работает стек." };
      await call("update_lesson", {
        id,
        language: "ru",
        blocks: [{ ...quiz, questions: [{ ...question, options: ["Первый", translated] }] }],
      });
      expect(await options("q", "ru")).toEqual([{ text: "Первый" }, translated]);

      const blockId = "copy";
      const edit = (op: object) => call("edit_lesson_blocks", { id, ops: [op] });
      await edit({ op: "insert", block: { ...quiz, id: blockId } });
      expect(await options(blockId)).toEqual([{ text: "Oldest" }, { text: "Newest" }]);
      await edit({
        op: "patch",
        blockId,
        set: {
          "questions[0]": { ...question, options: ["Earliest", wrong] },
        },
      });
      expect(await options(blockId)).toEqual([{ text: "Earliest" }, wrong]);
      await edit({ op: "patch", blockId, set: { "questions[0].options": ["First", wrong] } });
      expect(await options(blockId)).toEqual([{ text: "First" }, wrong]);
      await edit({
        op: "patch",
        blockId,
        replace: {
          path: "questions[0].options[1]",
          find: "Last",
          with: "Latest",
        },
      });
      expect(await options(blockId)).toEqual([
        { text: "First" },
        { ...wrong, text: "Latest arrival" },
      ]);
      await edit({ op: "patch", blockId, set: { "questions[0].options[1]": "Most recent" } });
      expect(await options(blockId)).toEqual([{ text: "First" }, { text: "Most recent" }]);
    });

    test("Question Variants round-trip through authoring, translation and learner Re-asks", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "pairs", title: "Pairs" }] });
      const q = {
        prompt: "How many?",
        options: [{ text: "One", feedback: "Counting one misses its partner." }, { text: "Two" }],
        correctIndex: 1,
        variants: [{ prompt: "Count these shoes." }, { code: { language: "js", source: "1 + 1" } }],
      };
      const quiz = { id: "q", type: "quiz", questions: [q] };
      const { id } = await call("create_lesson", {
        topic: "pairs",
        language: "en",
        title: "Counting",
        blocks: [quiz],
      });
      expect((await call("get_lesson", { id })).blocks).toEqual([quiz]);
      q.variants[0] = { prompt: "Count the wheels on a bicycle." };
      expect((await call("update_lesson", { id, blocks: [quiz] })).blocks).toEqual([quiz]);
      await call("edit_lesson_blocks", {
        id,
        ops: [
          { op: "patch", blockId: "q", set: { "questions[0].variants[1].code.source": "2 * 1" } },
        ],
      });
      const translated = {
        ...q,
        prompt: "Сколько?",
        options: [{ text: "Один", feedback: "У пары два предмета." }, { text: "Два" }],
        variants: [{ prompt: "Сколько колёс у велосипеда?" }],
      };
      await call("update_lesson", {
        id,
        language: "ru",
        blocks: [{ ...quiz, questions: [translated] }],
      });
      const read = () => call("get_lesson", { id, language: "ru" });
      expect((await read()).blocks[0].questions[0].options).toEqual(translated.options);
      expect((await read()).blocks[0].questions[0].variants).toEqual([
        ...translated.variants,
        { code: { language: "js", source: "2 * 1" } },
      ]);
      const patchVariantCode = (source: string, reject = false) =>
        call(
          "edit_lesson_blocks",
          {
            id,
            language: "ru",
            ops: [
              {
                op: "patch",
                blockId: "q",
                set: { "questions[0].variants[1].code.source": source },
              },
            ],
          },
          reject,
        );
      expect((await patchVariantCode("2 * 1 // пара", true)).error).toContain("cannot change code");
      await patchVariantCode("2 * 1");
      expect((await read()).blocks[0].questions[0].variants[1].code.source).toBe("2 * 1");
      await call("edit_lesson_blocks", {
        id,
        ops: [
          { op: "patch", blockId: "q", set: { "questions[0].variants[1].code.source": "1 + 1" } },
        ],
      });
      expect(await read()).toMatchObject({
        translation: "stale",
        quizTranslationFallbacks: [{ blockId: "q", questionIndex: 0, variantIndex: 1 }],
        blocks: [
          {
            questions: [
              {
                prompt: translated.prompt,
                variants: [
                  translated.variants[0],
                  { prompt: q.prompt, code: { language: "js", source: "1 + 1" } },
                ],
              },
            ],
          },
        ],
      });
      const perfect = await call("record_quiz_result", {
        id,
        blockId: "q",
        answers: [1],
        reasks: [],
      });
      expect(perfect).toMatchObject({ correct: 1, total: 1, context: "practice", reasks: [] });
      const reask = { questionIndex: 0, variant: 1, response: { choice: 1, confidence: "sure" } };
      const submission = {
        id,
        blockId: "q",
        answers: [{ choice: 0 }],
        reasks: [reask],
        submissionId: randomUUID(),
      };
      const attempt = await call("record_quiz_result", submission);
      expect(attempt).toMatchObject({
        correct: 0,
        total: 1,
        feedback: [{ correctIndex: 1, optionFeedback: "Counting one misses its partner." }],
        reasks: [{ ...reask, correct: true }],
      });
      expect(await call("record_quiz_result", submission)).toEqual(attempt);
      expect((await call("get_progress")).recentQuizAttempts[0]).toMatchObject({
        id: attempt.id,
        reasks: attempt.reasks,
      });
    });

    test("get_progress scopes current Exercise groups, Quiz mistakes and Next Step to one learner and Track", async () => {
      const { owner, author, reader, learner, block, target, fake, ref, topicId } =
        await learnerExercise();
      const track = (await owner.getTrack(ref.trackId))!;
      const lessonId = block.lessonId;
      await finishOnboarding(learner.user.id);
      const legacy = {
        type: "exercise",
        prompt: "Describe the input.",
        solution: "private-solution",
      } as const;
      const quiz = {
        type: "quiz",
        id: "count",
        questions: [
          {
            prompt: "How many operands?",
            options: [{ text: "One" }, { text: "Two" }],
            correctIndex: 1,
          },
          {
            prompt: "What is the result?",
            options: [{ text: "Three" }, { text: "Four" }],
            correctIndex: 0,
          },
        ],
      } as const;
      const blocks = [
        exerciseV2,
        ...["again", "pending", "untouched"].map((id) => ({ ...legacy, id })),
      ];
      await author.seedBlocks(lessonId, [...blocks, quiz]);
      const name = "get_progress";
      const summary = () => learner.call(name, { track: track.slug });
      expect(
        await learner.client.callTool({
          name,
          arguments: { track: track.id, userId: author.user.id },
        }),
      ).toMatchObject({ isError: true });
      await reader.markLessonRead(lessonId);
      await reader.recordQuizAttempt(lessonId, "count", [{ choice: 0 }, { unknown: true }], "ui");
      await reader.saveExerciseAttempt(lessonId, "pending", "My answer");
      const failed = await reader.saveExerciseAttempt(lessonId, "again", "Not sure");
      await reader.assessExerciseAttempt(lessonId, "again", failed!.id, "not-yet");
      fake.replies.push(incrementReport(true));
      await learner.call("submit_exercise_attempt", {
        ...target,
        files: { "inc.js": "export const inc = n => n+1" },
      });
      const report = await summary();
      expectLearnerResult(report);
      expect(JSON.stringify(report)).not.toContain("private-");
      expect(report).toEqual(await learner.call(name, { track: track.id }));
      expect(report).toMatchObject({
        perTrack: [{ trackId: track.id, completed: 1, total: 1, readCount: 1, lessonCount: 1 }],
        perTopic: [{ topicId, level: 1, readCount: 1, lessonCount: 1 }],
        quizMistakes: [
          { lessonId, blockId: "count", questionIndex: 0, chosen: "One" },
          { questionIndex: 1, unknown: true },
        ],
        exercises: {
          solved: [{ ...block }],
          attempted: [{ blockId: "again" }, { blockId: "pending" }],
          notStarted: [{ blockId: "untouched" }],
        },
        dueReviews: [{ title: "Output" }],
        nextStep: { kind: "review", topicId: report.dueReviews[0].topicId },
      });
      expect(await author.call(name, { track: track.id })).toMatchObject({
        perTrack: [{ readCount: 0 }],
        quizMistakes: [],
        dueReviews: [],
        exercises: { solved: [], attempted: [], notStarted: expect.any(Array) },
      });
      await reader.recordQuizAttempt(lessonId, "count", [{ choice: 1 }, { choice: 0 }], "ui");
      expect((await summary()).quizMistakes).toEqual([]);
      await reader.recordQuizAttempt(lessonId, "count", [{ choice: 0 }, { choice: 1 }], "ui");
      await owner.updateLesson(lessonId, {
        blocks: [
          ...blocks.map((b) => ({ ...b, title: "Revised" })),
          {
            ...quiz,
            questions: [{ ...quiz.questions[0], prompt: "How many values?" }, quiz.questions[1]],
          },
        ],
      });
      const changed = await summary();
      expect(changed.quizMistakes).toEqual([]);
      expect(changed.exercises.notStarted).toHaveLength(4);
      await reader.leaveTrack(track.id);
      for (const key of [track.slug, track.id, randomUUID()])
        expect(await learner.call(name, { track: key }, true)).toEqual({ error: "Not found" });
    });

    test("only the learner can assess their Exercise Attempts and Mastery stays unchanged in an Enrollment", async () => {
      const { db } = environment();
      const author = await connect();
      const learner = await connect();
      const data = forUser(db, author.user.id);
      const track = await data.createTrack({ title: "Events", slug: fixtureIdentity("events") });
      const topic = await data.upsertTopic({ slug: "events", title: "Events" });
      await data.attachTopics(track.id, [topic.slug]);
      const lesson = await seedExerciseLesson(db, data, {
        topicId: topic.id,
        title: "Order",
        blocks: [
          { type: "exercise", id: "first", prompt: "What runs first?", solution: "Sync code" },
        ],
      });
      await data.setTrackVisibility(track.id, "public", true);
      await forUser(db, learner.user.id).enrollTrack((await data.getPublicHandle())!, track.slug);
      const ref = { lessonId: lesson.id, blockId: "first" };
      await learner.call("mark_lesson_read", { lessonId: lesson.id });
      const { tools } = await learner.client.listTools();
      const schema = (name: string) => tools.find((tool) => tool.name === name)!.inputSchema;
      expect(schema("submit_exercise_attempt").properties?.submissionId).toMatchObject({
        format: "uuid",
      });
      expect(schema("assess_exercise_attempt").properties).toMatchObject({
        assessmentMethod: { enum: ["self", "agent_review"] },
        feedback: { maxLength: 5000 },
        evidence: { maxLength: 5000 },
      });
      const submission = { ...ref, answer: "Sync code", submissionId: randomUUID() };
      const attempt = await learner.call("submit_exercise_attempt", submission);
      expect(attempt.versionStatus).toBe("current");
      expect(await learner.call("submit_exercise_attempt", submission)).toEqual(attempt);
      expect(
        await learner.call("submit_exercise_attempt", { ...submission, blockId: "other" }, true),
      ).toEqual({ error: "submissionId already used for a different Lesson or Block." });
      const assessment = { ...ref, attemptId: attempt.id, assessment: "got-it" };
      for (const claim of [{ assessmentMethod: "test_execution" }, { serverVerified: true }]) {
        const result = await learner.client.callTool({
          name: "assess_exercise_attempt",
          arguments: { ...assessment, ...claim },
        });
        expect(result).toMatchObject({ isError: true });
      }
      expect(await author.call("assess_exercise_attempt", assessment, true)).toEqual({
        error: "Not found",
      });
      expect(
        await learner.call(
          "assess_exercise_attempt",
          { ...assessment, attemptId: randomUUID() },
          true,
        ),
      ).toEqual({ error: "Not found" });
      expect((await learner.call("get_progress")).recentExerciseAttempts).toEqual([attempt]);
      const reviewNote = "Explain why this runs synchronously.";
      await learner.call("assess_exercise_attempt", { ...ref, attemptId: attempt.id, reviewNote });
      expect(await learner.call("submit_exercise_attempt", submission)).toEqual(attempt);
      await data.updateLesson(lesson.id, {
        blocks: [{ ...lesson.blocks[0]!, prompt: "What runs last?" }],
      });
      const details = {
        feedback: "You identified the synchronous step.",
        assessmentMethod: "agent_review",
        evidence: "Named the step before the callback.",
      };
      for (const value of ["not-yet", "partly", "got-it"]) {
        const result = await learner.call("assess_exercise_attempt", {
          id: lesson.id,
          blockId: ref.blockId,
          attemptId: attempt.id,
          assessment: value,
          ...details,
        });
        expect(result).toMatchObject({
          attempt: {
            id: attempt.id,
            assessment: value,
            ...details,
            assessedAt: expect.any(String),
            exerciseHash: attempt.exerciseHash,
            versionStatus: "outdated",
          },
          mastery: 1,
        });
        expect((await learner.call("get_progress")).recentExerciseAttempts).toEqual([
          result.attempt,
        ]);
      }
      const lookup = { attemptId: attempt.id };
      expect(await learner.call("get_exercise_attempt", lookup)).toMatchObject({
        reviewNote,
        feedback: details.feedback,
        assessment: "got-it",
        versionStatus: "outdated",
      });
      expect(
        await learner.call("assess_exercise_attempt", { ...ref, ...lookup, reviewNote: " " }),
      ).toEqual({ ...lookup, reviewNote: null });
      expect((await learner.call("get_topic", { slug: topic.slug })).mastery.level).toBe(1);
      expect(await learner.call("get_progress")).toMatchObject({
        perTrack: [{ completed: 1 }],
        perTopic: expect.arrayContaining([
          expect.objectContaining({ topicId: topic.id, level: 1 }),
        ]),
      });
      expect((await author.call("get_progress")).recentExerciseAttempts).toEqual([]);
      const own = await author.call("submit_exercise_attempt", {
        ...submission,
        answer: "My answer",
      });
      expect(own.id).not.toBe(attempt.id);
      expect(own.answer).toBe("My answer");
    });

    test("an Owner changes one Block while the others, read time and Quiz id stay put", async () => {
      const { call } = await connect();
      const other = await connect();
      await call("upsert_topics", { topics: [{ slug: "loops", title: "Loops" }] });
      const code = { id: "sample", type: "code", language: "js", code: "1" };
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 }],
      };
      const lesson = await call("create_lesson", {
        topic: "loops",
        title: "Turns",
        includeBlocks: true,
        blocks: [{ type: "theory", markdown: "Hello" }, code, quiz],
      });
      const introId = lesson.blocks[0].id as string;
      expect(introId).toMatch(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
      expect(lesson.blocks[1]).toEqual(code);
      expect(lesson.blocks[2]).toEqual(quiz);
      const read = await call("mark_lesson_read", { lessonId: lesson.id });
      await call("record_quiz_result", { lessonId: lesson.id, blockId: "q", answers: [1] });
      const gap = await call("record_quiz_result", {
        lessonId: lesson.id,
        blockId: "q",
        answers: [{ unknown: true }],
      });
      expect(gap).toMatchObject({
        answers: [null],
        questionResults: [{ unknown: true, correct: null }],
      });
      const guess = await call("record_quiz_result", {
        lessonId: lesson.id,
        blockId: "q",
        answers: [{ choice: 0, confidence: "sure" }],
      });
      expect(guess).toMatchObject({
        answers: [0],
        questionResults: [{ unknown: false, correct: false, confidence: "sure" }],
      });
      expect((await call("get_progress")).recentQuizAttempts.slice(0, 2)).toMatchObject([
        { id: guess.id, questionResults: guess.questionResults },
        { id: gap.id, answers: [null], questionResults: gap.questionResults },
      ]);
      const fixed = { type: "theory", markdown: "Hello, fixed." };
      const updated = await call("update_lesson_block", {
        lessonId: lesson.id,
        blockId: introId,
        block: fixed,
      });
      expect(updated.blocks[0]).toEqual({ ...fixed, id: introId });
      expect(updated.blocks[1]).toEqual(code);
      expect(updated.blocks[2]).toEqual(quiz);
      const inserted = await call("insert_lesson_block", {
        lessonId: lesson.id,
        afterBlockId: "sample",
        block: { type: "callout", id: "note", variant: "tip", markdown: "One pass." },
      });
      expect(inserted.blocks.map((block: { id: string }) => block.id)).toEqual([
        introId,
        "sample",
        "note",
        "q",
      ]);
      expect(inserted.blocks[1]).toEqual(code);
      expect(inserted.blocks[3]).toEqual(quiz);
      const atStart = await call("insert_lesson_block", {
        id: lesson.id,
        block: { type: "theory", markdown: "First." },
      });
      const startId = atStart.blocks[0].id as string;
      expect(atStart.blocks.slice(1).map((block: { id: string }) => block.id)).toEqual([
        introId,
        "sample",
        "note",
        "q",
      ]);
      const moved = await call("move_lesson_block", { lessonId: lesson.id, blockId: "q" });
      expect(moved.blocks.map((block: { id: string }) => block.id)).toEqual([
        "q",
        startId,
        introId,
        "sample",
        "note",
      ]);
      expect(moved.blocks[0]).toEqual(quiz);
      const shifted = await call("move_lesson_block", {
        lessonId: lesson.id,
        blockId: introId,
        afterBlockId: "note",
      });
      expect(shifted.blocks.map((block: { id: string }) => block.id)).toEqual([
        "q",
        startId,
        "sample",
        "note",
        introId,
      ]);
      expect(
        await call("move_lesson_block", {
          lessonId: lesson.id,
          blockId: "q",
          afterBlockId: "q",
        }),
      ).toMatchObject({ blocks: shifted.blocks });
      const deleted = await call("delete_lesson_block", { lessonId: lesson.id, blockId: "note" });
      expect(deleted.blocks.map((block: { id: string }) => block.id)).toEqual([
        "q",
        startId,
        "sample",
        introId,
      ]);
      expect(deleted.blocks[2]).toEqual(code);
      expect(deleted.blocks[3]).toEqual({ ...fixed, id: introId });
      expect(await call("mark_lesson_read", { lessonId: lesson.id })).toMatchObject({
        id: read.id,
      });
      expect(
        await call("record_quiz_result", { lessonId: lesson.id, blockId: "q", answers: [0] }),
      ).toMatchObject({ blockId: "q", total: 1 });
      expect((await call("get_lesson", { id: lesson.id })).blocks).toEqual(deleted.blocks);
      for (const [tool, args] of [
        ["update_lesson_block", { lessonId: lesson.id, blockId: introId, block: fixed }],
        ["insert_lesson_block", { lessonId: lesson.id, block: { type: "theory", markdown: "No" } }],
        ["delete_lesson_block", { lessonId: lesson.id, blockId: introId }],
        ["move_lesson_block", { lessonId: lesson.id, blockId: "q" }],
      ] as const)
        expect(await other.call(tool, args, true)).toEqual({ error: "Not found" });
      expect((await call("get_lesson", { id: lesson.id })).blocks).toEqual(deleted.blocks);
      expect(
        await call(
          "update_lesson_block",
          { lessonId: lesson.id, blockId: introId, block: { ...fixed, id: "other" } },
          true,
        ),
      ).toEqual({
        error: `Block id "other" does not match blockId "${introId}". Block ids are immutable on update.`,
      });
      expect(
        await call("delete_lesson_block", { lessonId: lesson.id, blockId: "missing" }, true),
      ).toEqual({ error: "Not found" });
      const replaced = await call("update_lesson", {
        lessonId: lesson.id,
        blocks: [{ type: "theory", markdown: "Fresh" }, quiz],
      });
      expect(replaced.blocks[1]).toEqual(quiz);
      expect(replaced.blocks[0].id).not.toBe(introId);
      expect(replaced.blocks[0].id).toMatch(/^[0-9a-f-]{36}$/);
    });

    test("records an answer for each question in a ten-question Quiz", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "tasks", title: "Tasks" }] });
      const questions = Array.from({ length: 10 }, (_, i) => ({
        prompt: `Pick the correct answer to question ${i + 1}`,
        options: [{ text: "A" }, { text: "B" }],
        correctIndex: i % 2,
      }));
      const lesson = await call("create_lesson", {
        topic: "tasks",
        title: "Practice",
        blocks: [{ type: "quiz", id: "q", questions }],
      });
      expect(
        await call("record_quiz_result", {
          id: lesson.id,
          blockId: "q",
          answers: questions.map((q) => q.correctIndex),
        }),
      ).toMatchObject({ correct: 10, total: 10 });
    });

    test("Track and Topic tools author, translate and read structured pedagogy within the Owner’s catalog", async () => {
      const { call } = await connect();
      const other = await connect();
      const audience = "For walkers who read maps and are new to contours.";
      const objectives = ["Locate contours", "Read elevation", "Compare slopes"];
      const track = await call("create_track", {
        title: "Elevation",
        description: "Read a map.",
        language: "en",
        audience,
      });
      const { contours: id } = await call("upsert_topics", {
        topics: [
          {
            slug: "contours",
            title: "Contours",
            summary: "Read elevation from lines.",
            objectives,
          },
        ],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["contours"] });
      await call("create_lesson", {
        topic: "contours",
        title: "Read a line",
        blocks: [{ type: "theory", markdown: "Follow the contour." }],
      });
      const ref = { trackId: track.id };
      expect(await call("get_track", { id: track.id })).toMatchObject({ audience });
      expect(await call("list_tracks")).toMatchObject([{ audience }]);
      expect(await call("get_topic", { id })).toMatchObject({ topic: { objectives } });
      expect(await call("list_topics")).toMatchObject([{ objectives }]);
      expect(await call("get_track_graph", ref)).toMatchObject({
        track: { audience },
        topics: [{ objectives }],
      });
      expect(await call("get_track_content", ref)).toMatchObject({
        audience,
        topics: [{ objectives }],
      });
      expect(await call("get_track_content", { ...ref, format: "markdown" })).toMatchObject({
        markdown: "# Elevation\n\nRead a map.\n\n" + audience,
        topics: [
          {
            markdown:
              "## Contours\n\nRead elevation from lines.\n\n- Locate contours\n- Read elevation\n- Compare slopes",
          },
        ],
      });
      await call("update_track", {
        id: track.id,
        translation: { language: "ru", audience: "Для туристов." },
      });
      await call("update_topic", { id, language: "ru", objectives: ["Определить высоту"] });
      expect(await call("get_track", { id: track.id, language: "ru" })).toMatchObject({
        audience: "Для туристов.",
      });
      expect(await call("get_topic", { id, language: "ru" })).toMatchObject({
        topic: { objectives: ["Определить высоту"] },
      });
      await call("update_track", { id: track.id, audience: "" });
      await call("update_topic", { id, objectives: [] });
      expect((await call("check_track", ref)).issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: "track_audience_missing", severity: "warning" }),
          expect.objectContaining({ code: "topic_objectives_missing", topicId: id }),
        ]),
      );
      for (const [tool, args] of [
        ["get_track", { id: track.id }],
        ["get_topic", { id }],
        ["get_track_content", ref],
        ["get_track_graph", ref],
      ] as const)
        expect(await other.call(tool, args, true)).toEqual({ error: "Not found" });
      expect(await other.call("list_tracks")).toEqual([]);
      expect(await other.call("list_topics")).toEqual([]);
    });

    test("a mixed Topic upsert preserves omitted summaries and objectives and clears only explicit values", async () => {
      const { call } = await connect();
      const original = ["keep", "clear", "empty"].map((slug) => ({
        slug,
        title: slug,
        summary: "Prior",
        objectives: ["Keep this outcome"],
      }));
      await call("upsert_topics", { topics: original });
      await call("upsert_topics", {
        topics: [
          { slug: "keep", title: "Renamed" },
          { slug: "clear", title: "Clear", summary: null, objectives: [] },
          { slug: "empty", title: "Empty", summary: "" },
          { slug: "new", title: "New" },
        ],
      });
      expect(await call("list_topics")).toMatchObject([
        { slug: "clear", summary: null, objectives: [] },
        { slug: "empty", summary: "", objectives: ["Keep this outcome"] },
        { slug: "keep", title: "Renamed", summary: "Prior", objectives: ["Keep this outcome"] },
        { slug: "new", summary: null, objectives: [] },
      ]);
    });

    test("the Profile remembers the learner's language independently of their login", async () => {
      const { call, user } = await connect();
      expect(await call("get_profile")).toMatchObject({
        login: user.login,
        preferredLanguage: null,
      });
      await call("update_profile", { preferredLanguage: "ru" });
      await call("update_profile", { notes: "Keep the language" });
      expect(await call("get_profile")).toMatchObject({ preferredLanguage: "ru" });
      expect(await call("update_profile", { preferredLanguage: null })).toMatchObject({
        preferredLanguage: null,
      });
    });

    test("installable skills name available MCP Tools and registered Track check issues", async () => {
      const { client } = await connect();
      const tools = (await client.listTools()).tools.map((tool) => tool.name);
      const names = [
        ...tools,
        ...trackCheckIssueCodes,
        "exercise_starter_passes_all_checks",
        "exercise_solution_fails_checks",
        "exercise_example_mismatch",
        "exercise_not_verified",
        "incomplete_report",
        "runner_rate_limited",
        "runner_busy",
        ...ExerciseAssessmentMethod.options,
        "not_verified",
        "track_text",
        "track_flow",
        "topic_summary",
        "topic_flow",
        "lesson_summary",
        "lesson_flow",
        "lesson_term",
      ];
      const skills = "packages/skills/skills";
      for (const folder of await readdir(skills)) {
        const skill = await readFile(join(skills, folder, "SKILL.md"), "utf8");
        const references = skill.match(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g) ?? [];
        expect(references).toContain("get_guide");
        for (const reference of references) expect(names, folder).toContain(reference);
      }
    });

    test("read_guide lists every chapter and reference for either Owner", async () => {
      const { client, call } = await connect();
      const other = await connect();
      await finishOnboarding(other.user.id);
      const catalog = await call("read_guide");
      const { resources } = await client.listResources();
      expect(catalog).toHaveLength(resources.length);
      for (const { name: id, title, uri } of resources) {
        const [chapter, reference] = id.split("/");
        expect(catalog).toContainEqual({
          name: reference ?? chapter,
          uri,
          title,
          kind: reference ? "reference" : "chapter",
        });
      }
      expect(await other.call("read_guide")).toEqual(catalog);
    });

    test("read_guide resolves guide names, section ids and URIs to the resource Markdown", async () => {
      const { client, call } = await connect();
      const other = await connect();
      for (const [name, id, kind] of [
        ["lessons-and-blocks", "lessons-and-blocks", "chapter"],
        ["editorial-standard", "references/editorial-standard", "reference"],
        ["stream-roles-beginner", "references/stream-roles-beginner", "reference"],
        ["reference-topic", "references/reference-topic", "reference"],
      ] as const) {
        const uri = "startodel://guide/" + id;
        const [resource] = (await client.readResource({ uri })).contents;
        if (!resource || !("text" in resource)) throw new Error("Expected Markdown for " + uri);
        for (const alias of new Set([name, id, uri])) {
          expect(await call("read_guide", { name: alias })).toEqual({
            name,
            uri,
            kind,
            title: expect.any(String),
            body: resource.text,
          });
        }
        expect((await other.call("read_guide", { name })).body).toBe(resource.text);
      }
    });

    test("read_guide reports an unknown name with the available short names", async () => {
      const { call } = await connect();
      const catalog = await call("read_guide");
      const { error } = await call("read_guide", { name: "missing" }, true);
      expect(error).toContain('Unknown guide name "missing"');
      for (const { name } of catalog) expect(error).toContain(name);
    });

    test("get_guide returns the same contractVersion across MCP server builds", async () => {
      const { client, call } = await connect();
      const other = await connect();
      const { contractVersion } = await call("get_guide");
      expect(contractVersion).toMatch(/^[a-f0-9]{12}$/);
      expect((await other.call("get_guide")).contractVersion).toBe(contractVersion);
      const { tools } = await client.listTools();
      const catalog = Object.fromEntries(
        tools.map(({ name, ...definition }) => [name, definition]),
      );
      expect(contractVersion).toBe(deriveContractVersion(catalog, sections));
    });

    test("only Tools that read guidance or learning data advertise readOnlyHint", async () => {
      const { client } = await connect();
      const { tools } = await client.listTools();
      expect(
        tools
          .filter((tool) => tool.annotations?.readOnlyHint)
          .map((tool) => tool.name)
          .sort(),
      ).toEqual([
        "check_track",
        "draft_exercise_migration",
        "get_exercise_attempt",
        "get_grill",
        "get_grill_candidates",
        "get_guide",
        "get_lesson",
        "get_next_exercise_hint",
        "get_profile",
        "get_progress",
        "get_topic",
        "get_track",
        "get_track_analytics",
        "get_track_audit",
        "get_track_content",
        "get_track_exercise",
        "get_track_graph",
        "get_translation_status",
        "list_audit_runs",
        "list_due_reviews",
        "list_exercise_attempts",
        "list_flags",
        "list_grills",
        "list_invite_codes",
        "list_lessons",
        "list_topics",
        "list_track_exercises",
        "list_tracks",
        "read_guide",
        "read_track_exercise",
        "request_track_reset",
        "search_track_content",
        "validate_exercise",
      ]);
    });

    test("Lesson writing Tools give the call-time contract and link to detailed authoring rules", async () => {
      const { client } = await connect();
      const { tools } = await client.listTools();
      const uri = "startodel://guide/lessons-and-blocks";
      const content = (await client.readResource({ uri })).contents[0];
      if (!content || !("text" in content)) throw new Error("Expected Lesson guide");
      for (const name of ["create_lesson", "update_lesson"]) {
        const description = tools.find((tool) => tool.name === name)?.description;
        expect(description, name).toContain(uri);
        expect(description, name).toContain("read_guide with name editorial-standard");
        expect(description, name).toMatch(
          /previous Lesson.*smallest example.*unscored prediction.*Code Notes.*Theory.*mental model.*terms/i,
        );
        expect(description, name).toMatch(
          /starterCode.*Code Block directly above.*after the prediction/i,
        );
        expect(description, name).toMatch(
          /2 to 4 Quiz questions.*practical tip.*three checkable statements.*next Lesson/i,
        );
        expect(description, name).toMatch(
          /one line.*inline code, bold or italic.*questions\[i\].code/,
        );
        expect(description, name).toMatch(
          /wrong choice in its feedback.*right answer.*explanation.*authored order.*Re-ask/,
        );
        expect(description, name).toMatch(
          /5–10 minutes.*12 Blocks, 6000 text characters, 6000 code characters and 3 Code Blocks/,
        );
      }
      expect(tools.find((tool) => tool.name === "create_lesson")?.description).toMatch(
        /afterLessonId.*null to append.*move_lesson/,
      );
      expect(tools.find((tool) => tool.name === "update_lesson")?.description).toMatch(
        /expectedRevision.*dryRun.*replaces that list.*retain existing ids/,
      );
      for (const rule of [
        /up to 200 ordered Blocks per Lesson/,
        /size warning does not block the save/,
        /one-line stubs/,
        /Explain every unfamiliar operation and connect it to its effect/,
        /confident learners.*colleague at a whiteboard/i,
        /Keep all citations and background reading in Track Sources/,
        /sticky Lesson contents sidebar.*major Theory and Callout Blocks.*filename/i,
        /optional and accept up to 120 characters/,
        /Quiz.*question count and ignores/i,
      ])
        expect(content.text).toMatch(rule);
      for (const name of ["create_track", "update_track"]) {
        expect(tools.find((tool) => tool.name === name)?.description).toMatch(
          /outcome sentences.*blank line.*Markdown list.*audience as one plain-text line/i,
        );
      }
    });

    test("guide resources, questionnaire, graph, Lessons, assessment and Leitner review form a complete learning loop", async () => {
      const { client, call, user } = await connect();
      expect(client.getInstructions()).toContain("get_guide");
      const { resources } = await client.listResources();
      const guideIds = [
        "index",
        "platform",
        "first-steps",
        "user-workflow",
        "agent-workflow",
        "build-track-technology",
        "build-track-from-repo",
        "lessons-and-blocks",
        "grill-session",
        "review-loop",
        "rules",
        "content-audit",
        "references/browser-tasks",
        "references/array-reduce-beginner",
        "references/editorial-standard",
        "references/exercise-quality",
        "references/legacy-exercise-migration",
        "references/level-pair",
        "references/python",
        "references/reference-topic",
        "references/roadmap-skeleton",
        "references/stream-roles-beginner",
        "references/worker-threads",
      ];
      expect(resources.map((r) => r.uri).sort()).toEqual(
        guideIds.map((id) => "startodel://guide/" + id).sort(),
      );
      const documents = await Promise.all(
        resources.map(async (r) => {
          const { contents } = await client.readResource({ uri: r.uri });
          const content = contents[0];
          if (!content || !("text" in content)) throw new Error("Expected Markdown resource");
          return content.text;
        }),
      );
      const toolNames = (await client.listTools()).tools.map((tool) => tool.name);
      for (const name of toolNames) expect(documents.join("\n")).toContain("`" + name + "`");
      const lessonGuide =
        documents[resources.findIndex((r) => r.uri === "startodel://guide/lessons-and-blocks")];
      for (const id of guideIds.filter((id) => id.startsWith("references/"))) {
        expect(lessonGuide).toContain(`](startodel://guide/${id})`);
      }
      const python =
        documents[resources.findIndex((r) => r.uri === "startodel://guide/references/python")];
      const examples = [...python.matchAll(/```json\n([\s\S]+?)\n```/g)].map((match) =>
        JSON.parse(match[1]),
      );
      expect(BlockInput.parse(examples[0])).toMatchObject({
        type: "code",
        runtime: "python-3.15",
        runnable: true,
      });
      expect(TrackExerciseInput.shape.body.parse(examples[1])).toMatchObject({
        type: "exercise",
        runtime: "python-3.15",
        command: "test",
      });
      const example =
        documents[
          resources.findIndex((r) => r.uri === "startodel://guide/references/browser-tasks")
        ];
      const blocks = JSON.parse(/```json\n([\s\S]+?)\n```/.exec(example)![1]);
      expect(blocks.map((b: { type: string }) => b.type)).toEqual([
        "theory",
        "code",
        "theory",
        "callout",
        "link",
        "video",
        "quiz",
        "quiz",
        "callout",
        "theory",
      ]);
      expect(blocks[0].markdown).not.toMatch(/predict|which.*first|\?/i);
      expect(blocks[1]).toMatchObject({
        runnable: true,
        runtime: "node-26",
        prediction: expect.stringMatching(/order.*timer.*sync/),
      });
      expect(blocks[1].explanation).not.toMatch(/run locally|save to a file/i);
      expect(blocks.at(-2).variant).toBe("tip");
      expect(blocks[1].title).toMatch(/\.js$/);
      expect(blocks[1].notes[2]).toMatchObject({
        line: 5,
        text: expect.stringContaining("`sync` first"),
      });
      expect(blocks[2].markdown).toContain("**task**");
      expect(blocks[3]).toMatchObject({ id: "latency", variant: "production" });
      expect(blocks[3].markdown).toMatch(/Performance panel/);
      expect(blocks[3].markdown).not.toMatch(/which message|pick an order|predict/i);
      expect(blocks.at(-1).markdown.match(/^- /gm)).toHaveLength(3);
      for (const block of blocks.filter((b: { type: string }) => b.type !== "quiz")) {
        expect(block.title).toMatch(/\S/);
        expect(block.title.length).toBeLessThanOrEqual(120);
      }
      async function step(id: string) {
        const guide = await call("get_guide");
        expect(guide.nextSteps[0]).toMatchObject({
          id,
          title: expect.any(String),
          why: expect.any(String),
          tools: expect.arrayContaining([expect.any(String)]),
        });
        for (const name of guide.nextSteps[0].tools) expect(toolNames).toContain(name);
        expect(guide.guideSections[0].id).toBe(id);
        expect(guide.guideSections.at(-1).id).toBe("rules");
        for (const section of guide.guideSections) {
          expect(section.body).toBe(documents[resources.findIndex((r) => r.uri === section.uri)]);
        }
        return guide;
      }
      await step("build-track-technology");
      await call("update_profile", {
        stack: ["TypeScript"],
        yearsOfExperience: 0,
        experience: "junior",
      });
      await step("build-track-technology");
      expect(
        await call("update_profile", {
          goals: ["Explain timers"],
          notes: "Short sessions",
        }),
      ).toMatchObject({ stack: ["TypeScript"], onboardedAt: null });
      expect(await call("update_profile", { markOnboarded: true })).toMatchObject({
        onboardedAt: null,
      });
      await finishOnboarding(user.id);
      expect(await call("update_profile", { markOnboarded: true })).toMatchObject({
        onboardedAt: expect.any(String),
      });
      await step("build-track-technology");
      const sources = {
        repo: "https://github.com/nodejs/node",
        docs: ["https://nodejs.org/api/timers.html"],
      };
      const { authoring, ...track } = await call("create_track", {
        title: "Runtime",
        description: "Trace callbacks",
        sources,
      });
      const trackId = track.id;
      const { publicOrigin } = environment();
      expect(track.url).toBe(publicOrigin + "/tracks/runtime");
      expect(track).not.toHaveProperty("publicUrl");
      expect(authoring.track).toEqual({ id: trackId, slug: track.slug });
      expect(await call("get_track", { slug: track.slug })).toEqual(track);
      expect(await call("update_track", { id: trackId, description: "Trace tasks" })).toMatchObject(
        { sources, title: "Runtime" },
      );
      const ids = await call("upsert_topics", {
        topics: [
          { slug: "js/tasks", title: "Tasks" },
          { slug: "js/timers", title: "Timers" },
          { slug: "system", title: "Event sources" },
        ],
      });
      expect(await call("list_topics", { prefix: "js/" })).toMatchObject([
        { slug: "js/tasks", level: 0, url: publicOrigin + "/topics/" + ids["js/tasks"] },
        { slug: "js/timers", level: 0, lessonCount: 0 },
      ]);
      const edges = [
        { from: "js/tasks", to: "js/timers" },
        { from: "system", to: "js/tasks" },
      ];
      await call("add_edges", { edges });
      const members = { trackId, slugs: ["js/tasks", "js/timers"] };
      expect(await call("attach_topics_to_track", members)).toEqual(
        await call("attach_topics_to_track", members),
      );
      expect(
        (await call("attach_topics_to_track", { trackId, slugs: ["js/tasks"] })).items,
      ).toMatchObject([
        { id: ids["js/tasks"], slug: "js/tasks", title: "Tasks", position: 0 },
        { id: ids["js/timers"], slug: "js/timers", title: "Timers", position: 1 },
      ]);
      expect((await call("get_track_graph", { trackId })).suggestedNextTopics).toEqual([]);
      await call("set_mastery", { topic: "system", level: 2, evidence: "Traced an event source" });
      const lesson = await call("create_lesson", {
        topic: ids["js/tasks"],
        title: "Tasks",
        blocks,
      });
      const lessonId = lesson.id;
      const lessonUrl = publicOrigin + "/lessons/" + lessonId;
      expect(lesson.url).toBe(lessonUrl);
      expect(lesson).not.toHaveProperty("userId");
      expect(await call("update_lesson", { lessonId, summary: "Browser tasks" })).toMatchObject({
        blocks,
      });
      expect(await call("get_lesson", { lessonId })).toMatchObject({ blocks, url: lessonUrl });
      // A replacement drops omitted Blocks while keeping the Quiz IDs for subsequent attempts.
      const replacement = blocks.slice(1);
      expect(await call("update_lesson", { lessonId, blocks: replacement })).toMatchObject({
        blocks: replacement,
        summary: "Browser tasks",
      });
      expect((await call("get_lesson", { lessonId })).blocks).toEqual(replacement);
      expect(await call("list_lessons", { topic: "js/tasks" })).toMatchObject([
        { id: lessonId, url: lessonUrl, readAt: null },
      ]);
      expect(await call("mark_lesson_read", { lessonId })).toMatchObject({ mastery: 1 });
      expect((await step("review-loop")).state.dueReviews).toBe(1);
      expect(await call("list_due_reviews")).toMatchObject([{ topicId: ids["js/tasks"], box: 0 }]);
      await call("record_review_result", { topic: "js/tasks", verdict: "partial" });
      const graph = await call("get_track_graph", { trackId });
      expect(graph).toMatchObject({
        topics: [
          {
            slug: "js/tasks",
            url: publicOrigin + "/topics/" + ids["js/tasks"],
            lessonCount: 1,
            readCount: 1,
            level: 1,
          },
          { slug: "js/timers", lessonCount: 0, readCount: 0 },
        ],
        edges: [
          {
            fromTopicId: ids["js/tasks"],
            toTopicId: ids["js/timers"],
            fromSlug: "js/tasks",
            toSlug: "js/timers",
            fromTitle: "Tasks",
            toTitle: "Timers",
          },
        ],
        nextAction: { kind: "awaiting_author" },
        suggestedNextTopics: [{ slug: "js/timers" }],
      });
      expect(await call("get_topic", { id: ids["js/tasks"] })).toMatchObject({
        topic: { url: publicOrigin + "/topics/" + ids["js/tasks"] },
        mastery: { level: 1 },
        lessons: [{ id: lessonId, url: lessonUrl }],
        prerequisites: [{ slug: "system" }],
        dependents: [{ slug: "js/timers" }],
      });
      const nextLesson = await call("create_lesson", {
        topic: "js/timers",
        title: "Timers",
        blocks: [],
      });
      expect((await step("agent-workflow")).nextSteps[0]).toMatchObject({
        topicId: ids["js/timers"],
        lessonId: nextLesson.id,
        tools: expect.arrayContaining([
          "read_track_exercise",
          "list_exercise_attempts",
          "get_exercise_attempt",
          "get_next_exercise_hint",
          "reveal_exercise_solution",
          "submit_exercise_attempt",
          "assess_exercise_attempt",
        ]),
      });
      const reason = (await step("agent-workflow")).nextSteps[0].why;
      expect(reason).toContain("Timers (js/timers)");
      await call("update_profile", { preferredLanguage: "ru" });
      expect((await step("agent-workflow")).nextSteps[0].why).toContain(
        "Можно изучать: Timers (js/timers)",
      );
      await call("update_profile", { preferredLanguage: "en" });
      expect(
        await call("record_quiz_result", { lessonId, blockId: "prediction", answers: [1, 0] }),
      ).toMatchObject({ correct: 2, total: 2, source: "mcp", mastery: 1 });
      expect(
        await call("record_quiz_result", { lessonId, blockId: "timers", answers: [1, 0] }),
      ).toMatchObject({ correct: 2, total: 2, source: "mcp", mastery: 2 });
      expect(await call("get_progress")).toMatchObject({
        masteryDistribution: [1, 0, 2, 0, 0],
        perTrack: [{ trackId, completed: 1, total: 2 }],
        recentQuizAttempts: [
          { lessonId, blockId: "timers" },
          { lessonId, blockId: "prediction" },
        ],
        dueReviewsCount: 0,
        openGrills: [],
      });
      const { session, candidates } = await call("start_grill", {
        trackId,
        title: "Explain timers",
      });
      const sessionId = session.id;
      const grillUrl = publicOrigin + "/grills/" + sessionId;
      expect(session.url).toBe(grillUrl);
      expect(await call("list_grills")).toMatchObject([{ url: grillUrl }]);
      expect(session.targetSize).toBe(15);
      expect(candidates).toEqual(await call("get_grill_candidates", { trackId }));
      expect(candidates.map((c: { slug: string }) => c.slug)).toEqual(["js/timers", "js/tasks"]);
      const [question] = await call("add_grill_questions", {
        sessionId,
        questions: [{ prompt: "Can a timer interrupt a task?", topic: "js/timers" }],
      });
      const questionId = question.id;
      expect((await step("grill-session")).nextSteps[0].why).toContain("1 unanswered");
      expect(await call("submit_grill_answer", { questionId, answer: "Yes" })).toMatchObject({
        answerSource: "mcp",
      });
      expect((await step("grill-session")).nextSteps[0].why).toContain("1 answered and awaiting");
      await call("judge_grill_answer", {
        questionId,
        verdict: "weak",
        feedback: "Trace the synchronous task.",
      });
      expect(await call("get_grill", { sessionId })).toMatchObject({
        url: grillUrl,
        questions: [
          {
            id: questionId,
            answer: "Yes",
            verdict: "weak",
            feedback: "Trace the synchronous task.",
          },
        ],
      });
      expect(await call("finish_grill", { sessionId })).toMatchObject({
        counts: { weak: 1, partial: 0, strong: 0, unjudged: 0 },
        weakTopics: [ids["js/timers"]],
      });
      expect(await call("list_grills", { status: "open" })).toEqual([]);
      expect(await call("list_due_reviews")).toEqual([]);
      // Advance just this scheduled ReviewItem to its due instant.
      const { rowCount } = await environment().db.$client.query(
        "update review_items set due_at = now() where user_id=$1 and topic_id=$2 and box=0 and last_result='weak' and due_at-last_reviewed_at=interval '1 day'",
        [user.id, ids["js/timers"]],
      );
      expect(rowCount).toBe(1);
      expect(await call("list_due_reviews", { limit: 1 })).toMatchObject([
        { topicId: ids["js/timers"] },
      ]);
      expect((await step("review-loop")).state.dueReviews).toBe(1);
      expect(
        await call("record_review_result", {
          topic: "js/timers",
          verdict: "strong",
          reason: "Traced a callback",
        }),
      ).toMatchObject({ box: 1 });
      await step("agent-workflow");
      await call("remove_edge", edges[0]);
      await call("detach_topic_from_track", { trackId, slug: "js/timers" });
      expect((await call("get_track_graph", { trackId })).topics).toHaveLength(1);
    });

    test("get_guide exposes the learner's teaching context from the Profile", async () => {
      const { call } = await connect();
      expect((await call("get_guide")).learnerContext.levelHint).toBeNull();
      const answers = {
        stack: ["SQL"],
        goals: ["Understand indexes"],
        notes: "Start from scratch",
        experience: "middle",
        yearsOfExperience: 4,
        preferredLanguage: "en",
      };
      await call("update_profile", answers);
      expect((await call("get_guide")).learnerContext).toEqual({
        ...answers,
        levelHint: "intermediate",
      });
    });

    test("authoring hints follow Track membership from the roadmap to the last Lesson", async () => {
      const { call } = await connect();
      const first = await call("create_track", { title: "First" });
      const second = await call("create_track", { title: "Second" });
      const track = { id: first.id, slug: first.slug };
      expect(first.authoring).toMatchObject({ track, emptyTopics: 0, totalTopics: 0, next: [] });
      const topics = [
        { slug: "authoring", title: "Authoring" },
        { slug: "tools", title: "Tools" },
      ];
      const ids = await call("upsert_topics", { topics });
      expect(await call("upsert_topics", { track: first.slug, topics })).toEqual({
        topics: ids,
        authoring: first.authoring,
      });
      const { authoring, items } = await call("attach_topics_to_track", {
        trackId: first.id,
        slugs: topics.map((t) => t.slug),
      });
      expect(items.map((m: { slug: string }) => m.slug)).toEqual(["authoring", "tools"]);
      expect(authoring).toEqual({
        track,
        totalTopics: 2,
        emptyTopics: 2,
        next: topics.map((topic) => ({ ...topic, id: ids[topic.slug] })),
        message: expect.stringMatching(
          /2 of 2 Topics.*create_lesson for authoring.*continue prompt/,
        ),
      });
      await call("attach_topics_to_track", { trackId: second.id, slugs: ["authoring"] });
      const lesson = { topic: "authoring", title: "Write", blocks: [] };
      expect(await call("create_lesson", lesson)).not.toHaveProperty("authoring");
      for (const ref of [first.slug, first.id]) {
        expect((await call("create_lesson", { ...lesson, track: ref })).authoring).toMatchObject({
          track,
          totalTopics: 2,
          emptyTopics: 1,
          next: [{ slug: "tools" }],
        });
      }
      expect(
        await call("create_lesson", { ...lesson, topic: "tools", track: second.id }, true),
      ).toEqual({
        error: "Not found",
      });
      const other = await connect();
      const foreign = await other.call("create_track", { title: "Foreign" });
      expect(
        await call("create_lesson", { ...lesson, topic: "tools", track: foreign.id }, true),
      ).toEqual({ error: "Not found" });
      expect(await call("list_lessons", { topic: "tools" })).toEqual([]);
      const final = await call("create_lesson", { ...lesson, topic: "tools" });
      expect(final.authoring).toEqual({
        track,
        totalTopics: 2,
        emptyTopics: 0,
        next: [],
        message: "Every Topic has Lessons. Run check_track.",
      });
    });

    test("a Track guide separates the next Lesson batch from study, Reviews and GrillSessions", async () => {
      const { call, user } = await connect();
      await finishOnboarding(user.id);
      const old = await call("create_track", { title: "Old" });
      const course = await call("create_track", { title: "New" });
      const ids = await call("upsert_topics", {
        topics: ["old", "planned", "intro", "last", "extra"].map((slug) => ({ slug, title: slug })),
      });
      await call("attach_topics_to_track", { trackId: old.id, slugs: ["old", "extra"] });
      await call("attach_topics_to_track", {
        trackId: course.id,
        slugs: ["intro", "planned", "last"],
      });
      await call("create_lesson", { topic: "old", title: "Earlier", blocks: [] });
      const global = await call("get_guide");
      expect(global.nextSteps[0].why).toBe("Ready to study: old (old)");
      await call("start_grill", { trackId: old.id, title: "Older Grill" });
      await call("start_grill", { title: "General Grill" });
      await call("record_review_result", { topic: "old", verdict: "weak" });
      await environment().db.$client.query(
        "update review_items set due_at=now() where user_id=$1",
        [user.id],
      );

      const scoped = await call("get_guide", { track: course.slug });
      expect(await call("get_guide", { track: course.id })).toEqual(scoped);
      expect(await call("get_guide", { track: course.id, mode: "learn" })).toEqual(scoped);
      expect(scoped.state).toEqual({
        onboarded: true,
        tracks: 1,
        topics: 3,
        dueReviews: 0,
        openGrills: 0,
      });
      expect(scoped.nextSteps[0].why).toMatch(/write Lessons.*now.*intro/i);
      expect(scoped.nextSteps[0].tools).toContain("create_lesson");
      await call("update_profile", { preferredLanguage: "ru" });
      expect((await call("get_guide", { track: course.id })).nextSteps[0].why).toMatch(
        /Напишите уроки.*intro/,
      );
      await call("update_profile", { preferredLanguage: "en" });
      expect(scoped.guideSections.map((s: { id: string }) => s.id)).toContain(
        "build-track-technology",
      );
      expect(scoped.authoring).toMatchObject({
        track: { id: course.id, slug: course.slug },
        emptyTopics: 3,
        totalTopics: 3,
        nextTopics: [{ id: ids.intro }, { id: ids.planned }, { id: ids.last }],
      });
      await call("create_lesson", { topic: "intro", title: "New Lesson", blocks: [] });
      await call("add_edges", { edges: [{ from: "old", to: "intro" }] });
      expect((await call("get_guide", { track: course.id })).nextSteps[0].why).not.toContain(
        "Ready to study",
      );
      await call("set_mastery", { topic: "old", level: 2 });
      const resumed = await call("get_guide", { track: course.id });
      expect(resumed.nextSteps[0].why).toContain("Ready to study: intro (intro)");
      expect(resumed.nextSteps[0].why).toContain("Start with planned.");
      expect(resumed.authoring.nextTopics).toMatchObject([{ id: ids.planned }, { id: ids.last }]);
      for (const topic of ["planned", "last"])
        await call("create_lesson", { topic, title: "Study", blocks: [] });
      expect((await call("get_guide", { track: course.id })).authoring.nextTopics).toEqual([]);
      await call("record_review_result", { topic: "intro", verdict: "weak" });
      await environment().db.$client.query(
        "update review_items set due_at=now() where user_id=$1",
        [user.id],
      );
      expect(await call("get_guide", { track: course.id })).toMatchObject({
        state: { dueReviews: 1 },
        nextSteps: [{ id: "review-loop", topicId: ids.intro }],
      });
      const { session } = await call("start_grill", { trackId: course.id, title: "Course Grill" });
      expect(await call("get_guide", { track: course.id })).toMatchObject({
        state: { openGrills: 1 },
        nextSteps: [{ id: "grill-session", sessionId: session.id }],
      });
    });

    test("get_guide in author mode starts by choosing an owned Track", async () => {
      const { call } = await connect();
      const guide = await call("get_guide", { mode: "author" });
      expect(guide.nextSteps).toMatchObject([
        { tools: ["list_tracks"], why: expect.stringMatching(/own/) },
      ]);
    });

    test("get_guide in author mode defers missing flow audits until Topics have Lessons", async () => {
      const { call } = await connect();
      const { id: trackId } = await call("create_track", { title: "Query plans" });
      const steps = async () =>
        (await call("get_guide", { track: trackId, mode: "author" })).nextSteps;
      const text = { kind: "track_text", trackId };
      const check = { trackId, tools: ["check_track"] };
      expect(await steps()).toMatchObject([text, check]);

      const { scans, joins } = await call("upsert_topics", {
        topics: [
          { slug: "scans", title: "Scans" },
          { slug: "joins", title: "Joins" },
        ],
      });
      await call("attach_topics_to_track", { trackId, slugs: ["scans", "joins"] });
      const write = { topicId: scans, tools: ["create_lesson"] };
      expect(await steps()).toMatchObject([write, text, check]);

      await call("create_lesson", { topic: "joins", title: "Join order", blocks: [] });
      expect(await steps()).toMatchObject([
        write,
        text,
        { kind: "topic_flow", topicId: joins, remaining: 1 },
        check,
      ]);
      await call("create_lesson", { topic: "scans", title: "Index scan", blocks: [] });
      expect(await steps()).toMatchObject([
        text,
        { kind: "topic_flow", topicId: scans, remaining: 2 },
        { kind: "track_flow", trackId },
        check,
      ]);
    });

    test("get_guide in author mode prioritizes unfinished content and open Flags over due Reviews", async () => {
      const { db } = environment();
      const { call, client, user } = await connect();
      await finishOnboarding(user.id);
      const { track, target } = await createFlagSource(db, user.id);
      const audience = "Analysts who know SQL and are new to query plans.";
      await call("update_track", { id: track.id, audience });
      const { joins } = await call("upsert_topics", {
        topics: [{ slug: "joins", title: "Joins" }],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["plans", "joins"] });
      const learner = await connect();
      const flag = (await forUser(db, learner.user.id).submitFlag(target, { kind: "unclear" }))!;
      await call("record_review_result", { topic: "plans", verdict: "weak" });
      await db.$client.query("update review_items set due_at=now() where user_id=$1", [user.id]);
      expect((await call("get_guide", { track: track.id })).nextSteps[0].id).toBe("review-loop");

      const input = { track: track.slug, mode: "author" };
      const guide = await call("get_guide", input);
      expect(guide.authoring).toMatchObject({
        track: { id: track.id, audience },
        emptyTopics: 1,
        nextTopics: [{ id: joins }],
      });
      expect(guide).not.toHaveProperty("learnerContext");
      expect(guide).not.toHaveProperty("state");
      expect(guide.nextSteps).not.toContainEqual(expect.objectContaining({ id: "review-loop" }));
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      for (const step of guide.nextSteps) {
        for (const name of step.tools) expect(names).toContain(name);
      }
      expect(guide.nextSteps[0]).toMatchObject({
        trackId: track.id,
        topicId: joins,
        tools: expect.arrayContaining(["create_lesson"]),
      });
      expect(guide.nextSteps).toContainEqual(
        expect.objectContaining({
          trackId: track.id,
          kind: "track_text",
          why: expect.stringMatching(/unchecked/i),
          tools: expect.arrayContaining(["get_track_content", "record_subject_audits"]),
        }),
      );
      expect(guide.nextSteps).toContainEqual(
        expect.objectContaining({
          flagId: flag.id,
          lessonId: target.lessonId,
          tools: expect.arrayContaining(["list_flags", "resolve_flag"]),
        }),
      );
      expect(guide.nextSteps.at(-1)).toMatchObject({ trackId: track.id, tools: ["check_track"] });
      await call("resolve_flag", { id: flag.id });
      expect((await call("get_guide", input)).nextSteps).not.toContainEqual(
        expect.objectContaining({ flagId: flag.id }),
      );
    });

    test("get_guide in author mode recommends a stale Subject Audit until the content matches again", async () => {
      const { call, user } = await connect();
      const { track, target } = await createFlagSource(environment().db, user.id);
      const trackId = track.id;
      const { lessonId } = target;
      const content = await call("get_track_content", { trackId });
      const lesson = content.topics[0].lessons[0];
      const { id: runId } = await call("start_audit_run", { trackId });
      await call("record_subject_audits", {
        runId,
        audits: [
          { kind: "track_text", trackId, hash: content.textHash, level: "green" },
          { kind: "lesson_flow", lessonId, hash: lesson.flowHash, level: "green" },
        ],
      });
      await call("finish_audit_run", { runId });
      const guide = () => call("get_guide", { track: trackId, mode: "author" });
      await call("update_lesson", { lessonId, title: "Estimate cost" });
      for (let i = 0; i < 5; i++) {
        await call("create_lesson", { topic: "plans", title: `Draft ${i}`, blocks: [] });
      }
      expect((await guide()).nextSteps[0]).toMatchObject({
        kind: "lesson_flow",
        lessonId,
        why: expect.stringMatching(/stale/i),
        tools: expect.arrayContaining(["record_subject_audits"]),
      });
      await call("update_lesson", { lessonId, title: lesson.title });
      const restored = await call("get_track_content", { trackId });
      const topic = restored.topics[0];
      const tools = [
        "get_track_audit",
        "get_track_content",
        "start_audit_run",
        "record_subject_audits",
        "finish_audit_run",
      ];
      expect((await guide()).nextSteps).toMatchObject([
        {
          id: "content-audit",
          kind: "topic_flow",
          trackId,
          topicId: topic.id,
          remaining: 1,
          tools,
        },
        { id: "content-audit", kind: "track_flow", trackId, tools },
        { trackId, tools: ["check_track"] },
      ]);
      const next = await call("start_audit_run", { trackId });
      await call("record_subject_audits", {
        runId: next.id,
        audits: [
          { kind: "topic_flow", topicId: topic.id, hash: topic.flowHash, level: "green" },
          { kind: "track_flow", trackId, hash: restored.flowHash, level: "green" },
        ],
      });
      await call("finish_audit_run", { runId: next.id });
      expect((await guide()).nextSteps).toMatchObject([{ trackId, tools: ["check_track"] }]);
    });

    test("get_guide in author mode points to yellow and red findings until green audits replace them", async () => {
      const { call, user } = await connect();
      await finishOnboarding(user.id);
      const { track, target } = await createFlagSource(environment().db, user.id);
      const trackId = track.id;
      const { lessonId } = target;
      const learn = await call("get_guide", { track: trackId });
      const guide = () => call("get_guide", { track: trackId, mode: "author" });
      const content = await call("get_track_content", { trackId });
      const topic = content.topics[0];
      const lesson = topic.lessons[0];
      const block = lesson.blocks[0];
      const topicFlow = { kind: "topic_flow", topicId: topic.id, hash: topic.flowHash };
      const targetBlock = { lessonId, blockId: block.id, hash: block.hash };
      const feedback = { category: "clarity", comment: "Explain the cost." };
      const { id: runId } = await call("start_audit_run", { trackId });
      await call("record_subject_audits", {
        runId,
        audits: [
          { kind: "track_text", trackId, hash: content.textHash, level: "green" },
          { kind: "lesson_flow", lessonId, hash: lesson.flowHash, level: "green" },
          { ...topicFlow, level: "yellow", ...feedback },
          { kind: "track_flow", trackId, hash: content.flowHash, level: "green" },
        ],
      });
      await call("record_block_audits", {
        runId,
        audits: [{ ...targetBlock, level: "red", ...feedback }],
      });
      await call("finish_audit_run", { runId });
      const check = { trackId, tools: ["check_track"] };
      const issue = { id: "content-audit", kind: "unresolved_findings", trackId };
      const start = ["get_track_audit", "get_track_content", "start_audit_run"];
      expect((await guide()).nextSteps).toMatchObject([
        {
          ...issue,
          subjectIssues: 1,
          blockIssues: 1,
          tools: [...start, "record_subject_audits", "record_block_audits", "finish_audit_run"],
        },
        { ...check, why: expect.stringMatching(/audit.*first/i) },
      ]);
      expect(learn.nextSteps).toMatchObject([
        { id: "agent-workflow", topicId: topic.id, lessonId },
      ]);
      expect(await call("get_guide", { track: trackId, mode: "learn" })).toEqual(learn);

      const next = await call("start_audit_run", { trackId });
      await call("record_subject_audits", {
        runId: next.id,
        audits: [{ ...topicFlow, level: "green" }],
      });
      expect((await guide()).nextSteps).toMatchObject([
        {
          ...issue,
          subjectIssues: 0,
          blockIssues: 1,
          tools: [...start, "record_block_audits", "finish_audit_run"],
        },
        check,
      ]);
      await call("record_block_audits", {
        runId: next.id,
        audits: [{ ...targetBlock, level: "green" }],
      });
      await call("finish_audit_run", { runId: next.id });
      expect((await guide()).nextSteps).toMatchObject([check]);
    });

    test("get_guide drops stale flows and changed or removed Blocks from current findings", async () => {
      const { call, user } = await connect();
      const { track, target } = await createFlagSource(environment().db, user.id);
      const trackId = track.id;
      const { lessonId } = target;
      const content = await call("get_track_content", { trackId });
      const topic = content.topics[0];
      const lesson = topic.lessons[0];
      const feedback = { category: "gaps", comment: "Show how the cost estimate is calculated." };
      const run = await call("start_audit_run", { trackId });
      await call("record_subject_audits", {
        runId: run.id,
        audits: [
          { kind: "track_text", trackId, hash: content.textHash, level: "green" },
          { kind: "track_flow", trackId, hash: content.flowHash, level: "yellow", ...feedback },
          {
            kind: "topic_flow",
            topicId: topic.id,
            hash: topic.flowHash,
            level: "red",
            ...feedback,
          },
          { kind: "lesson_flow", lessonId, hash: lesson.flowHash, level: "yellow", ...feedback },
        ],
      });
      const block = { lessonId, blockId: "cost", level: "red", ...feedback };
      await call("record_block_audits", {
        runId: run.id,
        audits: [{ ...block, hash: lesson.blocks[0].hash }],
      });
      await call("finish_audit_run", { runId: run.id });

      const guide = async (id = trackId) =>
        (await call("get_guide", { track: id, mode: "author" })).nextSteps;
      const unresolved = expect.objectContaining({ kind: "unresolved_findings" });
      expect(await guide()).toContainEqual(
        expect.objectContaining({ kind: "unresolved_findings", subjectIssues: 3, blockIssues: 1 }),
      );
      const shared = await call("create_track", { title: "Shared plans", slug: "shared-plans" });
      await call("attach_topics_to_track", { trackId: shared.id, slugs: ["plans"] });
      expect(await guide(shared.id)).toContainEqual(
        expect.objectContaining({ kind: "unresolved_findings", subjectIssues: 1, blockIssues: 1 }),
      );
      await call("detach_topic_from_track", { trackId: shared.id, slug: "plans" });
      expect(await guide(shared.id)).not.toContainEqual(unresolved);

      await call("update_lesson_block", {
        lessonId,
        blockId: "cost",
        block: {
          type: "theory",
          markdown: "The planner estimates a scan using page and row counts.",
        },
      });
      const changed = await call("get_track_audit", { trackId });
      expect(changed.subjects.counts).toMatchObject({ yellow: 0, red: 0, unchecked: 3 });
      const edited = changed.lessons[0].blocks[0];
      expect(edited).toMatchObject({ level: "unchecked", comment: feedback.comment });
      const steps = await guide();
      expect(steps).not.toContainEqual(unresolved);
      expect(steps).toContainEqual(
        expect.objectContaining({ kind: "lesson_flow", lessonId, stale: true }),
      );

      const next = await call("start_audit_run", { trackId });
      await call("record_block_audits", {
        runId: next.id,
        audits: [{ ...block, hash: edited.hash }],
      });
      await call("finish_audit_run", { runId: next.id });
      expect(await guide()).toContainEqual(
        expect.objectContaining({ kind: "unresolved_findings", subjectIssues: 0, blockIssues: 1 }),
      );
      await call("delete_lesson_block", { lessonId, blockId: "cost" });
      expect((await call("get_track_audit", { trackId })).lessons[0].blocks).toEqual([]);
      expect(await guide()).not.toContainEqual(unresolved);
    });

    test("get_guide in author mode offers only reading and feedback for an Enrollment", async () => {
      const { db } = environment();
      const author = await connect();
      const learner = await connect();
      const source = await createFlagSource(db, author.user.id);
      const input = { track: source.track.id, mode: "author" };
      expect(await learner.call("get_guide", input, true)).toEqual({ error: "Not found" });
      await startFlagTrack(forUser(db, learner.user.id), forUser(db, author.user.id), source);
      const guide = await learner.call("get_guide", input);
      expect(guide).not.toHaveProperty("authoring");
      expect(guide.nextSteps).toMatchObject([
        {
          trackId: source.track.id,
          why: expect.stringMatching(/read-only.*token.*Flag/i),
          tools: ["get_track_graph", "get_lesson"],
        },
      ]);
      const { tools } = await learner.client.listTools();
      const response = JSON.stringify(guide);
      for (const tool of tools) {
        if (!tool.annotations?.readOnlyHint) expect(response).not.toContain(tool.name);
      }
    });

    test("Grill writes keep supplied titles and warn about entity prefixes", async () => {
      const { client, call } = await connect();
      const title = "Разбор: JSX, компоненты и состояние в React 19";
      const { session, warnings } = await call("start_grill", { title });
      const url = environment().publicOrigin + "/grills/" + session.id;
      expect(session).toMatchObject({ title, url });
      expect(warnings).toEqual([expect.stringContaining("subject")]);
      const { tools } = await client.listTools();
      for (const name of ["start_grill", "update_grill"]) {
        expect(tools.find((tool) => tool.name === name)?.description, name).toContain(warnings[0]);
      }
      expect((await call("read_guide", { name: "grill-session" })).body).toContain(warnings[0]);
      for (const prefixed of [
        "  оПрОс — HTTP",
        "GRILL:React",
        "Quiz–Timers",
        "разбор JSX",
        "Тест",
      ]) {
        const result = await call("update_grill", { sessionId: session.id, title: prefixed });
        expect(result).toMatchObject({ id: session.id, title: prefixed, url, warnings });
      }
      for (const subject of [
        "JSX in React 19",
        "Grilling techniques",
        "Разборка механизмов",
        "Quizlet",
      ]) {
        const result = await call("update_grill", { sessionId: session.id, title: subject });
        expect(result).toMatchObject({ id: session.id, title: subject, url });
        expect(result).not.toHaveProperty("warnings");
        expect((await call("get_grill", { sessionId: session.id })).title).toBe(subject);
      }
      expect(await call("start_grill", { title: "JSX in React 19" })).not.toHaveProperty(
        "warnings",
      );
    });

    test("create_lesson describes Exercise solutions, starter code and practice requirements", async () => {
      const { client } = await connect();
      const { tools } = await client.listTools();
      const create = tools.find((tool) => tool.name === "create_lesson");
      expect(create?.inputSchema.properties?.blocks).toMatchObject({
        items: {
          anyOf: expect.arrayContaining([
            {
              oneOf: expect.arrayContaining([
                expect.objectContaining({
                  properties: expect.objectContaining({
                    requiredForPracticeCompletion: expect.objectContaining({ type: "boolean" }),
                    solution: expect.objectContaining({
                      description: expect.stringMatching(
                        /Markdown.*```js\nconsole\.log\(42\);\n```/s,
                      ),
                    }),
                    starterCode: expect.objectContaining({
                      description: expect.stringMatching(
                        /raw source without a Markdown fence.*read-only.*predict.*explain/i,
                      ),
                    }),
                  }),
                }),
              ]),
            },
          ]),
        },
      });
    });

    test("Lesson writes save the content and report advisory Markdown warnings", async () => {
      const { call, seedBlocks } = await connect();
      await call("upsert_topics", { topics: [{ slug: "markup", title: "Markup" }] });
      const exercise = {
        type: "exercise",
        id: "element",
        prompt: "Try <App />",
        solution: "render()",
        starterCode: "<App />",
        language: "tsx",
      };
      const { id } = await call("create_lesson", { topic: "markup", title: "Markup", blocks: [] });
      await seedBlocks(id, [exercise]);
      const saved = await call("edit_lesson_blocks", {
        id,
        ops: [{ op: "update", blockId: exercise.id, block: exercise }],
      });
      expect(saved).toMatchObject({
        blockIds: ["element"],
        blockCount: 1,
        warnings: [
          expect.stringContaining("element.prompt"),
          "element.solution: Include fenced tsx code in the Exercise solution.",
        ],
      });
      expect(saved).not.toHaveProperty("blocks");
      expect((await call("get_lesson", { id: saved.id })).blocks).toEqual([exercise]);
      const blocks = [{ type: "theory", id: "syntax", markdown: "Use `print(`x`)`." }];
      expect(await call("update_lesson", { id: saved.id, blocks })).toMatchObject({
        blocks,
        warnings: [expect.stringContaining("syntax")],
      });
      expect((await call("get_lesson", { id: saved.id })).blocks).toEqual(blocks);
      expect(await call("update_lesson", { id: saved.id, blocks: [] })).not.toHaveProperty(
        "warnings",
      );
    });

    test("Exercise solution patches warn only for unfenced write solutions in a programming language", async () => {
      const { call, seedBlocks } = await connect();
      await call("upsert_topics", { topics: [{ slug: "output", title: "Output" }] });
      const { id, revision } = await call("create_lesson", {
        topic: "output",
        title: "Print a number",
        blocks: [],
      });
      await seedBlocks(id, [
        {
          id: "print",
          type: "exercise",
          kind: "write",
          prompt: "Print the number 42.",
          language: "js",
          solution: "```js\nconsole.log(6 * 7)\n```",
        },
      ]);
      const preview = (set: Record<string, string>) =>
        call("edit_lesson_blocks", {
          lessonId: id,
          expectedRevision: revision,
          dryRun: true,
          ops: [{ op: "patch", blockId: "print", set }],
        });
      const code = "console.log(42)";
      expect((await preview({ solution: code })).warnings).toEqual([
        "print.solution: Include fenced js code in the Exercise solution.",
      ]);
      expect(await preview({ solution: "```js\n" + code + "\n```" })).not.toHaveProperty(
        "warnings",
      );
      for (const kind of ["predict", "explain"]) {
        expect(await preview({ kind, solution: "It prints 42." })).not.toHaveProperty("warnings");
      }
      expect(await preview({ language: "text", solution: code })).not.toHaveProperty("warnings");
    });

    test("a new unread Lesson reopens study in a previously completed Topic", async () => {
      const { call, user } = await connect();
      await finishOnboarding(user.id);
      const track = await call("create_track", { title: "Runtime" });
      const { tasks: topicId } = await call("upsert_topics", {
        topics: [{ slug: "tasks", title: "Tasks" }],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["tasks"] });
      const first = await call("create_lesson", {
        topic: "tasks",
        title: "Queues",
        blocks: [
          {
            type: "quiz",
            id: "q",
            questions: [
              { prompt: "First?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
            ],
          },
        ],
      });
      const read = await call("mark_lesson_read", { id: first.id });
      const attempt = await call("record_quiz_result", {
        id: first.id,
        blockId: "q",
        answers: [0],
      });
      expect(attempt.mastery).toBe(2);
      expect((await call("get_progress")).perTrack).toMatchObject([{ completed: 1 }]);

      expect(await call("list_due_reviews")).toMatchObject([{ topicId, box: 0 }]);
      await call("record_review_result", { topic: "tasks", verdict: "strong" });

      const added = await call("create_lesson", {
        topic: "tasks",
        title: "Scheduling",
        blocks: [],
      });
      for (const scope of [{}, { track: track.slug }]) {
        expect((await call("get_guide", scope)).nextSteps[0]).toMatchObject({
          id: "agent-workflow",
          topicId,
          lessonId: added.id,
        });
      }
      expect(await call("get_track_graph", { trackId: track.id })).toMatchObject({
        nextLesson: { id: added.id },
        nextAction: { kind: "lesson", lessonId: added.id, started: true },
        suggestedNextTopics: [{ id: topicId }],
        topics: [{ level: 2, readCount: 1, lessonCount: 2 }],
      });
      expect(await call("list_lessons", { topic: "tasks" })).toMatchObject([
        { id: first.id, readAt: read.readAt },
        { id: added.id, readAt: null },
      ]);
      expect(await call("get_progress")).toMatchObject({
        perTrack: [{ completed: 0 }],
        recentQuizAttempts: [{ id: attempt.id, correct: 1 }],
      });
      await call("mark_lesson_read", { id: added.id });
      expect((await call("get_progress")).perTrack).toMatchObject([{ completed: 1 }]);
      expect(await call("get_track_graph", { trackId: track.id })).toMatchObject({
        nextLesson: null,
        nextAction: { kind: "finished" },
      });
    });

    test("Lesson and Topic Tools accept explicit IDs and slugs alongside their existing inputs", async () => {
      const { call, user } = await connect();
      const { tasks: id } = await call("upsert_topics", {
        topics: [{ slug: "tasks", title: "Tasks" }],
      });
      expect(await call("update_topic", { id, summary: "An event loop" })).toMatchObject({ id });
      expect(await call("update_topic", { slug: "tasks", title: "Tasks revised" })).toMatchObject({
        id,
        title: "Tasks revised",
        summary: "An event loop",
      });
      const track = await call("create_track", { title: "Runtime" });
      expect(
        await call("update_track", { slug: track.slug, description: "Practice" }),
      ).toMatchObject({ id: track.id, description: "Practice" });
      const graph = await call("get_track_graph", { trackId: track.id });
      expect(graph.track.url).toBe(environment().publicOrigin + "/tracks/runtime");
      for (const ref of [track.slug, track.id]) {
        expect(await call("get_track_graph", { track: ref })).toEqual(graph);
      }
      const legacySlug = randomUUID();
      await environment().db.$client.query("update tracks set slug=$1 where id=$2 and user_id=$3", [
        legacySlug,
        track.id,
        user.id,
      ]);
      expect((await call("get_track_graph", { track: legacySlug })).track.id).toBe(track.id);
      const first = await call("create_lesson", { id, title: "Timers", blocks: [] });
      const second = await call("create_lesson", { slug: "tasks", title: "Events", blocks: [] });
      for (const ref of [{ id }, { slug: "tasks" }, { topic: "tasks" }])
        expect(await call("list_lessons", ref)).toMatchObject([
          { id: first.id },
          { id: second.id },
        ]);
      expect(
        await call("update_lesson", { id: first.id, summary: "Timers revised" }),
      ).toMatchObject({ id: first.id, url: first.url });
      expect(await call("get_lesson", { id: first.id })).toEqual(
        await call("get_lesson", { lessonId: first.id }),
      );
      expect(await call("mark_lesson_read", { id: first.id })).toMatchObject({
        lessonId: first.id,
      });
      expect(await call("list_topics")).toMatchObject([{ id, lessonCount: 2 }]);
    });

    test("deleting a Track preserves shared and detached Topics, Lessons and GrillSessions", async () => {
      const { call } = await connect();
      const first = await call("create_track", { title: "First" });
      const second = await call("create_track", { title: "Second" });
      const ids = await call("upsert_topics", {
        topics: [
          { slug: "shared", title: "Shared" },
          { slug: "solo", title: "Solo" },
        ],
      });
      await call("attach_topics_to_track", { trackId: first.id, slugs: ["shared", "solo"] });
      await call("attach_topics_to_track", { trackId: second.id, slugs: ["shared"] });
      await call("add_edges", { edges: [{ from: "solo", to: "shared" }] });
      const lesson = await call("create_lesson", { topic: "shared", title: "Read me", blocks: [] });
      await call("mark_lesson_read", { lessonId: lesson.id });
      const { session } = await call("start_grill", { trackId: first.id, title: "Recall" });
      expect(await call("delete_track", { slug: first.slug })).toEqual({ id: first.id });
      expect(await call("get_track", { id: first.id }, true)).toEqual({ error: "Not found" });
      expect(await call("get_grill", { sessionId: session.id })).toMatchObject({ trackId: null });
      expect(await call("get_track_graph", { trackId: second.id })).toMatchObject({
        topics: [{ id: ids.shared, lessonCount: 1, readCount: 1 }],
      });
      expect(await call("get_topic", { slug: "solo" })).toMatchObject({
        dependents: [{ id: ids.shared }],
      });
      expect(await call("delete_track", { id: second.id })).toEqual({ id: second.id });
      expect(await call("delete_track", { id: second.id }, true)).toEqual({ error: "Not found" });
    });

    test("deleting a Topic removes its memberships, edges, Lessons, practice and progress", async () => {
      const { call, user } = await connect();
      const ids = await call("upsert_topics", {
        topics: ["before", "middle", "after"].map((slug) => ({ slug, title: slug })),
      });
      const tracks = [];
      for (const title of ["First", "Second"]) {
        const track = await call("create_track", { title });
        tracks.push(track.id);
        await call("attach_topics_to_track", {
          trackId: track.id,
          slugs: ["before", "middle", "after"],
        });
      }
      await call("add_edges", {
        edges: [
          { from: "before", to: "middle" },
          { from: "middle", to: "after" },
        ],
      });
      const lesson = await call("create_lesson", {
        topic: "middle",
        title: "Recall",
        blocks: [
          {
            id: "q",
            type: "quiz",
            questions: [
              { prompt: "Pick one", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
            ],
          },
        ],
      });
      await call("mark_lesson_read", { lessonId: lesson.id });
      await call("record_quiz_result", { lessonId: lesson.id, blockId: "q", answers: [0] });
      await call("record_review_result", { topic: "middle", verdict: "weak" });
      const { session } = await call("start_grill", { title: "Recall" });
      await call("add_grill_questions", {
        sessionId: session.id,
        questions: [
          { prompt: "Recall middle", topic: "middle" },
          { prompt: "Recall after", topic: "after" },
        ],
      });
      async function storedProgress() {
        const result = await environment().db.$client.query(
          `select
            (select count(*)::int from lesson_progress where user_id=$1 and lesson_id=$2) as reads,
            (select count(*)::int from review_items where user_id=$1 and topic_id=$3) as reviews,
            (select count(*)::int from topic_mastery where user_id=$1 and topic_id=$3) as mastery`,
          [user.id, lesson.id, ids.middle],
        );
        return result.rows[0];
      }
      expect(await storedProgress()).toEqual({ reads: 1, reviews: 1, mastery: 1 });
      expect(await call("delete_topic", { slug: "middle" })).toEqual({ id: ids.middle });
      expect(await storedProgress()).toEqual({ reads: 0, reviews: 0, mastery: 0 });
      for (const trackId of tracks) {
        expect(await call("get_track_graph", { trackId })).toMatchObject({
          topics: [{ id: ids.before }, { id: ids.after }],
          edges: [],
        });
      }
      expect(await call("get_lesson", { lessonId: lesson.id }, true)).toEqual({
        error: "Not found",
      });
      expect(await call("get_grill", { sessionId: session.id })).toMatchObject({
        questions: [{ topicId: ids.after }],
      });
      expect(await call("get_progress")).toMatchObject({
        recentQuizAttempts: [],
        masteryDistribution: [2, 0, 0, 0, 0],
      });
      expect(await call("delete_topic", { id: ids.middle }, true)).toEqual({ error: "Not found" });
      expect(await call("delete_topic", { id: ids.before })).toEqual({ id: ids.before });
    });

    test("check_track reports structure and add_edges rejects a cycle without writing it", async () => {
      const { call, client } = await connect();
      const description = (await client.listTools()).tools.find(
        (tool) => tool.name === "check_track",
      )?.description;
      expect(description).toMatch(/cannot judge meaning, only structure/);
      expect(description).toMatch(/topic_lesson_count/);
      expect(description).not.toMatch(/theory_too_short|code_explanation_too_short/);
      for (const code of [
        "code_without_trace",
        "code_retold_in_following_theory",
        "code_not_runnable_when_runtime_available",
        "run_instruction_in_prose",
        "prediction_in_prose",
        "predict_output_without_prediction",
        "prediction_mode_conflict",
        "block_too_many_new_terms",
        "teaching_forward_reference",
        "predict_exercise_without_code",
        "topic_without_quiz",
        "topic_without_diagram",
        "track_without_links",
        "lesson_too_short",
      ])
        expect(description).toContain(code);
      expect(description).toMatch(/does not also warn about the Lesson count/);
      expect(description).toMatch(/translation_missing/);
      expect(description).toMatch(/translation_stale/);
      expect(description).toMatch(/do not block publishing/);
      const track = await call("create_track", { title: "Event loop", slug: "event-loop-track" });
      const ids = await call("upsert_topics", {
        topics: [
          { slug: "event-loop", title: "Event loop" },
          { slug: "microtasks", title: "Microtasks" },
          { slug: "promises", title: "Promises" },
          { slug: "streams", title: "Streams" },
        ],
      });
      const slugs = ["event-loop", "microtasks", "promises", "streams"];
      const noLessons = slugs.map((slug) => ({
        code: "topic_without_lessons",
        severity: "error",
        slugs: [slug],
        topicId: ids[slug],
        message: `Topic ${slug} has no Lessons.`,
      }));
      const emptyDescription = {
        code: "short_track_description",
        severity: "warning",
        slugs: [],
        message: "Track description is empty.",
      };
      const withContent = (
        graphErrors: Record<string, unknown>[],
        graphWarnings: Record<string, unknown>[],
      ) => ({
        ok: false,
        issues: [...graphErrors, ...noLessons, ...graphWarnings, emptyDescription],
      });
      await call("attach_topics_to_track", {
        trackId: track.id,
        slugs,
      });
      expect(await call("check_track", { track: "event-loop-track" })).toEqual(
        withContent(
          [],
          ["microtasks", "promises", "streams"].map((slug) => ({
            code: "missing_prerequisite",
            severity: "warning",
            slugs: [slug],
            message: `${slug} has no prerequisite inside the Track.`,
          })),
        ),
      );
      expect(
        await call("check_track", {
          trackId: track.id,
          proposedEdges: [
            { from: "event-loop", to: "microtasks" },
            { from: "microtasks", to: "promises" },
            { from: "promises", to: "timers" },
          ],
        }),
      ).toEqual(
        withContent(
          [
            {
              code: "unknown_slug",
              severity: "error",
              slugs: ["timers"],
              message: "Proposed TopicEdge references unknown slug timers.",
            },
          ],
          [
            {
              code: "missing_prerequisite",
              severity: "warning",
              slugs: ["streams"],
              message: "streams has no prerequisite inside the Track.",
            },
          ],
        ),
      );
      expect(
        await call("check_track", {
          track: track.slug,
          proposedEdges: [
            { from: "promises", to: "streams" },
            { from: "streams", to: "promises" },
          ],
        }),
      ).toEqual(
        withContent(
          [
            {
              code: "cycle",
              severity: "error",
              slugs: ["promises", "streams", "promises"],
              message: "Cycle: promises → streams → promises.",
            },
          ],
          [
            {
              code: "backwards_edge",
              severity: "warning",
              slugs: ["streams", "promises"],
              message: "Prerequisite streams comes after promises in Track order.",
            },
            {
              code: "missing_prerequisite",
              severity: "warning",
              slugs: ["microtasks"],
              message: "microtasks has no prerequisite inside the Track.",
            },
            {
              code: "unreachable",
              severity: "warning",
              slugs: ["promises"],
              message: "promises is unreachable from the Track's roots.",
            },
            {
              code: "unreachable",
              severity: "warning",
              slugs: ["streams"],
              message: "streams is unreachable from the Track's roots.",
            },
          ],
        ),
      );
      expect((await call("get_track_graph", { track: track.slug })).edges).toEqual([]);
      await call("add_edges", {
        edges: [
          { from: "event-loop", to: "microtasks" },
          { from: "microtasks", to: "promises" },
        ],
      });
      expect(
        await call(
          "add_edges",
          {
            edges: [
              { from: "event-loop", to: "streams" },
              { from: "promises", to: "event-loop" },
            ],
          },
          true,
        ),
      ).toEqual({
        error: "TopicEdges form a cycle: event-loop → microtasks → promises → event-loop.",
      });
      expect((await call("get_track_graph", { track: track.slug })).edges).toHaveLength(2);
      await call("add_edges", { edges: [{ from: "streams", to: "promises" }] });
      expect(await call("check_track", { trackId: track.id })).toEqual(
        withContent(
          [],
          [
            {
              code: "backwards_edge",
              severity: "warning",
              slugs: ["streams", "promises"],
              message: "Prerequisite streams comes after promises in Track order.",
            },
            {
              code: "missing_prerequisite",
              severity: "warning",
              slugs: ["streams"],
              message: "streams has no prerequisite inside the Track.",
            },
          ],
        ),
      );
      expect(await call("check_track", { track: track.id })).toEqual(
        await call("check_track", { trackId: track.id }),
      );
    });

    test("check_track points to missing notes and a retelling in the next Theory", async () => {
      const { call } = await connect();
      const track = await call("create_track", { title: "Loops", slug: "loops" });
      await call("upsert_topics", { topics: [{ slug: "totals", title: "Running totals" }] });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["totals"] });
      const saved = await call("create_lesson", {
        topic: "totals",
        title: "Add the prices",
        blocks: [
          {
            id: "intro",
            type: "theory",
            markdown:
              "A running total starts at zero. Each price changes that total once. What will this print?",
          },
          {
            id: "sum",
            type: "code",
            language: "js",
            code: "const prices = [3, 5];\nlet total = 0;\nfor (const price of prices) {\n  total += price;\n}\nconsole.log(total);",
          },
          {
            id: "trace",
            type: "theory",
            markdown: "Line 2 starts at zero. Line 4 adds the next price.",
          },
          {
            id: "tax",
            type: "code",
            language: "js",
            runnable: true,
            runtime: "node-26",
            code: "console.log(8 * 1.2);",
          },
          { id: "question", type: "theory", markdown: "What will this print?" },
        ],
      });
      const result = await call("check_track", { track: track.slug });
      expect(result.ok).toBe(true);
      expect(result.issues.filter((issue: { blockId?: string }) => issue.blockId)).toMatchObject([
        {
          code: "code_without_trace",
          lessonId: saved.id,
          blockId: "tax",
          severity: "warning",
          patchPath: "notes",
        },
        {
          code: "code_retold_in_following_theory",
          lessonId: saved.id,
          blockId: "trace",
          severity: "warning",
          patchPath: "markdown",
        },
        {
          code: "code_not_runnable_when_runtime_available",
          lessonId: saved.id,
          blockId: "sum",
          severity: "warning",
        },
        {
          code: "prediction_in_prose",
          lessonId: saved.id,
          blockId: "question",
          severity: "warning",
          patchPath: "markdown",
        },
      ]);
    });

    test("check_track checks for a write Exercise per Topic only on request", async () => {
      const { call, client, seedBlocks } = await connect();
      const tool = (await client.listTools()).tools.find((item) => item.name === "check_track");
      expect(tool?.inputSchema.properties?.checkWriteExercise).toMatchObject({ type: "boolean" });
      expect(tool?.description).toContain("topic_without_write_exercise");
      const track = await call("create_track", { title: "CSV export", slug: "csv-export" });
      const task = { type: "exercise", prompt: "Format a CSV row.", solution: "Use quotes." };
      const lessons = {
        endpoint: [
          { ...task, id: "first", kind: "predict" },
          { ...task, id: "second", kind: "explain" },
        ],
        format: [{ ...task, id: "format", kind: "write" }],
        rows: [{ ...task, id: "rows" }],
        intro: [{ type: "theory", id: "intro", markdown: "Plan the export." }],
      };
      const slugs = Object.keys(lessons);
      const ids = await call("upsert_topics", {
        topics: slugs.map((slug) => ({ slug, title: slug })),
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs });
      for (const [topic, blocks] of Object.entries(lessons)) {
        const { id } = await call("create_lesson", { topic, title: topic, blocks: [] });
        await seedBlocks(id, blocks);
      }

      const baseline = await call("check_track", { track: track.slug });
      expect(await call("check_track", { trackId: track.id, checkWriteExercise: false })).toEqual(
        baseline,
      );
      const checked = await call("check_track", { track: track.slug, checkWriteExercise: true });
      expect(await call("check_track", { trackId: track.id, checkWriteExercise: true })).toEqual(
        checked,
      );
      expect(checked.ok).toBe(true);
      const code = "topic_without_write_exercise";
      expect(checked.issues.filter((issue: { code: string }) => issue.code === code)).toEqual([
        expect.objectContaining({
          code,
          severity: "warning",
          topicId: ids.endpoint,
          slugs: ["endpoint"],
        }),
      ]);
      expect(checked.issues.filter((issue: { code: string }) => issue.code !== code)).toEqual(
        baseline.issues,
      );
      expect(baseline.issues).toContainEqual(
        expect.objectContaining({ code: "topic_without_quiz", topicId: ids.intro }),
      );
    });

    test("check_track reports content issues and publishing is blocked until errors are fixed", async () => {
      const { call, user } = await connect();
      const db = environment().db;
      await finishOnboarding(user.id);
      await db.transaction((tx) => recordTermsAcceptance(tx, user.id, "publish"));
      const track = await call("create_track", {
        title: "Streams",
        slug: fixtureIdentity("stream-checks"),
        description: "Short",
      });
      const ids = await call("upsert_topics", {
        topics: [
          { slug: "gap", title: "Gap", summary: "- Trace the chunks.\n- Copy the row." },
          { slug: "draft", title: "Draft" },
          { slug: "flow", title: "Flow" },
        ],
      });
      await call("attach_topics_to_track", {
        trackId: track.id,
        slugs: ["gap", "draft", "flow"],
      });
      const empty = await call("create_lesson", { topic: "draft", title: "Empty", blocks: [] });
      const saved = await call("create_lesson", {
        topic: "flow",
        title: "Backpressure",
        blocks: [
          {
            type: "quiz",
            id: "pick",
            questions: [0, 1, 1, 1, 1].map((correctIndex, index) => ({
              prompt: "Which side " + index,
              options:
                index === 1
                  ? [{ text: "left" }, { text: "same" }, { text: " same" }]
                  : [{ text: "left" }, { text: "right" }],
              correctIndex,
            })),
          },
        ],
      });
      await db.$client.query("update lessons set blocks = $1::jsonb where id = $2", [
        JSON.stringify([
          {
            type: "quiz",
            id: "broken",
            // Simulate a stored Lesson that missed the option migration.
            questions: [{ prompt: "Pick", options: ["only"], correctIndex: 5 }],
          },
        ]),
        empty.id,
      ]);
      const report = await call("check_track", { trackId: track.id });
      expect(report.ok).toBe(false);
      const byCode = (code: string) =>
        report.issues.filter((issue: { code: string }) => issue.code === code);
      expect(byCode("topic_without_lessons")).toEqual([
        expect.objectContaining({
          severity: "error",
          slugs: ["gap"],
          topicId: ids.gap,
          message: "Topic gap has no Lessons.",
        }),
      ]);
      expect(byCode("topic_summary_not_plain_text")).toEqual([
        expect.objectContaining({ severity: "warning", slugs: ["gap"], topicId: ids.gap }),
      ]);
      expect(byCode("quiz_correct_index")).toEqual([
        expect.objectContaining({ lessonId: empty.id, topicId: ids.draft, severity: "error" }),
      ]);
      expect(byCode("quiz_too_few_options")).toEqual([
        expect.objectContaining({ lessonId: empty.id, severity: "error" }),
      ]);
      expect(byCode("quiz_duplicate_options")).toEqual([
        expect.objectContaining({
          lessonId: saved.id,
          topicId: ids.flow,
          severity: "error",
          blockId: "pick",
          questionIndex: 1,
          optionIndex: 2,
          patchPath: "questions[1].options[2].text",
        }),
      ]);
      expect(
        byCode("answer_skew_lesson").map((issue: { lessonId: string }) => issue.lessonId),
      ).toEqual([saved.id]);
      expect(byCode("answer_skew_track")).toHaveLength(1);
      expect(byCode("short_track_description")[0].message).toMatch(/very short/);
      expect(byCode("topic_lesson_count").map((issue: { slugs: string[] }) => issue.slugs)).toEqual(
        [["draft"], ["flow"]],
      );
      expect(
        byCode("topic_lesson_count").every(
          (issue: { severity: string }) => issue.severity === "warning",
        ),
      ).toBe(true);
      const blocked = await call(
        "set_track_visibility",
        { trackId: track.id, visibility: "public" },
        true,
      );
      expect(blocked.error).toContain("cannot be published");
      expect(blocked.error).toContain("Topic gap has no Lessons.");
      expect(blocked.error).toContain("correctIndex");
      expect(blocked.error).toContain("fewer than 2 options");
      expect(blocked.error).toContain("duplicate options");
      expect(blocked.error).not.toContain("very short");
      expect(blocked.error).not.toContain("recommended range");
      expect(blocked.error).not.toContain("topic_lesson_count");
      expect(await call("get_track", { id: track.id })).toMatchObject({ visibility: "private" });

      // Model content that became invalid after publication.
      await db.$client.query(
        "update tracks set visibility = 'public' where id = $1 and user_id = $2",
        [track.id, user.id],
      );
      expect(
        await call("set_track_visibility", { trackId: track.id, visibility: "public" }),
      ).toMatchObject({
        visibility: "public",
      });
      expect(
        await call("set_track_visibility", { trackId: track.id, visibility: "private" }),
      ).toMatchObject({
        visibility: "private",
      });
      expect(
        (await call("set_track_visibility", { trackId: track.id, visibility: "public" }, true))
          .error,
      ).toContain("cannot be published");
      expect(await call("get_track", { id: track.id })).toMatchObject({ visibility: "private" });

      const [duplicate] = byCode("quiz_duplicate_options");
      await call("edit_lesson_blocks", {
        lessonId: duplicate.lessonId,
        ops: [{ op: "patch", blockId: duplicate.blockId, set: { [duplicate.patchPath]: "right" } }],
      });
      const checked = await call("check_track", { trackId: track.id });
      expect(checked.issues).not.toContainEqual(
        expect.objectContaining({ code: "quiz_duplicate_options" }),
      );
    });

    test("create_lesson previews warnings and insertion without creating or reordering Lessons", async () => {
      const { call } = await connect();
      const track = await call("create_track", { title: "Writing" });
      const topic = "drafts";
      await call("upsert_topics", { topics: [{ slug: topic, title: "Drafts" }] });
      await call("attach_topics_to_track", { trackId: track.id, slugs: [topic] });
      const first = await call("create_lesson", { topic, title: "First", blocks: [] });
      await call("create_lesson", { topic, title: "Last", blocks: [] });
      const before = await call("list_lessons", { topic });
      const markdown = "x".repeat(MAX_LESSON_TEXT_LENGTH + 1);
      const blocks = [{ id: "body", type: "theory", markdown }];
      const input = { topic, title: "Middle", blocks, includeBlocks: true, track: track.id };
      for (const [afterLessonId, position] of [
        [first.id, 1],
        [null, 2],
      ] as const) {
        const preview = await call("create_lesson", { ...input, afterLessonId, dryRun: true });
        expect(preview).toMatchObject({
          dryRun: true,
          title: "Middle",
          topicSlug: topic,
          position,
          blocks,
          blockIds: ["body"],
          textChars: markdown.length,
          codeChars: 0,
          blockCount: 1,
          warnings: [expect.stringContaining(String(MAX_LESSON_TEXT_LENGTH))],
        });
        expect(preview).not.toHaveProperty("authoring");
        expect(await call("get_lesson", { id: preview.id }, true)).toEqual({ error: "Not found" });
        expect(await call("list_lessons", { topic })).toEqual(before);
      }
      const afterLessonId = randomUUID();
      for (const dryRun of [true, false]) {
        expect(await call("create_lesson", { ...input, afterLessonId, dryRun }, true)).toEqual({
          error: "Not found",
        });
      }
      const saved = await call("create_lesson", { ...input, afterLessonId: first.id });
      expect(saved).toMatchObject({ title: "Middle", position: 1, authoring: { emptyTopics: 0 } });
    });

    test("create_lesson inserts after a Lesson and move_lesson reorders without new ids", async () => {
      const { call } = await connect();
      const other = await connect();
      await call("upsert_topics", {
        topics: [
          { slug: "order", title: "Order" },
          { slug: "aside", title: "Aside" },
        ],
      });
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
      };
      const first = await call("create_lesson", {
        topic: "order",
        title: "First",
        blocks: [quiz],
      });
      const third = await call("create_lesson", { topic: "order", title: "Third", blocks: [] });
      const second = await call("create_lesson", {
        topic: "order",
        title: "Second",
        blocks: [],
        afterLessonId: first.id,
      });
      expect(second.position).toBe(1);
      expect(await call("list_lessons", { topic: "order" })).toMatchObject([
        { id: first.id, position: 0, readAt: null },
        { id: second.id, position: 1 },
        { id: third.id, position: 2 },
      ]);
      const fourth = await call("create_lesson", {
        topic: "order",
        title: "Fourth",
        blocks: [],
        afterLessonId: null,
      });
      expect(fourth.position).toBe(3);
      const read = await call("mark_lesson_read", { lessonId: first.id });
      await call("record_quiz_result", { lessonId: first.id, blockId: "q", answers: [0] });
      const orderBefore = (await call("list_lessons", { topic: "order" })).map(
        (lesson: { id: string }) => lesson.id,
      );
      expect(
        await call(
          "create_lesson",
          { topic: "order", title: "Nope", blocks: [], afterLessonId: randomUUID() },
          true,
        ),
      ).toEqual({ error: "Not found" });
      const aside = await call("create_lesson", { topic: "aside", title: "Aside", blocks: [] });
      expect(
        await call(
          "create_lesson",
          { topic: "order", title: "Nope", blocks: [], afterLessonId: aside.id },
          true,
        ),
      ).toEqual({ error: "Not found" });
      expect(
        (await call("list_lessons", { topic: "order" })).map((lesson: { id: string }) => lesson.id),
      ).toEqual([...orderBefore]);
      expect(
        await call("move_lesson", { lessonId: second.id, afterLessonId: third.id }),
      ).toMatchObject({
        id: second.id,
        position: 2,
      });
      expect(await call("move_lesson", { id: second.id, afterLessonId: first.id })).toMatchObject({
        id: second.id,
        position: 1,
      });
      expect(await call("move_lesson", { lessonId: fourth.id })).toMatchObject({
        id: fourth.id,
        position: 0,
      });
      expect(
        await call("move_lesson", { lessonId: fourth.id, afterLessonId: fourth.id }),
      ).toMatchObject({ id: fourth.id, position: 0 });
      expect(await call("list_lessons", { topic: "order" })).toMatchObject([
        { id: fourth.id, position: 0, readAt: null },
        { id: first.id, position: 1, readAt: read.readAt },
        { id: second.id, position: 2 },
        { id: third.id, position: 3 },
      ]);
      expect((await call("get_lesson", { id: first.id })).blocks).toEqual([quiz]);
      expect(
        await call("record_quiz_result", { lessonId: first.id, blockId: "q", answers: [1] }),
      ).toMatchObject({ lessonId: first.id, blockId: "q" });
      const kept = (await call("list_lessons", { topic: "order" })).map(
        (lesson: { id: string }) => lesson.id,
      );
      expect(await other.call("move_lesson", { lessonId: first.id }, true)).toEqual({
        error: "Not found",
      });
      expect(
        (await call("list_lessons", { topic: "order" })).map((lesson: { id: string }) => lesson.id),
      ).toEqual(kept);
    });

    test("delete_lesson removes one Lesson and move_lesson can place it in another Topic", async () => {
      const { call } = await connect();
      const other = await connect();
      await call("upsert_topics", {
        topics: [
          { slug: "source", title: "Source", language: "en" },
          { slug: "target", title: "Target", language: "en" },
          { slug: "russian", title: "Тема", language: "ru" },
        ],
      });
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
      };
      const first = await call("create_lesson", {
        topic: "source",
        title: "First",
        summary: "Keep",
        blocks: [quiz, { type: "theory", id: "note", markdown: "Hello" }],
      });
      expect(first).toMatchObject({
        title: "First",
        topicSlug: "source",
        position: 0,
        blockCount: 2,
        charCount: "Next?".length + "A".length + "B".length + "Hello".length,
        textChars: "Next?".length + "A".length + "B".length + "Hello".length,
        codeChars: 0,
        blockIds: ["q", "note"],
        language: "en",
        revision: 1,
        translation: "original",
      });
      expect(first.updatedAt).toEqual(expect.any(String));
      expect(first).not.toHaveProperty("blocks");
      expect(JSON.stringify(first).length).toBeLessThan(800);
      const second = await call("create_lesson", {
        topic: "source",
        title: "Second",
        blocks: [{ type: "theory", markdown: "Tail" }],
      });
      const anchor = await call("create_lesson", {
        topic: "target",
        title: "Anchor",
        blocks: [],
      });
      const full = await call("create_lesson", {
        topic: "target",
        title: "Full",
        includeBlocks: true,
        blocks: [{ type: "theory", id: "body", markdown: "Shown" }],
      });
      expect(full.blocks).toEqual([{ type: "theory", id: "body", markdown: "Shown" }]);
      expect(full.blockIds).toEqual(["body"]);
      await call("update_lesson", {
        lessonId: first.id,
        language: "ru",
        title: "Первый",
        blocks: [
          { ...quiz, title: "Проверка" },
          { type: "theory", id: "note", markdown: "Привет" },
        ],
      });
      const listed = await call("list_lessons", { topic: "source", language: "ru" });
      expect(listed[0]).toMatchObject({
        id: first.id,
        title: "Первый",
        topicSlug: "source",
        position: 0,
        blockCount: 2,
        charCount: "Проверка".length + "Next?".length + "A".length + "B".length + "Привет".length,
        textChars: "Проверка".length + "Next?".length + "A".length + "B".length + "Привет".length,
        codeChars: 0,
        translation: "up_to_date",
        language: "en",
        readAt: null,
      });
      expect(listed[0]).not.toHaveProperty("blocks");
      expect(listed[1]).toMatchObject({ id: second.id, title: "Second", translation: "missing" });
      const withBlocks = await call("list_lessons", {
        topic: "source",
        language: "ru",
        includeBlocks: true,
      });
      expect(withBlocks[0].blocks[1]).toMatchObject({ id: "note", markdown: "Привет" });
      expect(withBlocks[0].blocks[0]).toMatchObject({
        id: "q",
        questions: [expect.objectContaining({ correctIndex: 0 })],
      });
      const read = await call("mark_lesson_read", { lessonId: first.id });
      await call("record_quiz_result", { lessonId: first.id, blockId: "q", answers: [0] });
      expect(
        await call(
          "move_lesson",
          { lessonId: first.id, topicSlug: "target", afterLessonId: second.id },
          true,
        ),
      ).toEqual({ error: "Not found" });
      expect(await call("list_lessons", { topic: "source" })).toMatchObject([
        { id: first.id, position: 0 },
        { id: second.id, position: 1 },
      ]);
      expect(await call("move_lesson", { lessonId: first.id, topicSlug: "russian" }, true)).toEqual(
        {
          error: "Lesson original language en does not match Topic original language ru",
        },
      );
      expect((await call("get_lesson", { id: first.id })).topicId).toBe(
        (await call("get_topic", { slug: "source" })).topic.id,
      );
      const moved = await call("move_lesson", {
        lessonId: first.id,
        topicSlug: "target",
        afterLessonId: anchor.id,
      });
      expect(moved).toMatchObject({
        id: first.id,
        title: "First",
        topicSlug: "target",
        position: 1,
        blockCount: 2,
        charCount: "Next?".length + "A".length + "B".length + "Hello".length,
        textChars: "Next?".length + "A".length + "B".length + "Hello".length,
        codeChars: 0,
        revision: 1,
        translation: "original",
      });
      expect(moved.url).toContain(`/lessons/${first.id}`);
      expect(moved).not.toHaveProperty("blocks");
      expect(JSON.stringify(moved)).not.toContain("correctIndex");
      expect(JSON.stringify(moved)).not.toContain("Hello");
      const shown = await call("move_lesson", {
        lessonId: first.id,
        topicSlug: "target",
        afterLessonId: anchor.id,
        includeBlocks: true,
      });
      expect(shown.blocks).toEqual([quiz, { type: "theory", id: "note", markdown: "Hello" }]);
      expect(shown.blockCount).toBe(2);
      expect((await call("get_lesson", { id: first.id, language: "ru" })).translation).toBe(
        "up_to_date",
      );
      expect(await call("list_lessons", { topic: "source" })).toMatchObject([
        { id: second.id, position: 0, readAt: null },
      ]);
      expect(await call("list_lessons", { topic: "target" })).toMatchObject([
        { id: anchor.id, position: 0, readAt: null },
        { id: first.id, position: 1, readAt: read.readAt },
        { id: full.id, position: 2, readAt: null },
      ]);
      expect(
        await call("record_quiz_result", { lessonId: first.id, blockId: "q", answers: [1] }),
      ).toMatchObject({ lessonId: first.id, blockId: "q" });
      expect(await other.call("delete_lesson", { lessonId: second.id }, true)).toEqual({
        error: "Not found",
      });
      expect(
        await other.call("move_lesson", { lessonId: first.id, topicSlug: "source" }, true),
      ).toEqual({ error: "Not found" });
      const deleted = await call("delete_lesson", { id: second.id });
      expect(deleted).toMatchObject({
        id: second.id,
        title: "Second",
        topicSlug: "source",
        position: 0,
        blockCount: 1,
        charCount: 4,
      });
      expect(deleted).not.toHaveProperty("blocks");
      expect(await call("get_lesson", { id: second.id }, true)).toEqual({ error: "Not found" });
      expect(await call("list_lessons", { topic: "source" })).toEqual([]);
      expect(await call("get_lesson", { id: first.id, language: "ru" })).toMatchObject({
        title: "Первый",
        translation: "up_to_date",
      });
      expect(
        await call("record_quiz_result", { lessonId: first.id, blockId: "q", answers: [0] }),
      ).toMatchObject({ lessonId: first.id });
    });

    test("move_lesson previews both Topic orders and checks the original Lesson revision", async () => {
      const { call } = await connect();
      await call("upsert_topics", {
        topics: [
          { slug: "source", title: "Source", language: "en" },
          { slug: "target", title: "Target", language: "en" },
          { slug: "other", title: "Other", language: "ru" },
        ],
      });
      const lesson = await call("create_lesson", { topic: "source", title: "First", blocks: [] });
      const second = await call("create_lesson", { topic: "source", title: "Second", blocks: [] });
      await call("create_lesson", { topic: "target", title: "Last", blocks: [] });
      const ref = { lessonId: lesson.id };
      const { revision } = await call("update_lesson", { ...ref, title: "Revised" });
      await call("update_lesson", { ...ref, title: "Translated", language: "ru" });
      const orders = () =>
        Promise.all(
          ["source", "target"].map((topic) => call("list_lessons", { topic, language: "ru" })),
        );
      expect(await call("mark_lesson_read", { id: second.id })).toMatchObject({ mastery: 0 });
      const sourceMastery = async () => (await call("get_topic", { slug: "source" })).mastery.level;
      const before = await orders();
      const move = { ...ref, expectedRevision: revision, topicSlug: "target" };
      for (const dryRun of [true, false]) {
        expect(
          await call("move_lesson", { ...move, dryRun, expectedRevision: lesson.revision }, true),
        ).toEqual({
          error: `Lesson ${lesson.id} is at revision ${revision}, expected ${lesson.revision}`,
        });
        expect(
          await call("move_lesson", { ...move, dryRun, afterLessonId: second.id }, true),
        ).toEqual({ error: "Not found" });
        expect(await call("move_lesson", { ...move, dryRun, topicSlug: "other" }, true)).toEqual({
          error: "Lesson original language en does not match Topic original language ru",
        });
      }
      expect(
        await call("move_lesson", { ...ref, afterLessonId: second.id, dryRun: true }),
      ).toMatchObject({ dryRun: true, position: 1, topicSlug: "source" });
      expect(await call("move_lesson", { ...move, dryRun: true })).toMatchObject({
        dryRun: true,
        position: 0,
        topicSlug: "target",
        revision,
      });
      expect(await orders()).toEqual(before);
      expect(await sourceMastery()).toBe(0);
      expect(await call("move_lesson", move)).toMatchObject({
        position: 0,
        topicSlug: "target",
        revision,
      });
      expect(await sourceMastery()).toBe(1);
      expect((await orders())[1][0]).toMatchObject({
        id: lesson.id,
        translation: "up_to_date",
        revision,
      });
    });

    test("update_track previews a public rename and Translation and checks the original revision", async () => {
      const { call, user } = await connect();
      const { id } = await call("create_track", {
        title: "Writing",
        language: "en",
        slug: fixtureIdentity("writing"),
      });
      await forUser(environment().db, user.id).setTrackVisibility(id, "public", true);
      const read = (language?: string) => call("get_track", { id, language });
      const original = await read();
      const translation = { language: "ru", title: "Translated", description: "Overview" };
      const edit = {
        id,
        slug: fixtureIdentity("revised"),
        availableLanguages: ["en", "ru"],
        translation,
        expectedRevision: original.revision,
      };
      const preview = await call("update_track", { ...edit, dryRun: true });
      expect(preview).toMatchObject({
        dryRun: true,
        title: translation.title,
        slug: edit.slug,
        translation: "up_to_date",
        revision: original.revision,
        updatedAt: original.updatedAt,
        publicUrl: environment().publicOrigin + "/ru/t/" + edit.slug,
      });
      const occupied = await call("create_track", { title: "Occupied" });
      for (const slug of [occupied.slug, "edit"]) {
        const error = await call("update_track", { id, slug }, true);
        expect(await call("update_track", { id, slug, dryRun: true }, true)).toEqual(error);
      }
      expect(await read()).toEqual(original);
      expect((await read("ru")).translation).toBe("missing");
      const saved = await call("update_track", edit);
      expect(saved).toMatchObject({
        slug: edit.slug,
        publicUrl: preview.publicUrl,
        title: translation.title,
        revision: original.revision,
      });
      const title = { id, title: "Revised", expectedRevision: original.revision };
      expect(await call("update_track", { ...title, dryRun: true })).toMatchObject({
        title: title.title,
        revision: original.revision,
        dryRun: true,
      });
      expect(await read("ru")).toEqual(saved);
      const revised = await call("update_track", title);
      expect(revised.revision).toBe(original.revision + 1);
      const stale = await read("ru");
      expect(stale.translation).toBe("stale");
      for (const dryRun of [false, true]) {
        for (const patch of [title, edit]) {
          expect(await call("update_track", { ...patch, dryRun }, true)).toEqual({
            error: `Track ${id} is at revision ${revised.revision}, expected ${original.revision}`,
          });
        }
      }
      expect(await read("ru")).toEqual(stale);
    });

    test("update_topic previews original and translated text and rejects stale revisions", async () => {
      const { call } = await connect();
      const slug = "writing";
      await call("upsert_topics", { topics: [{ slug, title: "Writing", language: "en" }] });
      const read = async (language?: string) => (await call("get_topic", { slug, language })).topic;
      const original = await read();
      const edit = { slug, title: "New title", expectedRevision: original.revision };
      const translation = {
        slug,
        language: "ru",
        title: "Translated",
        expectedRevision: original.revision,
      };
      await call("update_topic", translation);
      const translated = await read("ru");
      expect(await call("update_topic", { ...edit, dryRun: true })).toMatchObject({
        title: edit.title,
        dryRun: true,
        revision: original.revision,
        updatedAt: original.updatedAt,
      });
      expect(
        await call("update_topic", { ...translation, title: "Draft", dryRun: true }),
      ).toMatchObject({
        title: "Draft",
        translation: "up_to_date",
        dryRun: true,
      });
      for (const dryRun of [true, false]) {
        expect(
          await call("update_topic", { ...translation, language: "fr", dryRun }, true),
        ).toEqual({ error: "Translations are only available in ru or en" });
      }
      expect(await read()).toEqual(original);
      expect(await read("ru")).toEqual(translated);
      const saved = await call("update_topic", edit);
      expect(saved).toMatchObject({ title: edit.title, revision: original.revision + 1 });
      const stale = await read("ru");
      expect(stale.translation).toBe("stale");
      for (const dryRun of [true, false]) {
        for (const patch of [edit, translation]) {
          expect(await call("update_topic", { ...patch, dryRun }, true)).toEqual({
            error: `Topic ${original.id} is at revision ${saved.revision}, expected ${original.revision}`,
          });
        }
      }
      expect(await read("ru")).toEqual(stale);
    });

    test("Lesson edits enforce the revision from a content read for writes and previews", async () => {
      const { call } = await connect();
      const track = await call("create_track", { title: "Revisions" });
      await call("upsert_topics", { topics: [{ slug: "writes", title: "Writes" }] });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["writes"] });
      const block = { type: "theory", id: "body", markdown: "Original text" };
      const lesson = await call("create_lesson", {
        topic: "writes",
        title: "Original",
        blocks: [block],
      });
      const read = async () =>
        (await call("get_track_content", { trackId: track.id })).topics[0].lessons[0];
      const first = await read();
      const args = { lessonId: lesson.id, expectedRevision: first.revision, title: "Revised" };
      expect(await call("update_lesson", { ...args, dryRun: true })).toMatchObject({
        title: "Revised",
        dryRun: true,
        revision: first.revision,
        updatedAt: first.updatedAt,
      });
      expect(await read()).toEqual(first);
      await call("update_lesson", args);
      const revised = await read();
      const edits = [
        ["update_lesson", { title: "Stale" }],
        ["edit_lesson_blocks", { ops: [{ op: "delete", blockId: "body" }] }],
        ["update_lesson_block", { blockId: "body", block, language: "en" }],
        ["update_lesson_block", { blockId: "body", block, language: "ru" }],
        ["insert_lesson_block", { block: { type: "theory", markdown: "Stale" } }],
        ["move_lesson_block", { blockId: "body" }],
        ["delete_lesson_block", { blockId: "body" }],
      ] as const;
      for (const [tool, edit] of edits) {
        for (const dryRun of [false, true]) {
          const stale = await call(
            tool,
            { ...edit, lessonId: lesson.id, expectedRevision: first.revision, dryRun },
            true,
          );
          expect(stale).toEqual({ error: `Lesson ${lesson.id} is at revision 2, expected 1` });
        }
      }
      expect(await read()).toEqual(revised);
    });

    test("edit_lesson_blocks applies every op or leaves the Lesson unchanged", async () => {
      const { call, client } = await connect();
      const other = await connect();
      await call("upsert_topics", { topics: [{ slug: "batch", title: "Batch" }] });
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 }],
      };
      const code = { id: "sample", type: "code", language: "js", code: "1" };
      const lesson = await call("create_lesson", {
        topic: "batch",
        title: "Turns",
        includeBlocks: true,
        blocks: [{ type: "theory", markdown: "Hello" }, code, quiz],
      });
      const introId = lesson.blocks[0].id as string;
      const read = await call("mark_lesson_read", { lessonId: lesson.id });
      await call("record_quiz_result", { lessonId: lesson.id, blockId: "q", answers: [1] });
      expect(
        await call(
          "edit_lesson_blocks",
          {
            lessonId: lesson.id,
            ops: [
              { op: "update", blockId: introId, block: { type: "theory", markdown: "Changed" } },
              { op: "delete", blockId: "missing" },
              { op: "insert", block: { type: "theory", markdown: "Nope" } },
            ],
          },
          true,
        ),
      ).toEqual({ error: "Op 1: Not found" });
      expect(await call("get_lesson", { id: lesson.id })).toMatchObject({ blocks: lesson.blocks });
      const edited = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        ops: [
          { op: "update", blockId: introId, block: { type: "theory", markdown: "Changed" } },
          {
            op: "insert",
            block: { type: "callout", id: "note", variant: "tip", markdown: "One pass." },
            afterBlockId: "sample",
          },
          { op: "move", blockId: "q" },
          { op: "delete", blockId: "note" },
        ],
      });
      expect(edited).not.toHaveProperty("blocks");
      expect(edited.blockIds).toEqual(["q", introId, "sample"]);
      expect(edited.blockCount).toBe(3);
      expect(edited.results).toEqual([
        { index: 0, op: "update", blockId: introId },
        { index: 1, op: "insert", blockId: "note" },
        { index: 2, op: "move", blockId: "q" },
        { index: 3, op: "delete", blockId: "note" },
      ]);
      expect(JSON.stringify(edited)).not.toContain("Changed");
      expect(JSON.stringify(edited)).not.toContain("correctIndex");
      expect(edited).not.toHaveProperty("warnings");
      const stored = await call("get_lesson", { id: lesson.id });
      expect(stored.blocks.map((block: { id: string }) => block.id)).toEqual([
        "q",
        introId,
        "sample",
      ]);
      expect(stored.blocks[0]).toEqual(quiz);
      expect(stored.blocks[1]).toEqual({ id: introId, type: "theory", markdown: "Changed" });
      expect(stored.blocks[2]).toEqual(code);
      const revealed = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        includeBlocks: true,
        ops: [{ op: "move", blockId: "q", afterBlockId: "q" }],
      });
      expect(revealed.blocks).toEqual(stored.blocks);
      expect(revealed.blockIds).toEqual(["q", introId, "sample"]);
      const bulky = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        ops: Array.from({ length: MAX_LESSON_BLOCKS - 2 }, (_, index) => ({
          op: "insert",
          block: { type: "theory", id: "b" + index, markdown: "One short idea." },
        })),
      });
      expect(bulky).not.toHaveProperty("blocks");
      expect(bulky.blockCount).toBe(MAX_LESSON_BLOCKS + 1);
      expect(bulky.blockIds).toHaveLength(MAX_LESSON_BLOCKS + 1);
      expect(bulky.warnings).toEqual([expect.stringContaining(`${MAX_LESSON_BLOCKS + 1} Blocks`)]);
      const afterBulky = await call("get_lesson", { id: lesson.id });
      expect(afterBulky.blocks).toHaveLength(MAX_LESSON_BLOCKS + 1);
      expect(await call("mark_lesson_read", { lessonId: lesson.id })).toMatchObject({
        id: read.id,
      });
      expect(
        await call("record_quiz_result", { lessonId: lesson.id, blockId: "q", answers: [0] }),
      ).toMatchObject({ lessonId: lesson.id, blockId: "q" });
      expect(
        await other.call(
          "edit_lesson_blocks",
          {
            lessonId: lesson.id,
            ops: [{ op: "delete", blockId: "q" }],
          },
          true,
        ),
      ).toEqual({ error: "Not found" });
      expect((await call("get_lesson", { id: lesson.id })).blocks).toEqual(afterBulky.blocks);
      expect(
        await call(
          "edit_lesson_blocks",
          {
            lessonId: lesson.id,
            ops: [{ op: "update", blockId: "q", block: { ...quiz, id: "renamed" } }],
          },
          true,
        ),
      ).toEqual({
        error:
          'Op 0: Block id "renamed" does not match blockId "q". Block ids are immutable on update.',
      });
      expect((await call("get_lesson", { id: lesson.id })).blocks).toEqual(afterBulky.blocks);
      const invalid = CallToolResultSchema.parse(
        await client.callTool({
          name: "edit_lesson_blocks",
          arguments: {
            lessonId: lesson.id,
            ops: [
              { op: "delete", blockId: "q" },
              { op: "update", blockId: "q", block: { type: "theory" } },
            ],
          },
        }),
      );
      expect(invalid.isError).toBe(true);
      expect(invalid.content[0]).toMatchObject({
        type: "text",
        text: expect.stringContaining("Invalid arguments for tool edit_lesson_blocks: ops.1:"),
      });
      expect((await call("get_lesson", { id: lesson.id })).blocks).toEqual(afterBulky.blocks);
      const patched = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        dryRun: true,
        ops: [{ op: "patch", blockId: "q", set: { "questions[0].options[1].text": "Beta" } }],
      });
      expect(patched.results).toEqual([
        expect.objectContaining({
          index: 0,
          op: "patch",
          blockId: "q",
          textCharsBefore: "A".length + "B".length + "Next?".length,
          textCharsAfter: "A".length + "Beta".length + "Next?".length,
          textCharsDelta: "Beta".length - "B".length,
          codeCharsDelta: 0,
        }),
      ]);
      expect(patched.textCharsAfter - patched.textCharsBefore).toBe("Beta".length - "B".length);
      expect(patched.codeCharsAfter).toBe(patched.codeCharsBefore);
      expect((await call("get_lesson", { id: lesson.id })).blocks).toEqual(afterBulky.blocks);
      const saved = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        ops: [{ op: "patch", blockId: "q", set: { "questions[0].options[1].text": "Beta" } }],
      });
      expect(saved.results).toEqual([{ index: 0, op: "patch", blockId: "q" }]);
      expect(saved).not.toHaveProperty("textCharsBefore");
      const question = (await call("get_lesson", { id: lesson.id })).blocks.find(
        (block: { id: string }) => block.id === "q",
      );
      expect(question.questions[0]).toMatchObject({
        options: [{ text: "A" }, { text: "Beta" }],
        correctIndex: 1,
        prompt: "Next?",
      });
      expect(
        await call(
          "edit_lesson_blocks",
          {
            lessonId: lesson.id,
            ops: [{ op: "patch", blockId: "q", set: { "questions[0].options[9]": "Nope" } }],
          },
          true,
        ),
      ).toEqual({
        error: 'Op 0: Patch path "questions[0].options[9]" does not exist',
      });
      expect(
        (await call("get_lesson", { id: lesson.id })).blocks.find(
          (block: { id: string }) => block.id === "q",
        ).questions[0].options,
      ).toEqual([{ text: "A" }, { text: "Beta" }]);
    });

    test("dryRun previews Lesson limits and failOnWarning rejects crossing a limit in either mode", async () => {
      const { call, user, seedBlocks } = await connect();
      const db = environment().db;
      await call("upsert_topics", {
        topics: [{ slug: "limits", title: "Limits", language: "en" }],
      });
      const exercise = {
        id: "try",
        type: "exercise",
        prompt: "Change the score.",
        starterCode: "let score = 1",
        solution: "let score = 2",
      };
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
      };
      const lesson = await call("create_lesson", {
        topic: "limits",
        title: "Size",
        blocks: [],
      });
      await seedBlocks(lesson.id, [exercise, quiz]);
      const before = await call("get_lesson", { id: lesson.id });
      const nextSolution = "let score = 20";
      const code = { id: "c1", type: "code", language: "js", code: "const a = 1" };
      const exerciseCodeChars = exercise.starterCode.length + exercise.solution.length;
      const prospective = [code, { ...exercise, solution: nextSolution }, quiz];
      const counts = lessonCharCounts(prospective);
      const preview = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        dryRun: true,
        ops: [
          { op: "update", blockId: "try", block: { ...exercise, solution: nextSolution } },
          { op: "insert", block: code },
        ],
      });
      expect(preview).toMatchObject({
        dryRun: true,
        id: lesson.id,
        title: "Size",
        topicSlug: "limits",
        position: 0,
        blockCount: 3,
        charCount: counts.textChars,
        textChars: counts.textChars,
        codeChars: counts.codeChars,
        textCharsBefore: lessonCharCounts([exercise, quiz]).textChars,
        textCharsAfter: counts.textChars,
        codeCharsBefore: exerciseCodeChars,
        codeCharsAfter: counts.codeChars,
        codeBlockCount: 1,
        blockIds: ["c1", "try", "q"],
        revision: before.revision,
        results: [
          {
            index: 0,
            op: "update",
            blockId: "try",
            ...lessonCharChange(
              lessonCharCounts([exercise]),
              lessonCharCounts([{ ...exercise, solution: nextSolution }]),
            ),
          },
          {
            index: 1,
            op: "insert",
            blockId: "c1",
            ...lessonCharChange(undefined, lessonCharCounts([code])),
          },
        ],
      });
      expect(preview.codeChars).toBe(
        exercise.starterCode.length + nextSolution.length + code.code.length,
      );
      expect(preview.charCount).toBe(preview.textChars);
      expect(preview).not.toHaveProperty("blocks");
      expect(preview).not.toHaveProperty("warnings");
      const compact = JSON.stringify(preview);
      expect(compact).not.toContain("let score");
      expect(compact).not.toContain("starterCode");
      expect(compact).not.toContain("correctIndex");
      const shown = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        dryRun: true,
        includeBlocks: true,
        ops: [
          { op: "update", blockId: "try", block: { ...exercise, solution: nextSolution } },
          { op: "insert", block: code },
        ],
      });
      expect(shown.blocks).toEqual(prospective);
      expect(shown.dryRun).toBe(true);
      expect(await call("get_lesson", { id: lesson.id })).toEqual(before);
      expect(
        await call(
          "edit_lesson_blocks",
          {
            lessonId: lesson.id,
            dryRun: true,
            ops: [
              { op: "update", blockId: "try", block: { ...exercise, solution: nextSolution } },
              { op: "delete", blockId: "missing" },
            ],
          },
          true,
        ),
      ).toEqual({ error: "Op 1: Not found" });
      expect(await call("get_lesson", { id: lesson.id })).toEqual(before);

      await call("update_lesson", {
        lessonId: lesson.id,
        language: "ru",
        title: "Размер",
        blocks: [{ ...exercise, prompt: "Измените счёт." }, quiz],
      });
      expect((await call("get_lesson", { id: lesson.id, language: "ru" })).translation).toBe(
        "up_to_date",
      );
      const translated = await db.$client.query(
        "select blocks, source_revision, updated_at from lesson_translations where lesson_id = $1 and user_id = $2",
        [lesson.id, user.id],
      );
      const stamped = await call("get_lesson", { id: lesson.id });
      await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        dryRun: true,
        ops: [{ op: "update", blockId: "try", block: { ...exercise, prompt: "Changed prompt." } }],
      });
      expect(await call("get_lesson", { id: lesson.id })).toMatchObject({
        revision: stamped.revision,
        updatedAt: stamped.updatedAt,
        blocks: stamped.blocks,
      });
      expect((await call("get_lesson", { id: lesson.id, language: "ru" })).translation).toBe(
        "up_to_date",
      );
      const previewPrompt = "ПРЕВЬЮ-ТЕКСТ-КОТОРОГО-НЕТ";
      const translatedPreview = await call("update_lesson_block", {
        lessonId: lesson.id,
        blockId: "try",
        language: "ru",
        dryRun: true,
        block: { ...exercise, prompt: previewPrompt },
      });
      expect(translatedPreview).toMatchObject({
        dryRun: true,
        translation: "up_to_date",
        charCount: lessonTextLength([{ ...exercise, prompt: previewPrompt }, quiz]),
        textChars: lessonTextLength([{ ...exercise, prompt: previewPrompt }, quiz]),
        codeChars: exerciseCodeChars,
        codeBlockCount: 0,
      });
      expect(translatedPreview).not.toHaveProperty("blocks");
      expect(JSON.stringify(translatedPreview)).not.toContain(previewPrompt);
      expect(
        (
          await db.$client.query(
            "select blocks, source_revision, updated_at from lesson_translations where lesson_id = $1 and user_id = $2",
            [lesson.id, user.id],
          )
        ).rows,
      ).toEqual(translated.rows);
      expect((await call("get_lesson", { id: lesson.id, language: "ru" })).blocks[0].prompt).toBe(
        "Измените счёт.",
      );

      const rejected = await call(
        "edit_lesson_blocks",
        {
          lessonId: lesson.id,
          failOnWarning: true,
          ops: Array.from({ length: MAX_LESSON_BLOCKS }, (_, index) => ({
            op: "insert",
            block: { type: "theory", id: "t" + index, markdown: "Idea." },
          })),
        },
        true,
      );
      expect(rejected.error).toContain(`${MAX_LESSON_BLOCKS + 2} Blocks`);
      expect(await call("get_lesson", { id: lesson.id })).toMatchObject({
        revision: stamped.revision,
        updatedAt: stamped.updatedAt,
        blocks: stamped.blocks,
      });
      const codes = Array.from({ length: MAX_LESSON_CODE_BLOCKS + 1 }, (_, index) => ({
        op: "insert",
        block: { type: "code", id: "k" + index, language: "js", code: "const n = 1" },
      }));
      const sized = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        dryRun: true,
        ops: codes,
      });
      expect(sized.codeBlockCount).toBe(MAX_LESSON_CODE_BLOCKS + 1);
      expect(sized.warnings).toEqual([
        expect.stringContaining(`${MAX_LESSON_CODE_BLOCKS + 1} Code Blocks`),
      ]);
      expect(sized).not.toHaveProperty("blocks");
      for (const dryRun of [true, false]) {
        expect(
          await call(
            "edit_lesson_blocks",
            { lessonId: lesson.id, dryRun, failOnWarning: true, ops: codes },
            true,
          ),
        ).toEqual({ error: sized.warnings[0] });
      }
      const huge = "y".repeat(MAX_LESSON_TEXT_LENGTH + 1);
      const textPreview = await call("update_lesson_block", {
        lessonId: lesson.id,
        blockId: "try",
        dryRun: true,
        block: { ...exercise, prompt: huge },
      });
      expect(textPreview.charCount).toBeGreaterThan(MAX_LESSON_TEXT_LENGTH);
      expect(textPreview.textChars).toBe(textPreview.charCount);
      expect(textPreview.codeChars).toBe(exerciseCodeChars);
      expect(textPreview.warnings).toEqual([expect.stringContaining("characters of text")]);
      expect(textPreview).not.toHaveProperty("blocks");
      expect(JSON.stringify(textPreview).length).toBeLessThan(2000);
      expect(
        await call(
          "update_lesson_block",
          {
            lessonId: lesson.id,
            blockId: "try",
            failOnWarning: true,
            block: { ...exercise, prompt: huge },
          },
          true,
        ),
      ).toEqual({ error: expect.stringContaining("characters of text") });
      const commented = `// keep this comment\n${"x".repeat(MAX_LESSON_CODE_LENGTH)}`;
      const codePreview = await call("insert_lesson_block", {
        lessonId: lesson.id,
        dryRun: true,
        block: { type: "code", language: "js", code: commented, explanation: "Why it waits." },
      });
      expect(codePreview.codeChars).toBe(exerciseCodeChars + commented.length);
      expect(codePreview.textChars).toBeLessThanOrEqual(MAX_LESSON_TEXT_LENGTH);
      expect(codePreview.warnings).toEqual([expect.stringContaining("characters of code")]);
      expect(codePreview).not.toHaveProperty("blocks");
      expect(JSON.stringify(codePreview)).not.toContain(commented);
      expect(
        await call(
          "insert_lesson_block",
          {
            lessonId: lesson.id,
            failOnWarning: true,
            block: { type: "code", language: "js", code: commented },
          },
          true,
        ),
      ).toEqual({ error: expect.stringContaining("characters of code") });
      const fitted = await call("insert_lesson_block", {
        lessonId: lesson.id,
        dryRun: true,
        block: {
          type: "code",
          language: "js",
          code: "x".repeat(MAX_LESSON_CODE_LENGTH - exerciseCodeChars),
        },
      });
      expect(fitted.codeChars).toBe(MAX_LESSON_CODE_LENGTH);
      expect(fitted.warnings ?? []).not.toEqual(
        expect.arrayContaining([expect.stringContaining("characters of code")]),
      );
      const inserted = await call("insert_lesson_block", {
        lessonId: lesson.id,
        dryRun: true,
        block: { type: "callout", variant: "tip", markdown: "Keep it short." },
      });
      expect(inserted.dryRun).toBe(true);
      expect(inserted).not.toHaveProperty("blocks");
      expect(inserted.blockIds).toHaveLength(3);
      expect(inserted.blockIds[0]).toMatch(/^[0-9a-f-]{36}$/);
      expect(
        await call("move_lesson_block", { lessonId: lesson.id, blockId: "q", dryRun: true }),
      ).toMatchObject({
        dryRun: true,
        blockIds: ["q", "try"],
        blockCount: 2,
      });
      expect(await call("get_lesson", { id: lesson.id })).toMatchObject({
        revision: stamped.revision,
        updatedAt: stamped.updatedAt,
        blocks: stamped.blocks,
      });
      const tagged = await call("update_lesson_block", {
        lessonId: lesson.id,
        blockId: "try",
        failOnWarning: true,
        block: { ...exercise, prompt: "Use <App> here." },
      });
      expect(tagged.blocks[0].prompt).toBe("Use <App> here.");
      expect(tagged.warnings).toEqual([expect.stringContaining("tag")]);
      expect(tagged.revision).toBe(stamped.revision + 1);
    });

    test("a guarded Quiz edit previews and saves with the existing Block-count warning", async () => {
      const { call } = await connect();
      const topic = "quiz-edits";
      await call("upsert_topics", { topics: [{ slug: topic, title: "Quiz edits" }] });
      const quiz = {
        type: "quiz",
        id: "output",
        questions: [{ prompt: "Next?", options: [{ text: "0" }, { text: "1" }], correctIndex: 1 }],
      };
      const lesson = await call("create_lesson", {
        topic,
        title: "Output",
        blocks: [
          ...Array.from({ length: MAX_LESSON_BLOCKS }, () => ({
            type: "theory",
            markdown: "Idea.",
          })),
          quiz,
        ],
      });
      const lessonId = lesson.id;
      const code = { language: "js", source: "console.log(1)" };
      const prompt = "What will this print?";
      const edit = {
        lessonId,
        expectedRevision: lesson.revision,
        failOnWarning: true,
        ops: [
          {
            op: "patch",
            blockId: quiz.id,
            set: { "questions[0].code": code, "questions[0].prompt": prompt },
          },
        ],
      };
      const before = await call("get_lesson", { lessonId });
      expect(lesson.warnings).toEqual([expect.stringContaining(`${MAX_LESSON_BLOCKS + 1} Blocks`)]);
      expect(await call("edit_lesson_blocks", { ...edit, dryRun: true })).toMatchObject({
        warnings: lesson.warnings,
        revision: lesson.revision,
      });
      expect(await call("get_lesson", { lessonId })).toEqual(before);
      expect(await call("edit_lesson_blocks", edit)).toMatchObject({
        warnings: lesson.warnings,
        revision: lesson.revision + 1,
      });
      const saved = await call("get_lesson", { lessonId });
      expect(saved.blocks.at(-1).questions[0]).toMatchObject({ code, prompt });
      for (const dryRun of [true, false]) {
        const rejected = await call(
          "insert_lesson_block",
          {
            lessonId,
            block: { type: "theory", markdown: "More." },
            dryRun,
            failOnWarning: true,
          },
          true,
        );
        expect(rejected.error).toContain(`${MAX_LESSON_BLOCKS + 2} Blocks`);
        expect(await call("get_lesson", { lessonId })).toEqual(saved);
      }
    });

    test("Lesson count and untaught Quiz terms warn without blocking publication", async () => {
      const { call, user } = await connect();
      await finishOnboarding(user.id);
      await environment().db.transaction((tx) => recordTermsAcceptance(tx, user.id, "publish"));
      const track = await call("create_track", {
        title: "Pace",
        slug: fixtureIdentity("pace"),
        description: "Learn how one timer runs after the current task.",
      });
      const ids = await call("upsert_topics", {
        topics: [{ slug: "timers", title: "Timers" }],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["timers"] });
      const lesson = await call("create_lesson", {
        topic: "timers",
        title: "Delay",
        blocks: [
          { type: "theory", markdown: "A timer runs after the current task." },
          {
            type: "quiz",
            id: "q",
            questions: [
              { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
              {
                prompt: "Where?",
                options: [{ text: "FIFO queue" }, { text: "Stack" }],
                correctIndex: 0,
              },
            ],
          },
        ],
      });
      const report = await call("check_track", { trackId: track.id });
      expect(report.ok).toBe(true);
      expect(report.issues).toEqual([
        expect.objectContaining({
          code: "topic_lesson_count",
          severity: "warning",
          slugs: ["timers"],
          topicId: ids.timers,
          message: expect.stringMatching(/1 Lesson/),
        }),
        expect.objectContaining({ code: "track_audience_missing", severity: "warning", slugs: [] }),
        expect.objectContaining({
          code: "topic_objectives_missing",
          severity: "warning",
          slugs: ["timers"],
          topicId: ids.timers,
        }),
        expect.objectContaining({
          code: "quiz_term_not_taught",
          severity: "warning",
          slugs: ["timers"],
          topicId: ids.timers,
          lessonId: lesson.id,
          blockId: "q",
          questionIndex: 1,
          optionIndex: 0,
          patchPath: "questions[1].options[0].text",
          message: expect.stringMatching(/Quiz question 2.*FIFO.*option 1/),
        }),
        expect.objectContaining({ code: "track_without_links", slugs: [] }),
        expect.objectContaining({ code: "topic_without_diagram", topicId: ids.timers }),
        expect.objectContaining({
          code: "lesson_too_short",
          lessonId: lesson.id,
          severity: "warning",
        }),
      ]);
      expect(report.issues[0].message).toMatch(/2–6/);
      expect(
        await call("set_track_visibility", { trackId: track.id, visibility: "public" }),
      ).toMatchObject({ visibility: "public" });
    });

    test("create_lesson and update_lesson warn when a Lesson exceeds the recommended size", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "pace", title: "Pace" }] });
      const bulky = Array.from({ length: MAX_LESSON_BLOCKS + 1 }, (_, index) => ({
        type: "theory",
        id: "b" + index,
        markdown: "One short idea.",
      }));
      const created = await call("create_lesson", {
        topic: "pace",
        title: "Too many",
        blocks: bulky,
      });
      expect(created).not.toHaveProperty("blocks");
      expect(created.blockCount).toBe(MAX_LESSON_BLOCKS + 1);
      expect(created.blockIds).toHaveLength(MAX_LESSON_BLOCKS + 1);
      expect(created.warnings).toEqual([
        expect.stringContaining(`${MAX_LESSON_BLOCKS + 1} Blocks`),
      ]);
      expect((await call("get_lesson", { id: created.id })).blocks).toHaveLength(
        MAX_LESSON_BLOCKS + 1,
      );
      const verbose = [
        { type: "theory", id: "long", markdown: "y".repeat(MAX_LESSON_TEXT_LENGTH + 1) },
      ];
      expect((await call("update_lesson", { id: created.id, blocks: verbose })).warnings).toEqual([
        expect.stringContaining(`${MAX_LESSON_TEXT_LENGTH + 1} characters`),
      ]);
      const codes = Array.from({ length: MAX_LESSON_CODE_BLOCKS + 1 }, (_, index) => ({
        type: "code",
        id: "c" + index,
        language: "js",
        code: "const n = 1",
      }));
      expect((await call("update_lesson", { id: created.id, blocks: codes })).warnings).toEqual([
        expect.stringContaining(`${MAX_LESSON_CODE_BLOCKS + 1} Code Blocks`),
      ]);
      expect(await call("get_lesson", { id: created.id })).not.toHaveProperty("warnings");
    });

    test("foreign and absent references give identical errors and every Tool preserves the other Owner's rows", async () => {
      const a = await connect();
      const b = await connect();
      const bIds = await b.call("upsert_topics", {
        topics: [
          { slug: "private", title: "Private" },
          { slug: "shared", title: "Same slug" },
        ],
      });
      const track = await b.call("create_track", { title: "Private Track" });
      await b.call("update_profile", { stack: ["Private"] });
      await b.call("attach_topics_to_track", { trackId: track.id, slugs: ["shared", "private"] });
      await b.call("add_edges", { edges: [{ from: "shared", to: "private" }] });
      const blocks = [
        {
          id: "quiz",
          type: "quiz",
          questions: [{ prompt: "Pick", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
        },
        {
          type: "exercise",
          id: "prediction",
          kind: "predict",
          prompt: "What runs first?",
          solution: "A",
        },
      ];
      const lesson = await b.call("create_lesson", {
        topic: "private",
        title: "Private Lesson",
        blocks: [],
      });
      await b.seedBlocks(lesson.id, blocks);
      const submission = { blockId: "quiz", answers: [0], submissionId: randomUUID() };
      await b.call("record_quiz_result", { lessonId: lesson.id, ...submission });
      await b.call("mark_lesson_read", { lessonId: lesson.id });
      await b.call("set_mastery", { topic: "private", level: 4 });
      const grill = (await b.call("start_grill", { title: "Private Grill" })).session;
      const [question] = await b.call("add_grill_questions", {
        sessionId: grill.id,
        questions: [{ prompt: "Private?", topic: "private" }],
      });
      await b.call("submit_grill_answer", { questionId: question.id, answer: "Private answer" });
      await b.call("judge_grill_answer", { questionId: question.id, verdict: "weak" });
      const db = environment().db;
      await db.$client.query("update review_items set due_at = now() where user_id=$1", [
        b.user.id,
      ]);
      async function snapshot() {
        const tables = [
          "profiles",
          "tracks",
          "topics",
          "track_topics",
          "topic_edges",
          "lessons",
          "lesson_progress",
          "quiz_attempts",
          "exercise_attempts",
          "topic_mastery",
          "review_items",
          "grill_sessions",
          "grill_questions",
        ];
        return Promise.all(
          tables.map(
            async (table) =>
              (
                await db.$client.query(`select * from ${table} where user_id=$1 order by id`, [
                  b.user.id,
                ])
              ).rows,
          ),
        );
      }
      const exercise = { blockId: "prediction", answer: "My prediction" };
      const attempt = await b.call("submit_exercise_attempt", {
        lessonId: lesson.id,
        track: track.slug,
        ...exercise,
      });
      expect(attempt).toMatchObject({
        ...exercise,
        id: expect.any(String),
        lessonId: lesson.id,
        trackId: track.id,
        assessment: null,
      });
      expect(attempt).not.toHaveProperty("userId");
      for (const invalid of [
        { blockId: "missing" },
        { blockId: "quiz" },
        { track: randomUUID() },
      ]) {
        expect(
          await b.call("submit_exercise_attempt", { id: lesson.id, ...exercise, ...invalid }, true),
        ).toEqual({ error: "Not found" });
      }
      expect((await b.call("get_progress")).recentExerciseAttempts).toEqual([attempt]);
      const before = await snapshot();
      expect(await a.call("list_topics")).toEqual([]);
      expect(await a.call("list_due_reviews")).toEqual([]);
      expect(await a.call("list_grills")).toEqual([]);
      expect(await a.call("get_grill_candidates")).toEqual([]);
      expect(await a.call("get_progress")).toEqual({
        masteryDistribution: [0, 0, 0, 0, 0],
        perTopic: [],
        perTrack: [],
        dueReviewsCount: 0,
        recentQuizAttempts: [],
        recentExerciseAttempts: [],
        openGrills: [],
      });
      expect((await a.call("get_guide")).state).toEqual({
        onboarded: false,
        tracks: 0,
        topics: 0,
        dueReviews: 0,
        openGrills: 0,
      });
      const { shared } = await a.call("upsert_topics", {
        topics: [
          { slug: "shared", title: "My version" },
          { slug: "other", title: "Other" },
        ],
      });
      expect(shared).not.toBe(bIds.shared);
      const ownLesson = await a.call("create_lesson", {
        topic: "shared",
        title: "My Quiz",
        blocks: [],
      });
      await a.seedBlocks(ownLesson.id, blocks);
      expect(
        await a.call("record_quiz_result", { lessonId: ownLesson.id, ...submission }),
      ).toMatchObject({
        lessonId: ownLesson.id,
        correct: 1,
      });
      const mine = await a.call("create_track", { title: "Mine" });
      const mineGrill = (await a.call("start_grill", { title: "Mine" })).session;
      const missing = randomUUID();
      for (const foreign of [true, false]) {
        const topic = foreign ? bIds.private : missing;
        const slug = foreign ? "private" : "absent";
        const lessonId = foreign ? lesson.id : missing;
        const trackId = foreign ? track.id : missing;
        const questionId = foreign ? question.id : missing;
        const sessionId = foreign ? grill.id : missing;
        for (const missingSlugs of [[slug], [slug, "another"]]) {
          expect(
            await a.call(
              "add_edges",
              {
                edges: [
                  { from: "shared", to: "other" },
                  ...missingSlugs.map((to) => ({ from: "shared", to })),
                ],
              },
              true,
            ),
          ).toEqual({ error: "Missing Topic slugs: " + missingSlugs.join(", ") });
        }
        const cases: [string, Record<string, unknown>][] = [
          ["get_track", { slug: foreign ? track.slug : "absent" }],
          ["get_guide", { track: trackId }],
          ["get_guide", { track: foreign ? track.slug : "absent" }],
          ["delete_track", { id: trackId }],
          ["delete_track", { slug: foreign ? track.slug : "absent" }],
          ["delete_topic", { id: topic }],
          ["delete_topic", { slug }],
          ["update_topic", { id: topic, title: "X" }],
          ["update_topic", { slug, summary: null }],
          ["update_track", { slug: foreign ? track.slug : "absent", title: "X" }],
          ["get_topic", { id: topic }],
          ["get_topic", { slug }],
          ["remove_edge", { from: "shared", to: slug }],
          ["attach_topics_to_track", { trackId, slugs: ["shared"] }],
          ["attach_topics_to_track", { trackId: mine.id, slugs: ["shared", slug] }],
          ["detach_topic_from_track", { trackId, slug: "shared" }],
          ["detach_topic_from_track", { trackId: mine.id, slug }],
          ["get_track_graph", { trackId }],
          ["get_track_graph", { track: trackId }],
          ["get_track_graph", { track: foreign ? track.slug : "absent" }],
          ["search_track_content", { trackId, query: "text" }],
          ["get_track_content", { trackId }],
          ["get_track_content", { track: trackId }],
          ["get_track_content", { track: foreign ? track.slug : "absent" }],
          ["check_track", { trackId }],
          ["check_track", { track: trackId }],
          ["check_track", { track: foreign ? track.slug : "absent" }],
          ["get_translation_status", { trackId }],
          ["get_translation_status", { track: trackId }],
          ["get_translation_status", { track: foreign ? track.slug : "absent" }],
          ["create_lesson", { topic, title: "X", blocks: [] }],
          ["list_lessons", { topic }],
          ["get_lesson", { lessonId }],
          ["update_lesson", { lessonId, title: "X" }],
          [
            "update_lesson_block",
            { lessonId, blockId: "quiz", block: { type: "theory", markdown: "X" } },
          ],
          ["insert_lesson_block", { lessonId, block: { type: "theory", markdown: "X" } }],
          ["delete_lesson_block", { lessonId, blockId: "quiz" }],
          ["move_lesson_block", { lessonId, blockId: "quiz", afterBlockId: "quiz" }],
          ["delete_lesson", { lessonId }],
          ["move_lesson", { lessonId, afterLessonId: lessonId }],
          ["move_lesson", { lessonId, topicId: topic }],
          ["move_lesson", { lessonId, topicSlug: slug }],
          ["edit_lesson_blocks", { lessonId, ops: [{ op: "delete", blockId: "quiz" }] }],
          [
            "edit_lesson_blocks",
            {
              lessonId,
              ops: [{ op: "patch", blockId: "quiz", set: { "questions[0].prompt": "X" } }],
            },
          ],
          ["mark_lesson_read", { lessonId }],
          ["record_quiz_result", { lessonId, ...submission }],
          ["submit_exercise_attempt", { lessonId, ...exercise }],
          ["set_mastery", { topic, level: 1 }],
          ["record_review_result", { topic, verdict: "partial" }],
          ["start_grill", { trackId, title: "X" }],
          ["get_grill_candidates", { trackId }],
          ["add_grill_questions", { sessionId, questions: [{ prompt: "X" }] }],
          [
            "add_grill_questions",
            {
              sessionId: mineGrill.id,
              questions: [{ prompt: "Valid first" }, { prompt: "X", topic }],
            },
          ],
          ["get_grill", { sessionId }],
          ["update_grill", { sessionId, title: "Foreign rename" }],
          ["finish_grill", { sessionId }],
          ["submit_grill_answer", { questionId, answer: "X" }],
          ["judge_grill_answer", { questionId, verdict: "strong" }],
        ];
        for (const [name, args] of cases)
          expect(await a.call(name, args, true), name).toEqual({ error: "Not found" });
      }
      expect((await a.call("get_grill", { sessionId: mineGrill.id })).questions).toEqual([]);
      expect((await a.call("get_track_graph", { trackId: mine.id })).topics).toEqual([]);
      const emptyDescription = {
        code: "short_track_description",
        severity: "warning",
        slugs: [],
        message: "Track description is empty.",
      };
      expect(await a.call("check_track", { trackId: mine.id })).toEqual({
        ok: true,
        issues: [emptyDescription],
      });
      expect(
        await a.call("check_track", {
          track: mine.slug,
          proposedEdges: [{ from: "shared", to: "private" }],
        }),
      ).toEqual({
        ok: false,
        issues: [
          {
            code: "unknown_slug",
            severity: "error",
            slugs: ["private"],
            message: "Proposed TopicEdge references unknown slug private.",
          },
          {
            code: "unknown_slug",
            severity: "error",
            slugs: ["shared"],
            message: "Proposed TopicEdge references unknown slug shared.",
          },
          emptyDescription,
        ],
      });
      expect((await a.call("get_topic", { slug: "shared" })).dependents).toEqual([]);
      const sameSlug = await a.call("create_track", { title: track.title });
      expect(sameSlug.slug).toBe(track.slug);
      expect(await a.call("delete_track", { slug: track.slug })).toEqual({ id: sameSlug.id });
      expect(await a.call("delete_topic", { slug: "shared" })).toEqual({ id: shared });
      expect(await snapshot()).toEqual(before);
    });

    test("rejects invalid Blocks, slugs, Verdicts, unexpected nested fields and oversized batches", async () => {
      const { client } = await connect();
      const id = randomUUID();
      const topic = { slug: "sql", title: "SQL" };
      const edge = { from: "sql", to: "index" };
      const question = { prompt: "Explain" };
      const assessment = { lessonId: id, blockId: "x", attemptId: id, assessment: "partly" };
      const cases: [string, Record<string, unknown>][] = [
        [
          "create_lesson",
          { topic: "sql", title: "X", blocks: [{ type: "exercise", id: "x", prompt: "Try" }] },
        ],
        [
          "update_lesson",
          { lessonId: id, blocks: [{ type: "theory", id: "x", markdown: "X", userId: id }] },
        ],
        ["upsert_topics", { topics: [{ ...topic, slug: "SQL" }] }],
        ["upsert_topics", { topics: Array(101).fill(topic) }],
        ["add_edges", { edges: Array(201).fill(edge) }],
        ["add_edges", { edges: [{ from: "sql", to: "sql" }] }],
        ["add_grill_questions", { sessionId: id, questions: Array(31).fill(question) }],
        ["add_grill_questions", { sessionId: id, questions: [{ ...question, ownerId: id }] }],
        ["start_grill", { title: "   " }],
        ["update_grill", { sessionId: id, title: "   " }],
        ["update_grill", { sessionId: id, title: "Title", ownerId: id }],
        ["judge_grill_answer", { questionId: id, verdict: "excellent" }],
        ["record_review_result", { topic: "sql", verdict: "wrong" }],
        ["submit_exercise_attempt", { lessonId: id, blockId: "x", answer: "" }],
        ["submit_exercise_attempt", { lessonId: id, blockId: "x", answer: "  " }],
        ["submit_exercise_attempt", { lessonId: id, blockId: "x", answer: "x".repeat(10001) }],
        [
          "submit_exercise_attempt",
          { lessonId: id, blockId: "x", answer: "A", submissionId: "bad" },
        ],
        [
          "submit_exercise_attempt",
          { lessonId: id, blockId: "x", answer: "A", serverVerified: true },
        ],
        ["assess_exercise_attempt", { ...assessment, assessmentMethod: "verified" }],
        ["assess_exercise_attempt", { ...assessment, feedback: "x".repeat(5001) }],
        ["assess_exercise_attempt", { ...assessment, evidence: "x".repeat(5001) }],
        [
          "assess_exercise_attempt",
          { lessonId: id, blockId: "x", attemptId: id, assessment: "strong" },
        ],
        [
          "record_quiz_result",
          { lessonId: id, blockId: "q", answers: [{ choice: 0, reasoning: "A guess" }] },
        ],
        [
          "record_quiz_result",
          { lessonId: id, blockId: "q", answers: [{ unknown: true, reasoning: "A gap" }] },
        ],
        ["set_mastery", { topic: "sql", level: 5 }],
        ["update_profile", { yearsOfExperience: 61 }],
        ["get_track_content", { trackId: id, limit: 0 }],
        ["get_track_content", { trackId: id, topicSlugs: [] }],
        ["get_track_content", { trackId: id, blockTypes: ["quiz", "quiz"] }],
        ["get_track_content", { trackId: id, cursor: "next" }],
        ["search_track_content", { trackId: id, query: "a".repeat(257), regex: true }],
        ["get_track_content", { trackId: id, blockTypes: ["not-a-block"] }],
        ["check_track", { track: "runtime", proposedEdges: Array(201).fill(edge) }],
        ["get_track", {}],
        ["get_track", { id, slug: "ambiguous" }],
        ["get_topic", {}],
        ["get_topic", { id, slug: "sql" }],
        ["delete_track", {}],
        ["delete_topic", { id, slug: "sql" }],
        ["delete_topic", { id, ownerId: id }],
        ["update_topic", { title: "X" }],
        ["get_lesson", {}],
        ["update_lesson", { id, lessonId: randomUUID(), title: "X" }],
        ["update_lesson_block", { lessonId: id, blockId: "x", block: { type: "theory" } }],
        [
          "update_lesson_block",
          { lessonId: id, blockId: "x", block: { type: "theory", markdown: "X", userId: id } },
        ],
        [
          "insert_lesson_block",
          { lessonId: id, block: { type: "theory", id: "a/b", markdown: "X" } },
        ],
        ["delete_lesson_block", { blockId: "x" }],
        ["move_lesson_block", { lessonId: id, id, blockId: "x" }],
        ["move_lesson", { lessonId: id, afterLessonId: null }],
        ["move_lesson", { id, lessonId: id }],
        ["move_lesson", { lessonId: id, topicId: id, topicSlug: "sql" }],
        ["delete_lesson", {}],
        ["delete_lesson", { id, lessonId: id }],
        ["edit_lesson_blocks", { lessonId: id, ops: [] }],
        [
          "edit_lesson_blocks",
          {
            lessonId: id,
            ops: Array.from({ length: MAX_LESSON_BLOCK_OPS + 1 }, () => ({
              op: "delete",
              blockId: "x",
            })),
          },
        ],
        [
          "edit_lesson_blocks",
          {
            lessonId: id,
            ops: [
              { op: "delete", blockId: "x" },
              { op: "update", blockId: "x", block: { type: "theory" } },
            ],
          },
        ],
        ["mark_lesson_read", {}],
        ["list_lessons", { id, topic: "sql" }],
        ["create_lesson", { id: "sql", title: "X", blocks: [] }],
      ];
      for (const [name, args] of cases) {
        const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
        expect(result.isError, name).toBe(true);
        expect(result.content[0], name).toMatchObject({
          type: "text",
          text: expect.stringContaining("Invalid arguments"),
        });
      }
    });

    test("lesson translations keep structure, reject broken quizzes, and stay isolated", async () => {
      const { call, user } = await connect();
      const other = await connect();
      const code = {
        type: "code",
        id: "sample",
        title: "Loop",
        language: "js",
        code: "for (;;) {}",
        explanation: "Runs until stopped.",
      };
      const quiz = {
        type: "quiz",
        id: "check",
        title: "Check",
        questions: [
          {
            prompt: "Which stops?",
            options: [{ text: "break" }, { text: "continue" }],
            correctIndex: 0,
            explanation: "break leaves the loop.",
          },
        ],
      };
      const track = await call("create_track", { title: "Циклы", language: "ru" });
      await call("update_track", {
        id: track.id,
        availableLanguages: ["ru", "en"],
        translation: { language: "en", title: "Loops", description: "How loops stop." },
      });
      await call("upsert_topics", {
        language: "ru",
        topics: [{ slug: "loops", title: "Циклы", summary: "Как остановить цикл." }],
      });
      const lesson = await call("create_lesson", {
        topic: "loops",
        title: "Остановка",
        summary: "break и continue",
        blocks: [code, quiz],
      });
      expect(lesson).toMatchObject({ language: "ru", revision: 1, translation: "original" });
      const translated = await call("update_lesson_block", {
        lessonId: lesson.id,
        blockId: "sample",
        language: "en",
        block: { ...code, title: "Loop", explanation: "Keeps running until stopped." },
      });
      expect(translated).toMatchObject({
        revision: 1,
        translation: "up_to_date",
        blocks: [{ ...code, explanation: "Keeps running until stopped." }, quiz],
      });
      expect(translated.blocks[0]).not.toHaveProperty("translation");
      expect(
        await call(
          "update_lesson_block",
          {
            lessonId: lesson.id,
            blockId: "sample",
            language: "en",
            block: { ...code, id: "renamed" },
          },
          true,
        ),
      ).toEqual({
        error:
          'Block id "renamed" does not match blockId "sample". Block ids are immutable on update.',
      });
      expect(
        await call(
          "edit_lesson_blocks",
          {
            lessonId: lesson.id,
            language: "en",
            ops: [
              {
                op: "update",
                blockId: "sample",
                block: { ...code, explanation: "Still running." },
              },
              { op: "update", blockId: "check", block: { ...quiz, id: "other" } },
            ],
          },
          true,
        ),
      ).toEqual({
        error:
          'Op 1: Block id "other" does not match blockId "check". Block ids are immutable on update.',
      });
      const stored = await environment().db.$client.query(
        "select blocks from lesson_translations where lesson_id = $1 and user_id = $2",
        [lesson.id, user.id],
      );
      expect(stored.rows[0].blocks.sample).toEqual({
        type: "code",
        title: "Loop",
        explanation: "Keeps running until stopped.",
      });
      expect(stored.rows[0].blocks.sample).not.toHaveProperty("code");
      const read = await call("get_lesson", { id: lesson.id, language: "en" });
      expect(read.translation).toBe("up_to_date");
      expect(read.blocks[0]).toMatchObject({ code: "for (;;) {}", language: "js" });
      expect(read.blocks[1]).toEqual(quiz);
      const revised = await call("update_lesson_block", {
        lessonId: lesson.id,
        blockId: "sample",
        block: { ...code, explanation: "Runs until break." },
      });
      expect(revised.revision).toBe(2);
      expect((await call("get_lesson", { id: lesson.id, language: "en" })).translation).toBe(
        "stale",
      );
      const attempt = await call("record_quiz_result", {
        lessonId: lesson.id,
        blockId: "check",
        answers: [0],
      });
      expect(attempt).toMatchObject({ correct: 1, total: 1, blockId: "check" });
      expect(
        await call(
          "update_lesson_block",
          {
            lessonId: lesson.id,
            blockId: "check",
            language: "en",
            block: {
              ...quiz,
              questions: [
                {
                  ...quiz.questions[0],
                  options: [{ text: "break" }, { text: "continue" }, { text: "return" }],
                },
              ],
            },
          },
          true,
        ),
      ).toMatchObject({ error: expect.stringMatching(/must keep 2 options/) });
      expect(
        await call(
          "update_lesson_block",
          {
            lessonId: lesson.id,
            blockId: "missing",
            language: "en",
            block: code,
          },
          true,
        ),
      ).toMatchObject({ error: expect.stringMatching(/not in the original Lesson/) });
      expect((await call("get_lesson", { id: lesson.id })).blocks).toEqual(revised.blocks);
      for (const [name, args] of [
        [
          "insert_lesson_block",
          { lessonId: lesson.id, language: "en", block: { type: "theory", markdown: "Hi" } },
        ],
        ["delete_lesson_block", { lessonId: lesson.id, language: "en", blockId: "sample" }],
        ["move_lesson_block", { lessonId: lesson.id, language: "en", blockId: "sample" }],
        ["move_lesson", { lessonId: lesson.id, language: "en" }],
        [
          "edit_lesson_blocks",
          {
            lessonId: lesson.id,
            language: "en",
            ops: [{ op: "delete", blockId: "sample" }],
          },
        ],
      ] as const) {
        expect(await call(name, args, true)).toMatchObject({
          error: expect.stringMatching(/original language/),
        });
      }
      expect((await call("get_lesson", { id: lesson.id })).revision).toBe(2);
      expect(
        await other.call(
          "update_lesson_block",
          {
            lessonId: lesson.id,
            blockId: "sample",
            language: "en",
            block: code,
          },
          true,
        ),
      ).toEqual({ error: "Not found" });
      expect(
        (
          await environment().db.$client.query(
            "select count(*) from lesson_translations where lesson_id = $1 and user_id = $2",
            [lesson.id, other.user.id],
          )
        ).rows[0].count,
      ).toBe("0");
    });

    test("Subject Audits follow original text, Track membership and the Audit Run", async () => {
      const { call, client } = await connect();
      const contract = (await client.listTools()).tools.find(
        (tool) => tool.name === "get_track_content",
      )!.outputSchema;
      const topicFields = "properties.topics.items.properties";
      const lessonFields = topicFields + ".lessons.items.properties";
      for (const [fields, hash, audit] of [
        ["properties", "textHash", "textAudit"],
        ["properties", "flowHash", "flowAudit"],
        [topicFields, "summaryHash", "summaryAudit"],
        [topicFields, "flowHash", "flowAudit"],
        [lessonFields, "summaryHash", "summaryAudit"],
        [lessonFields, "flowHash", "flowAudit"],
        [lessonFields + ".terms.items.properties", "hash", "audit"],
      ]) {
        expect(contract).toHaveProperty(fields + "." + hash);
        expect(contract).toHaveProperty(fields + "." + audit);
      }
      const track = await call("create_track", {
        title: "Sampling",
        description: "Estimate a population",
        language: "en",
      });
      const ref = { trackId: track.id };
      const { sampling: topicId } = await call("upsert_topics", {
        topics: [
          { slug: "sampling", title: "Sampling", summary: "Select a sample", language: "en" },
        ],
      });
      await call("attach_topics_to_track", { ...ref, slugs: ["sampling"] });
      const term = { id: "sample", term: "Sample", definition: "A subset", aliases: ["subset"] };
      const { id: lessonId } = await call("create_lesson", {
        topic: "sampling",
        title: "Taking samples",
        summary: "Draw a sample",
        terms: [term],
        blocks: [{ type: "theory", markdown: "Select observations." }],
      });
      const content = () => call("get_track_content", ref);
      const original = await content();
      const topic = original.topics[0];
      const lesson = topic.lessons[0];
      expect(original.description).toBe("Estimate a population");
      expect(topic.summary).toBe("Select a sample");
      for (const entity of [original, topic, lesson]) {
        expect(entity).not.toHaveProperty("hash");
        expect(entity).not.toHaveProperty("audit");
      }
      const targets = [
        { kind: "track_text", ...ref, hash: original.textHash },
        { kind: "topic_summary", topicId: topicId.toUpperCase(), hash: topic.summaryHash },
        { kind: "lesson_summary", lessonId, hash: lesson.summaryHash },
        { kind: "lesson_term", lessonId, termId: term.id, hash: lesson.terms[0].hash },
        { kind: "lesson_flow", lessonId, hash: lesson.flowHash },
        { kind: "topic_flow", topicId, hash: topic.flowHash },
        { kind: "track_flow", ...ref, hash: original.flowHash },
      ];
      const audits = targets.map((target, i) => ({
        ...target,
        level: i % 2 ? "red" : "yellow",
        category: target.kind === "lesson_flow" ? "clarity" : "facts",
        comment: "Define " + target.kind,
      }));
      const { id: runId } = await call("start_audit_run", ref);
      const record = (entries: typeof audits, error = false) =>
        call("record_subject_audits", { runId, audits: entries }, error);
      const trackAudit = () => call("get_track_audit", ref);
      expect((await trackAudit()).subjects.counts).toEqual({
        green: 0,
        red: 0,
        yellow: 0,
        unchecked: 7,
      });
      expect(
        (await record([audits[0]!, { ...audits[3]!, hash: "0".repeat(64) }], true)).error,
      ).toMatch(/hash/i);
      expect(await record(audits)).toEqual({ recorded: 7 });
      expect((await record(audits, true)).error).toMatch(/once/);
      const finding = (i: number) => ({
        checked: true,
        hash: audits[i]!.hash,
        currentHash: audits[i]!.hash,
        level: audits[i]!.level,
        category: audits[i]!.category,
        comment: audits[i]!.comment,
      });
      expect((await trackAudit()).subjects).toEqual({
        track: { ...ref, ...finding(0) },
        trackFlow: { ...ref, ...finding(6) },
        topics: [{ topicId, title: topic.title, ...finding(1) }],
        topicFlows: [{ topicId, title: topic.title, ...finding(5) }],
        lessons: [
          {
            lessonId,
            title: lesson.title,
            summary: finding(2),
            flow: finding(4),
            terms: [{ termId: term.id, term: term.term, ...finding(3) }],
          },
        ],
        counts: { green: 0, red: 3, yellow: 4, unchecked: 0 },
      });
      const checked = await content();
      const checkedTopic = checked.topics[0];
      const checkedLesson = checkedTopic.lessons[0];
      const checkedTerm = checkedLesson.terms[0];
      expect([
        [checked.textHash, checked.textAudit],
        [checkedTopic.summaryHash, checkedTopic.summaryAudit],
        [checkedLesson.summaryHash, checkedLesson.summaryAudit],
        [checkedTerm.hash, checkedTerm.audit],
        [checkedLesson.flowHash, checkedLesson.flowAudit],
        [checkedTopic.flowHash, checkedTopic.flowAudit],
        [checked.flowHash, checked.flowAudit],
      ]).toEqual(audits.map(({ hash, level }) => [hash, level]));
      const markdown = (await call("get_track_content", { ...ref, format: "markdown" })).topics[0]
        .lessons[0].markdown;
      expect(markdown).toContain("Lesson summary hash: " + lesson.summaryHash + " · yellow");
      expect(markdown).toContain("Lesson flow hash: " + lesson.flowHash + " · yellow");
      expect(markdown).toContain(lesson.terms[0].hash + " · red");
      const invalid = await client.callTool({
        name: "update_lesson",
        arguments: { id: lessonId, terms: checked.topics[0].lessons[0].terms },
      });
      expect(invalid.isError).toBe(true);
      await call("finish_audit_run", { runId });
      expect((await record(audits, true)).error).toMatch(/finished/);
      await call("update_track", {
        id: track.id,
        availableLanguages: ["en", "ru"],
        translation: { language: "ru", title: "Выборка" },
      });
      await call("update_lesson", {
        id: lessonId,
        language: "ru",
        terms: [{ ...term, term: "Выборка" }],
      });
      expect((await trackAudit()).subjects.counts.unchecked).toBe(0);
      await call("update_lesson", {
        id: lessonId,
        terms: [{ ...term, definition: "A subset of the population." }],
      });
      await call("update_track", { id: track.id, title: "Sampling methods" });
      await call("update_topic", { id: topicId, title: "Random sampling" });
      await call("update_lesson", { id: lessonId, summary: "Draw a random sample." });
      expect((await trackAudit()).subjects.counts.unchecked).toBe(6);
      const changed = (await content()).topics[0].lessons[0].terms[0];
      expect(changed.audit).toBe("unchecked");
      expect(changed.hash).not.toBe(audits[3]!.hash);
      expect((await trackAudit()).subjects.lessons[0].terms[0]).toMatchObject({
        ...finding(3),
        checked: false,
        currentHash: changed.hash,
      });
      expect(await call("list_audit_runs", ref)).toMatchObject([
        { id: runId, subjectAuditCount: 7 },
      ]);
      const next = await call("start_audit_run", ref);
      await call("record_subject_audits", {
        runId: next.id,
        audits: [
          { kind: "lesson_term", lessonId, termId: term.id, hash: changed.hash, level: "green" },
        ],
      });
      expect((await content()).topics[0].lessons[0].terms[0].audit).toBe("green");
      await call("update_topic", { id: topicId, summary: null });
      expect((await trackAudit()).subjects.topics).toEqual([]);
      await call("delete_lesson", { lessonId });
      expect(await call("list_audit_runs", ref)).toMatchObject([
        { id: next.id, subjectAuditCount: 0 },
        { id: runId, subjectAuditCount: 4 },
      ]);
      await call("delete_track", { id: track.id });
      expect(
        (
          await environment().db.$client.query(
            "select count(*)::int as n from subject_audits where run_id=$1",
            [runId],
          )
        ).rows,
      ).toEqual([{ n: 0 }]);
    });

    test("Topic and Track flow follow Lesson order and stay scoped to the Audit Run’s Track", async () => {
      const { call } = await connect();
      const { id: trackId } = await call("create_track", { title: "Plans" });
      const { id: other } = await call("create_track", { title: "Other" });
      const { cost: topicId } = await call("upsert_topics", {
        topics: [
          { slug: "cost", title: "Cost" },
          { slug: "scans", title: "Scans" },
        ],
      });
      await call("attach_topics_to_track", { trackId, slugs: ["scans", "cost"] });
      await call("attach_topics_to_track", { trackId: other, slugs: ["cost"] });
      for (const title of ["Read", "Compare"])
        await call("create_lesson", {
          topic: "cost",
          title,
          blocks: [{ type: "theory", markdown: title }],
        });
      const content = () => call("get_track_content", { trackId });
      const noEdges = await content();
      await call("add_edges", { edges: [{ from: "cost", to: "scans" }] });
      const original = await content();
      expect(original.flowHash).not.toBe(noEdges.flowHash);
      const cost = original.topics[0];
      expect(cost.id).toBe(topicId);
      const topic = { kind: "topic_flow", topicId, hash: cost.flowHash, level: "green" };
      const track = { kind: "track_flow", trackId, hash: original.flowHash, level: "green" };
      const { id: runId } = await call("start_audit_run", { trackId });
      await call("record_subject_audits", { runId, audits: [topic, track] });
      await call("finish_audit_run", { runId });
      expect((await call("get_track_audit", { trackId: other })).subjects.topicFlows).toMatchObject(
        [{ topicId, checked: false, hash: null }],
      );

      await call("move_lesson", { lessonId: cost.lessons[1].id });
      const changed = await content();
      expect(changed.flowAudit).toBe("unchecked");
      expect(changed.topics[0].flowAudit).toBe("unchecked");
      const subjects = (await call("get_track_audit", { trackId })).subjects;
      expect(subjects.trackFlow).toMatchObject({
        checked: false,
        hash: track.hash,
        currentHash: changed.flowHash,
      });
      expect(subjects.topicFlows).toContainEqual(
        expect.objectContaining({
          topicId,
          checked: false,
          hash: topic.hash,
          currentHash: changed.topics[0].flowHash,
        }),
      );
      const next = await call("start_audit_run", { trackId });
      const current = { ...track, hash: changed.flowHash };
      const rejected = await call(
        "record_subject_audits",
        {
          runId: next.id,
          audits: [current, topic],
        },
        true,
      );
      expect(rejected.error).toMatch(/Subject Hash changed.*topic_flow/);
      expect(await call("list_audit_runs", { trackId })).toMatchObject([
        { id: next.id, subjectAuditCount: 0 },
        { id: runId, subjectAuditCount: 2 },
      ]);
      await call("record_subject_audits", { runId: next.id, audits: [current] });
      await call("record_subject_audits", {
        runId: next.id,
        audits: [{ ...topic, hash: changed.topics[0].flowHash }],
      });
      await call("attach_topics_to_track", { trackId, slugs: ["cost", "scans"] });
      const reordered = await content();
      expect(reordered.flowAudit).toBe("unchecked");
      expect(reordered.topics[0].flowAudit).toBe("green");
    });

    test("Subject Audits reject all foreign and nonmember targets like missing content", async () => {
      const owner = await connect();
      const foreign = await connect();
      const track = await owner.call("create_track", { title: "Run target" });
      const { id: runId } = await owner.call("start_audit_run", { trackId: track.id });
      const green = { level: "green", hash: "0".repeat(64) };
      for (const { call } of [owner, foreign]) {
        const { id: trackId } = await call("create_track", { title: "Other Track" });
        const { outside: topicId } = await call("upsert_topics", {
          topics: [{ slug: "outside", title: "Outside the run", summary: "Inspect this." }],
        });
        await call("attach_topics_to_track", { trackId, slugs: ["outside"] });
        const { id: lessonId } = await call("create_lesson", {
          topic: "outside",
          title: "Example",
          summary: "An example",
          terms: [{ id: "x", term: "X", definition: "Another subject." }],
          blocks: [{ type: "theory", markdown: "An example." }],
        });
        for (const target of [
          { kind: "track_text", trackId },
          { kind: "track_flow", trackId },
          { kind: "topic_summary", topicId },
          { kind: "topic_flow", topicId },
          { kind: "lesson_summary", lessonId },
          { kind: "lesson_flow", lessonId },
          { kind: "lesson_term", lessonId, termId: "x" },
        ]) {
          expect(
            await owner.call(
              "record_subject_audits",
              { runId, audits: [{ ...target, ...green }] },
              true,
            ),
          ).toEqual({ error: "Not found" });
        }
      }
      const audits = [{ kind: "track_text", trackId: randomUUID(), ...green }];
      expect(await owner.call("record_subject_audits", { runId, audits }, true)).toEqual({
        error: "Not found",
      });
      expect(await foreign.call("record_subject_audits", { runId, audits }, true)).toEqual({
        error: "Not found",
      });
    });

    test("Lesson Terms round-trip through authoring, Track content and ID-keyed Translations", async () => {
      const { call, client } = await connect();
      const contract = (await client.listTools()).tools.find(
        (tool) => tool.name === "get_lesson",
      )!.outputSchema;
      expect(contract).toMatchObject({
        properties: {
          terms: {
            type: "array",
            items: { required: expect.arrayContaining(["id", "term", "definition"]) },
          },
        },
      });

      const track = await call("create_track", { title: "Callbacks", language: "en" });
      await call("update_track", { id: track.id, availableLanguages: ["en", "ru"] });
      await call("upsert_topics", {
        topics: [{ slug: "callbacks", title: "Callbacks", language: "en" }],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["callbacks"] });
      const term = {
        term: "callback",
        aliases: ["callbacks"],
        definition: "A function passed to other code.",
      };
      const { id } = await call("create_lesson", {
        topic: "callbacks",
        title: "Functions",
        terms: [term],
        blocks: [{ id: "prose", type: "theory", markdown: "A callback can finish the job." }],
      });
      const original = await call("get_lesson", { id });
      const [stored] = original.terms;
      expect(stored).toEqual({ ...term, id: expect.any(String) });
      const coverage = async () =>
        (await call("get_translation_status", { trackId: track.id, language: "ru" })).lessons[0]
          .languages[0];
      expect(await coverage()).toMatchObject({
        status: "missing",
        untranslatedTermIds: [stored.id],
      });
      const translated = {
        id: stored.id,
        term: "Колбэк",
        aliases: ["колбэка"],
        definition: "Функция обратного вызова.",
      };
      await call("update_lesson", { id, language: "ru", terms: [translated] });
      expect((await call("get_lesson", { id, language: "ru" })).terms).toEqual([translated]);
      const updated = await call("update_lesson", {
        id,
        terms: [{ ...term, definition: "A function called later." }],
      });
      expect(updated.terms[0].id).toBe(stored.id);
      expect(updated.revision).toBe(original.revision + 1);
      expect(await coverage()).toMatchObject({ status: "stale", untranslatedTermIds: [] });
      expect((await call("get_lesson", { id, language: "ru" })).translation).toBe("stale");
      expect(
        (await call("get_track_content", { trackId: track.id })).topics[0].lessons[0].terms,
      ).toEqual([{ ...updated.terms[0], hash: expect.any(String), audit: "unchecked" }]);
      const other = await connect();
      expect(await other.call("get_lesson", { id }, true)).toEqual({ error: "Not found" });
    });

    test("translation status, visible languages and check_track warnings", async () => {
      const { call, client, user } = await connect();
      const other = await connect();
      const db = environment().db;
      await finishOnboarding(user.id);
      await db.transaction((tx) => recordTermsAcceptance(tx, user.id, "publish"));
      const tool = (await client.listTools()).tools.find(
        (item) => item.name === "get_translation_status",
      );
      expect(tool?.description).toMatch(/visibleLanguages/);
      expect(tool?.description).toMatch(/untranslatedBlockIds/);
      expect(tool?.description).toMatch(/Read-only/);
      const track = await call("create_track", {
        title: "Циклы",
        slug: fixtureIdentity("loops-track"),
        language: "ru",
        description:
          "Как цикл останавливается и что происходит с очередью задач после текущего шага.",
      });
      await call("update_track", { id: track.id, availableLanguages: ["ru", "en"] });
      const ids = await call("upsert_topics", {
        language: "ru",
        topics: [{ slug: "loops", title: "Циклы" }],
      });
      const catalog = await call("upsert_topics", {
        topics: [{ slug: "queues", title: "Queues", language: "en" }],
      });
      await call("attach_topics_to_track", {
        trackId: track.id,
        slugs: ["loops", "queues"],
      });
      const theory = {
        type: "theory",
        id: "idea",
        markdown: "A loop stops when the condition fails.",
      };
      const stopping = await call("create_lesson", {
        topic: "loops",
        title: "Остановка",
        blocks: [
          theory,
          {
            type: "quiz",
            id: "check",
            questions: [
              { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
              {
                prompt: "Where?",
                options: [{ text: "Queue" }, { text: "Stack" }],
                correctIndex: 0,
              },
            ],
          },
        ],
      });
      const next = await call("create_lesson", {
        topic: "loops",
        title: "Следующий",
        blocks: [
          { type: "theory", id: "next", markdown: "The next turn runs the queued callback." },
          {
            type: "quiz",
            id: "next-check",
            questions: [
              { prompt: "Next?", options: [{ text: "Task" }, { text: "Timer" }], correctIndex: 0 },
              { prompt: "After?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
            ],
          },
        ],
      });
      const delivery = await call("create_lesson", {
        topic: "queues",
        title: "Delivery",
        language: "en",
        blocks: [
          { type: "theory", id: "job", markdown: "A queue delivers one job." },
          {
            type: "quiz",
            id: "job-check",
            questions: [
              {
                prompt: "Who?",
                options: [{ text: "Worker" }, { text: "Client" }],
                correctIndex: 0,
              },
              { prompt: "When?", options: [{ text: "Empty" }, { text: "Ready" }], correctIndex: 1 },
            ],
          },
        ],
      });
      const missing = (
        language: string,
        message: string,
        place: { topicId?: string; lessonId?: string; slugs: string[] },
      ) => ({
        code: "translation_missing",
        severity: "warning",
        language,
        message,
        ...place,
      });
      const report = await call("check_track", { track: track.slug });
      expect(report.ok).toBe(true);
      expect(
        report.issues.filter((issue: { code: string }) => issue.code.startsWith("translation_")),
      ).toEqual([
        missing("en", "Track text has no Translation in en.", { slugs: [] }),
        missing("en", "Topic loops has no Translation in en.", {
          slugs: ["loops"],
          topicId: ids.loops,
        }),
        missing("en", `Lesson "Остановка" (${stopping.id}) in loops has no Translation in en.`, {
          slugs: ["loops"],
          topicId: ids.loops,
          lessonId: stopping.id,
        }),
        missing("en", `Lesson "Следующий" (${next.id}) in loops has no Translation in en.`, {
          slugs: ["loops"],
          topicId: ids.loops,
          lessonId: next.id,
        }),
        missing("ru", "Topic queues has no Translation in ru.", {
          slugs: ["queues"],
          topicId: catalog.queues,
        }),
        missing("ru", `Lesson "Delivery" (${delivery.id}) in queues has no Translation in ru.`, {
          slugs: ["queues"],
          topicId: catalog.queues,
          lessonId: delivery.id,
        }),
      ]);
      const status = await call("get_translation_status", { trackId: track.id });
      expect(status).toMatchObject({
        id: track.id,
        slug: track.slug,
        primaryLanguage: "ru",
        availableLanguages: ["ru", "en"],
        visibleLanguages: ["ru"],
      });
      expect(status).not.toHaveProperty("language");
      expect(await call("get_translation_status", { track: track.slug })).toEqual(status);
      expect(await call("get_translation_status", { track: track.id })).toEqual(status);
      const stoppingStatus = status.lessons.find((row: { id: string }) => row.id === stopping.id);
      expect(stoppingStatus.languages).toEqual([
        { language: "ru", status: "original", untranslatedBlockIds: [] },
        { language: "en", status: "missing", untranslatedBlockIds: ["idea", "check"] },
      ]);
      const english = await call("get_translation_status", { track: track.id, language: "en" });
      expect(english.language).toBe("en");
      expect(english.visibleLanguages).toEqual(["ru"]);
      expect(english.track.languages).toEqual([{ language: "en", status: "missing" }]);
      expect(
        await call("get_translation_status", { trackId: track.id, language: "de" }, true),
      ).toEqual({ error: "Language is not an Available Language of this Track" });
      await call("update_track", {
        id: track.id,
        translation: {
          language: "en",
          title: "Loops",
          description: "How a loop stops and how a queue runs the next job.",
        },
      });
      await call("update_topic", { id: ids.loops, language: "en", title: "Loops" });
      const covered = await call("get_translation_status", { track: track.slug });
      expect(covered.visibleLanguages).toEqual(["ru", "en"]);
      expect(
        covered.lessons.find((row: { id: string }) => row.id === next.id).languages,
      ).toContainEqual({
        language: "en",
        status: "missing",
        untranslatedBlockIds: ["next", "next-check"],
      });
      expect(
        await call("set_track_visibility", { trackId: track.id, visibility: "public" }),
      ).toMatchObject({ visibility: "public" });
      await call("set_track_visibility", { trackId: track.id, visibility: "private" });
      await call("update_lesson", { id: stopping.id, language: "en", title: "Stopping" });
      const titled = await call("get_translation_status", {
        trackId: track.id,
        language: "en",
      });
      expect(
        titled.lessons.find((row: { id: string }) => row.id === stopping.id).languages,
      ).toEqual([
        { language: "en", status: "up_to_date", untranslatedBlockIds: ["idea", "check"] },
      ]);
      await call("update_lesson_block", {
        lessonId: stopping.id,
        blockId: "idea",
        language: "en",
        block: { ...theory, title: "Stop", markdown: "A loop stops when the condition fails." },
      });
      const partial = await call("get_translation_status", { trackId: track.id, language: "en" });
      expect(
        partial.lessons.find((row: { id: string }) => row.id === stopping.id).languages,
      ).toEqual([{ language: "en", status: "up_to_date", untranslatedBlockIds: ["check"] }]);
      await call("update_lesson", { id: stopping.id, title: "Остановка цикла" });
      const stale = await call("check_track", { trackId: track.id });
      expect(stale.ok).toBe(true);
      expect(
        stale.issues.filter((issue: { code: string }) => issue.code === "translation_stale"),
      ).toEqual([
        {
          code: "translation_stale",
          severity: "warning",
          slugs: ["loops"],
          topicId: ids.loops,
          lessonId: stopping.id,
          language: "en",
          message: `Lesson "Остановка цикла" (${stopping.id}) in loops Translation in en is stale.`,
        },
      ]);
      expect(
        stale.issues.some(
          (issue: { code: string; lessonId?: string }) =>
            issue.code === "translation_missing" && issue.lessonId === stopping.id,
        ),
      ).toBe(false);
      const refreshed = await call("get_translation_status", {
        trackId: track.id,
        language: "en",
      });
      expect(
        refreshed.lessons.find((row: { id: string }) => row.id === stopping.id).languages,
      ).toEqual([{ language: "en", status: "stale", untranslatedBlockIds: ["check"] }]);
      expect(
        await call("set_track_visibility", { trackId: track.id, visibility: "public" }),
      ).toMatchObject({ visibility: "public" });
      await call("set_track_visibility", { trackId: track.id, visibility: "private" });
      await call("upsert_topics", {
        topics: [{ slug: "gap", title: "Пробел", language: "ru" }],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["gap"] });
      const blocked = await call(
        "set_track_visibility",
        { trackId: track.id, visibility: "public" },
        true,
      );
      expect(blocked.error).toContain("cannot be published");
      expect(blocked.error).toContain("Topic gap has no Lessons.");
      expect(blocked.error).not.toContain("Translation");
      expect(await call("get_track", { id: track.id })).toMatchObject({ visibility: "private" });
      expect(await other.call("get_translation_status", { trackId: track.id }, true)).toEqual({
        error: "Not found",
      });
      expect(await other.call("get_translation_status", { track: track.slug }, true)).toEqual({
        error: "Not found",
      });
      expect(
        (
          await db.$client.query(
            "select count(*)::int as count from track_translations where user_id = $1",
            [other.user.id],
          )
        ).rows[0].count,
      ).toBe(0);
    });

    test("non-UI original language reads empty and mixed related collections", async () => {
      const { call } = await connect();
      const track = await call("create_track", { title: "Portugues", language: "pt-br" });
      await call("upsert_topics", {
        topics: [
          { slug: "origem", title: "Origem", language: "pt-br" },
          { slug: "related", title: "Related", language: "en" },
        ],
      });
      const ref = { slug: "origem", language: "pt-br" };
      expect(await call("get_topic", ref)).toMatchObject({
        topic: { translation: "original" },
        prerequisites: [],
        lessons: [],
      });
      expect(await call("list_lessons", ref)).toEqual([]);
      await call("add_edges", { edges: [{ from: "related", to: "origem" }] });
      expect((await call("get_topic", ref)).prerequisites).toMatchObject([
        { title: "Related", translation: "missing" },
      ]);
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["related"] });
      expect(
        (await call("get_track_graph", { trackId: track.id, language: "pt-br" })).topics,
      ).toMatchObject([{ translation: "missing" }]);
      expect((await call("get_topic", { ...ref, language: "fr" }, true)).error).toMatch(/ru or en/);
    });

    test("search_track_content pages editable matches and checks the requested Track and language", async () => {
      const { call, user } = await connect();
      const other = await connect();
      const track = await call("create_track", {
        title: "Search",
        slug: fixtureIdentity("search"),
        language: "en",
      });
      const ids = await call("upsert_topics", {
        topics: [
          { slug: "first", title: "First" },
          { slug: "second", title: "Second" },
        ],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["first", "second"] });
      await call("create_lesson", {
        topic: "first",
        title: "Overview",
        blocks: [{ type: "theory", markdown: "Introduction" }],
      });
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [
          {
            prompt: "Choose",
            options: [{ text: "Try A.b and a.b" }, { text: "axb" }],
            correctIndex: 0,
          },
        ],
      };
      const lesson = await call("create_lesson", {
        topic: "second",
        title: "Quiz",
        blocks: [quiz, { id: "src", type: "code", language: "js", code: "a.b" }],
      });
      const args = { track: track.slug, query: "a.b", limit: 1 };
      const first = await call("search_track_content", args);
      expect(first).toMatchObject({ matches: [], nextCursor: ids.second });
      const page = await call("search_track_content", {
        ...args,
        cursor: first.nextCursor,
        fields: ["text"],
      });
      const location = {
        topicSlug: "second",
        lessonId: lesson.id,
        blockId: "q",
        blockType: "quiz",
        patchPath: "questions[0].options[0].text",
        snippet: "Try A.b and a.b",
      };
      expect(page.matches).toEqual([
        { ...location, offset: 4 },
        { ...location, offset: 12 },
      ]);
      expect(page).not.toHaveProperty("nextCursor");
      const code = await call("search_track_content", {
        trackId: track.id,
        query: "A[.]B",
        regex: true,
        fields: ["code"],
      });
      expect(code.matches).toMatchObject([{ blockId: "src", patchPath: "code", offset: 0 }]);
      const exact = await call("search_track_content", {
        trackId: track.id,
        query: "a.b",
        caseSensitive: true,
        blockTypes: ["quiz"],
      });
      expect(exact.matches).toMatchObject([{ offset: 12 }]);

      const edit = {
        lessonId: lesson.id,
        expectedRevision: lesson.revision,
        ops: [
          {
            op: "patch",
            blockId: "q",
            replace: { path: location.patchPath, find: "a.b", with: "New" },
          },
        ],
      };
      await call("edit_lesson_blocks", edit);
      expect(await call("edit_lesson_blocks", { ...edit, dryRun: true }, true)).toEqual({
        error: `Lesson ${lesson.id} is at revision 2, expected 1`,
      });
      await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        language: "ru",
        ops: [{ op: "patch", blockId: "q", set: { "questions[0].prompt": "Translated prompt" } }],
      });
      const translated = { trackId: track.id, language: "ru", query: "Translated" };
      expect(await call("search_track_content", translated, true)).toEqual({
        error: "Language is not an Available Language of this Track",
      });
      await call("update_track", { id: track.id, availableLanguages: ["en", "ru"] });
      expect((await call("search_track_content", translated)).matches).toMatchObject([
        { patchPath: "questions[0].prompt" },
      ]);
      await forUser(environment().db, user.id).setTrackVisibility(track.id, "public", true);
      expect(await other.call("search_track_content", translated, true)).toEqual({
        error: "Not found",
      });
    });

    test("dense search pages resume at the next occurrence in the same field", async () => {
      const { call } = await connect();
      const track = await call("create_track", { title: "Many matches" });
      await call("upsert_topics", { topics: [{ slug: "dense", title: "Dense" }] });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["dense"] });
      await call("create_lesson", {
        topic: "dense",
        title: "Repetition",
        blocks: [{ type: "theory", id: "repeat", markdown: "aa".repeat(10_001) }],
      });
      const args = { trackId: track.id, query: "aa", limit: 1 };
      const first = await call("search_track_content", args);
      expect(first.matches).toHaveLength(10_000);
      expect(first.matches.at(-1).offset).toBe(19_998);
      const last = await call("search_track_content", { ...args, cursor: first.nextCursor });
      expect(last.matches).toMatchObject([
        { blockId: "repeat", patchPath: "markdown", offset: 20_000 },
      ]);
      expect(last).not.toHaveProperty("nextCursor");
    });

    test("get_track_content returns Topics in teaching order and pages by Topic", async () => {
      const { call, client, seedBlocks } = await connect();
      const other = await connect();
      const description = (await client.listTools()).tools.find(
        (tool) => tool.name === "get_track_content",
      )?.description;
      expect(description).toMatch(/topicSlugs/);
      expect(description).toMatch(/blockTypes/);
      expect(description).toMatch(/nextCursor/);
      expect(description).toMatch(/list_lessons/);
      const track = await call("create_track", { title: "Timers", slug: "timer-track" });
      const ids = await call("upsert_topics", {
        topics: [
          { slug: "alpha", title: "Alpha" },
          { slug: "beta", title: "Beta" },
          { slug: "gamma", title: "Gamma" },
        ],
      });
      await call("attach_topics_to_track", {
        trackId: track.id,
        slugs: ["gamma", "alpha", "beta"],
      });
      const theory = { type: "theory", id: "idea", markdown: "A timer waits for the next turn." };
      const code = { type: "code", id: "sample", language: "js", code: "setTimeout(fn)" };
      const exercise = {
        type: "exercise",
        kind: "predict",
        id: "try",
        prompt: "Run it.",
        solution: "fn()",
      };
      const quiz = {
        type: "quiz",
        id: "check",
        questions: [
          {
            prompt: "Which runs first?",
            options: [{ text: "timer" }, { text: "sync" }],
            correctIndex: 1,
          },
        ],
      };
      const first = await call("create_lesson", {
        topic: "alpha",
        title: "Order",
        summary: "Timer versus the current task.",
        blocks: [],
      });
      await seedBlocks(first.id, [theory, quiz, code, exercise]);
      const second = await call("create_lesson", {
        topic: "alpha",
        title: "Follow-up",
        blocks: [{ ...theory, id: "later", markdown: "The callback runs afterwards." }],
      });
      const betaLesson = await call("create_lesson", {
        topic: "beta",
        title: "Notes",
        blocks: [{ ...theory, id: "note", markdown: "Beta has no Quiz." }],
      });
      const gammaQuiz = { ...quiz, id: "gamma-check" };
      const gammaLesson = await call("create_lesson", {
        topic: "gamma",
        title: "Prediction",
        blocks: [gammaQuiz],
      });
      const limits = { textChars: 6000, codeChars: 6000, blockCount: 12, codeBlockCount: 3 };
      const orderCounts = { textChars: 65, codeChars: 18, blockCount: 4, codeBlockCount: 1 };
      const full = await call("get_track_content", { track: "timer-track" });
      const unchecked = { hash: expect.stringMatching(/^[0-9a-f]{64}$/), audit: "unchecked" };
      const uncheckedFlow = { flowHash: unchecked.hash, flowAudit: "unchecked" };
      const uncheckedSummary = { summaryHash: unchecked.hash, summaryAudit: "unchecked" };
      expect(full).toEqual({
        id: track.id,
        revision: track.revision,
        slug: "timer-track",
        title: "Timers",
        description: null,
        audience: null,
        textHash: unchecked.hash,
        textAudit: "unchecked",
        ...uncheckedFlow,
        limits,
        topics: [
          {
            revision: 1,
            id: ids.gamma,
            ...uncheckedFlow,
            objectives: [],
            slug: "gamma",
            title: "Gamma",
            position: 0,
            lessons: [
              {
                id: gammaLesson.id,
                revision: gammaLesson.revision,
                updatedAt: gammaLesson.updatedAt,
                ...uncheckedFlow,
                title: "Prediction",
                position: 0,
                textChars: 26,
                codeChars: 0,
                blockCount: 1,
                codeBlockCount: 0,
                terms: [],
                blocks: [{ ...gammaQuiz, ...unchecked }],
              },
            ],
          },
          {
            revision: 1,
            id: ids.alpha,
            ...uncheckedFlow,
            objectives: [],
            slug: "alpha",
            title: "Alpha",
            position: 1,
            lessons: [
              {
                id: first.id,
                revision: first.revision,
                updatedAt: first.updatedAt,
                ...uncheckedFlow,
                title: "Order",
                position: 0,
                summary: "Timer versus the current task.",
                ...uncheckedSummary,
                ...orderCounts,
                terms: [],
                blocks: [theory, quiz, code, exercise].map((block) => ({ ...block, ...unchecked })),
              },
              {
                id: second.id,
                revision: second.revision,
                updatedAt: second.updatedAt,
                ...uncheckedFlow,
                title: "Follow-up",
                position: 1,
                textChars: 29,
                codeChars: 0,
                blockCount: 1,
                codeBlockCount: 0,
                terms: [],
                blocks: [
                  {
                    ...theory,
                    ...unchecked,
                    id: "later",
                    markdown: "The callback runs afterwards.",
                  },
                ],
              },
            ],
          },
          {
            revision: 1,
            id: ids.beta,
            ...uncheckedFlow,
            objectives: [],
            slug: "beta",
            title: "Beta",
            position: 2,
            lessons: [
              {
                id: betaLesson.id,
                revision: betaLesson.revision,
                updatedAt: betaLesson.updatedAt,
                ...uncheckedFlow,
                title: "Notes",
                position: 0,
                textChars: 17,
                codeChars: 0,
                blockCount: 1,
                codeBlockCount: 0,
                terms: [],
                blocks: [{ ...theory, ...unchecked, id: "note", markdown: "Beta has no Quiz." }],
              },
            ],
          },
        ],
      });
      expect(JSON.stringify(full)).not.toMatch(/userId|readAt|charCount|"url"/);
      expect(full.topics[0].lessons[0].blocks[0].questions[0].correctIndex).toBe(1);
      expect(await call("get_track_content", { trackId: track.id })).toEqual(full);
      const compact = await call("get_track_content", {
        track: track.slug,
        cursor: ids.alpha,
        limit: 1,
        blockTypes: ["code", "quiz", "exercise"],
        exclude: ["solutions"],
        format: "markdown",
      });
      const document = compact.topics[0].lessons[0];
      expect(compact.nextCursor).toBe(ids.beta);
      expect(compact).not.toHaveProperty("flowHash");
      expect(compact.topics[0].flowHash).toBe(full.topics[1].flowHash);
      expect(document).toMatchObject({
        ...orderCounts,
        revision: first.revision,
        updatedAt: first.updatedAt,
      });
      expect(document).not.toHaveProperty("blocks");
      expect(document.markdown).toContain("{#check}");
      expect(document.markdown).toContain("```js\nsetTimeout(fn)\n```");
      expect(document.markdown).not.toMatch(/fn\(\)|\[x\]|\{#idea\}/);
      const quizzes = await call("get_track_content", {
        track: track.id,
        blockTypes: ["quiz"],
      });
      expect(quizzes.topics.map((topic: { slug: string }) => topic.slug)).toEqual([
        "gamma",
        "alpha",
      ]);
      expect(quizzes.topics[1].lessons).toEqual([
        {
          id: first.id,
          revision: first.revision,
          updatedAt: first.updatedAt,
          title: "Order",
          position: 0,
          summary: "Timer versus the current task.",
          ...uncheckedSummary,
          flowHash: full.topics[1].lessons[0].flowHash,
          flowAudit: "unchecked",
          ...orderCounts,
          terms: [],
          blocks: [{ ...quiz, ...unchecked }],
        },
      ]);
      const filtered = await call("get_track_content", {
        trackId: track.id,
        topicSlugs: ["beta", "gamma"],
      });
      expect(filtered.topics.map((topic: { slug: string }) => topic.slug)).toEqual([
        "gamma",
        "beta",
      ]);
      expect(filtered).not.toHaveProperty("nextCursor");
      const page = await call("get_track_content", { track: track.slug, limit: 1 });
      expect(page.topics.map((topic: { slug: string }) => topic.slug)).toEqual(["gamma"]);
      expect(page.nextCursor).toBe(ids.alpha);
      const middle = await call("get_track_content", {
        trackId: track.id,
        cursor: page.nextCursor,
        limit: 1,
      });
      expect(middle.topics.map((topic: { slug: string }) => topic.slug)).toEqual(["alpha"]);
      expect(middle.nextCursor).toBe(ids.beta);
      const last = await call("get_track_content", {
        track: track.slug,
        cursor: middle.nextCursor,
        limit: 1,
      });
      expect(last.topics.map((topic: { slug: string }) => topic.slug)).toEqual(["beta"]);
      expect(last).not.toHaveProperty("nextCursor");
      const quizPage = await call("get_track_content", {
        trackId: track.id,
        blockTypes: ["quiz"],
        cursor: ids.beta,
        limit: 1,
      });
      expect(quizPage.topics).toEqual([]);
      expect(quizPage.limits).toEqual(limits);
      expect(quizPage).not.toHaveProperty("nextCursor");
      expect(
        await call("get_track_content", { trackId: track.id, topicSlugs: ["missing"] }, true),
      ).toEqual({ error: "Unknown Topic slugs: missing" });
      expect(
        await call("get_track_content", { trackId: track.id, cursor: randomUUID() }, true),
      ).toEqual({ error: "Unknown cursor." });
      expect(await other.call("get_track_content", { trackId: track.id }, true)).toEqual({
        error: "Not found",
      });
      expect(await other.call("get_track_content", { track: track.slug }, true)).toEqual({
        error: "Not found",
      });
      expect(await call("get_track_content", { track: "timer-track" })).toEqual(full);
      await call("add_edges", { edges: [{ from: "beta", to: "gamma" }] });
      const selection = { trackId: track.id, topicSlugs: ["gamma", "beta"], limit: 1 };
      const prerequisite = await call("get_track_content", selection);
      expect(prerequisite.topics[0].slug).toBe("beta");
      expect(prerequisite.nextCursor).toBe(ids.gamma);
      const dependent = await call("get_track_content", {
        ...selection,
        cursor: prerequisite.nextCursor,
      });
      expect(dependent.topics[0].slug).toBe("gamma");
      expect(dependent).not.toHaveProperty("nextCursor");
    });
  });
}
