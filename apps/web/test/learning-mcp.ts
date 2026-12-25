import {
  checkPanelActions,
  experimentControls,
  experimentGuards,
  experimentServer,
} from "./experiment-http";
import { flagshipEvidence } from "./flagship-evidence-http";
import { runTeachingReview } from "./teaching-review-http";
import { exerciseAuditHasher } from "../../../packages/db/src/track-exercise-audits.ts";
import {
  referenceBody,
  explanation,
  pastAttempt,
} from "../../../packages/db/test/exercise-lesson.ts";
import { exerciseV2, incrementReport, pythonExercise } from "./exercise-v2";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { CallToolResultSchema } from "@modelcontextprotocol/core";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  type BoardCompactResult,
  ExerciseAssessmentMethod,
  EvidenceEntry,
  EvidenceJudgment,
  ProbeChallenge,
  BlockInput,
  TrackExerciseInput,
  MAX_LESSON_BLOCK_OPS,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  RUN_LIMITS,
  SCORECARD_CAPS,
  blockHash,
  lessonCharChange,
  lessonCharCounts,
  lessonTextLength,
  quizQuestionHash,
  trackCheckIssueCodes,
} from "@startodel/core";
import { deriveContractVersion, sections } from "../server/mcp/guide";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createToolServer } from "../server/mcp/tools";
import type { Database } from "@startodel/db";
import { forUser as baseForUser, signInWithGitHub } from "@startodel/db";
import { recordTermsAcceptance } from "../../../packages/db/src/terms-acceptance.ts";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import * as flagship from "./flagship-fixture";
import { fakeRunner } from "./fake-runner";
import { startBuiltServer } from "./built-server";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity";
import { createFlagSource, startFlagTrack } from "../../../packages/db/test/flag-fixtures";

export function learningMcpTests(
  environment: () => { origin: string; publicOrigin: string; db: Database; sessionSecret: string },
) {
  const forUser = (db: Database, userId: string) =>
    baseForUser(db, userId, undefined, undefined, environment().sessionSecret);
  describe("learning through Streamable HTTP", () => {
    const clients: Client[] = [];
    const owners: string[] = [];
    type Protocol = "2025-11-25" | "2026-07-28";
    async function connect(
      login = fixtureIdentity("learner"),
      origin = environment().origin,
      revision?: Protocol,
    ) {
      const { db } = environment();
      const user = await signInWithGitHub(db, {
        githubId: BigInt(-randomInt(1, 2 ** 47)),
        login,
        avatarUrl: null,
        name: null,
      });
      owners.push(user.id);
      return connectAs(user, origin, revision);
    }
    async function connectAs(
      user: Awaited<ReturnType<typeof signInWithGitHub>>,
      origin: string,
      revision?: Protocol,
    ) {
      const data = forUser(environment().db, user.id);
      const { token } = await data.mcpTokens.create("learning test");
      const client = new Client(
        { name: "learner", version: "1" },
        revision && {
          supportedProtocolVersions: [revision],
          versionNegotiation: { mode: revision === "2025-11-25" ? "legacy" : { pin: revision } },
        },
      );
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
          value === null ? undefined : Array.isArray(value) ? { items: value } : value,
        );
        return value;
      }
      const seedBlocks = (id: string, blocks: unknown[]) => call("update_lesson", { id, blocks });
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

    test("a bilingual Lesson edit takes two calls and never publishes a stale Translation", async () => {
      const { call, user } = await connect();
      const author = forUser(environment().db, user.id);
      const quiz = (prompt: string, options: string[]) => ({
        id: "index",
        type: "quiz",
        questions: [{ prompt, options, correctIndex: options.length - 1 }],
      });
      const original = { title: "Поиск", blocks: [quiz("Какой индекс?", ["А", "Б"])] };
      const english = {
        language: "en",
        title: "Lookup",
        blocks: [quiz("Which index?", ["A", "B"])],
      };
      const source = { blocks: [quiz("Какое дерево использует ByteView?", ["А", "Б", "В"])] };
      const translation = {
        ...english,
        blocks: [quiz("Which tree uses ByteView?", ["A", "B", "C"])],
      };
      async function seed(slug: string) {
        const topic = await author.upsertTopic({ slug, title: "Индексы", language: "ru" });
        const { id } = (await author.createLesson({ topicId: topic.id, ...original }))!;
        await author.updateLesson(id, english, "en");
        await author.recordQuizAttempt(id, "index", [1], "ui");
        return id;
      }
      const calls: boolean[] = [];
      function update(id: string, expectedRevision: number, patch: object, dryRun: boolean) {
        calls.push(dryRun);
        return call("update_lesson", { id, expectedRevision, ...patch, dryRun });
      }
      const read = (id: string) => call("get_lesson", { id, language: "en" });
      const legacy = await seed("legacy");
      await update(legacy, 1, source, true);
      await update(legacy, 1, source, false);
      expect(await read(legacy)).toMatchObject({ revision: 2, translation: "stale" });
      await update(legacy, 2, translation, true);
      await update(legacy, 2, translation, false);
      expect(await read(legacy)).toMatchObject({ revision: 2, translation: "up_to_date" });
      expect(calls.splice(0)).toEqual([true, false, true, false]);

      const { id: trackId } = await call("create_track", { title: "Индексы", language: "ru" });
      await call("update_track", { id: trackId, availableLanguages: ["ru", "en"] });
      const id = await seed("indexes");
      await call("attach_topics_to_track", { trackId, slugs: ["indexes"] });
      const issues = async () =>
        (await call("check_track", { trackId })).issues.filter(
          (issue: { lessonId?: string }) => issue.lessonId === id,
        );
      const untaught = expect.objectContaining({
        code: "quiz_term_not_taught",
        blockId: "index",
        patchPath: "questions[0].prompt",
        untaughtTerms: [{ term: "ByteView" }],
      });
      expect(await issues()).not.toContainEqual(untaught);
      const before = await read(id);
      const old = await call("get_lesson", { id });
      // Valid against the old Quiz only. Never sign it against the proposed original.
      for (const dryRun of [true, false]) {
        const staleQuiz = { ...english, expectedHash: before.translationHash };
        expect(
          (
            await call(
              "update_lesson",
              {
                id,
                expectedRevision: 1,
                ...source,
                translation: staleQuiz,
                dryRun,
              },
              true,
            )
          ).error,
        ).toMatch(/correctIndex|3 options/);
      }
      const preview = await update(id, 1, { ...source, translation }, true);
      expect(preview).toMatchObject({
        dryRun: true,
        revision: 1,
        updatedAt: old.updatedAt,
        warnings: ["Block index, question 1: 1 answer will become outdated"],
        pair: {
          revision: 2,
          sourceRevision: 2,
          previousHash: before.translationHash,
          sourceHash: expect.stringMatching(/^[0-9a-f]{64}$/),
          language: "en",
          status: "up_to_date",
          changedQuestions: [
            {
              blockId: "index",
              questionIndex: 0,
              affectedAnswers: 1,
              beforeHash: quizQuestionHash(old.blocks[0].questions[0]),
            },
          ],
        },
      });
      expect(preview.diagnostics).toEqual([
        { trackId, issues: expect.arrayContaining([untaught]) },
      ]);
      expect(preview.diagnosticComparison.tracks[0].introduced).toContainEqual(untaught);
      expect(preview).not.toHaveProperty("changedQuestions");
      expect(preview.diagnostics[0].issues).not.toContainEqual(
        expect.objectContaining({ code: "translation_stale" }),
      );
      expect(await read(id)).toEqual(before);
      expect(await call("get_lesson", { id })).toEqual(old);
      const saved = await update(
        id,
        1,
        {
          ...source,
          translation: { ...translation, expectedHash: preview.pair.previousHash },
        },
        false,
      );
      expect(saved.pair).toEqual(preview.pair);
      expect(saved).not.toHaveProperty("diagnostics");
      expect(preview.diagnostics).toEqual([{ trackId, issues: await issues() }]);
      expect(saved.pair.changedQuestions[0].afterHash).toBe(
        quizQuestionHash(saved.blocks[0].questions[0]),
      );
      expect(calls).toEqual([true, false]);
      expect(await read(id)).toMatchObject({
        revision: 2,
        translation: "up_to_date",
        translationHash: saved.pair.translationHash,
        blocks: [
          { id: "index", questions: [{ prompt: "Which tree uses ByteView?", correctIndex: 2 }] },
        ],
      });
      const unchanged = await call("update_lesson", {
        id,
        expectedRevision: 2,
        dryRun: true,
        ...source,
        translation: { ...translation, expectedHash: saved.pair.translationHash },
      });
      expect(unchanged.pair).toMatchObject({ revision: 2, changedQuestions: [] });
      expect(unchanged.diagnostics).toEqual(preview.diagnostics);
      expect(unchanged.diagnosticComparison.tracks).toMatchObject([
        { trackId, introduced: [], resolved: [], preexisting: expect.arrayContaining([untaught]) },
      ]);
      const replaced = await call("update_lesson", {
        id,
        expectedRevision: 2,
        dryRun: true,
        blocks: [{ ...source.blocks[0], id: "other" }],
        translation: { ...translation, blocks: [{ ...translation.blocks[0], id: "other" }] },
      });
      expect(replaced.pair.changedQuestions).toMatchObject([
        { blockId: "index", afterHash: null, affectedAnswers: 0 },
        { blockId: "other", beforeHash: null, affectedAnswers: 0 },
      ]);
    });

    test("a paired Code Block Translation can repeat metadata without sending either program", async () => {
      const { call, client } = await connect();
      await call("upsert_topics", {
        topics: [{ slug: "values", title: "Значения", language: "ru" }],
      });
      const meta = {
        type: "code",
        language: "js",
        runnable: true,
        runtime: "node-26",
        mode: "run-only",
      };
      const single = {
        ...meta,
        id: "one",
        title: "Число",
        code: "const n = 42;\r\nconsole.log(n);\r\n",
        notes: [{ line: 2, text: "Вывод" }],
        explanation: "Напечатаем число.",
      };
      const group = {
        ...meta,
        id: "two",
        title: "Модули",
        entry: "main.js",
        files: [
          { path: "value.js", code: "export default 42;\n" },
          {
            path: "main.js",
            code: "import n from './value.js';\nconsole.log(n);\n",
            notes: [{ from: 1, to: 2, text: "Импорт и вывод" }],
          },
        ],
      };
      const quiz = {
        type: "quiz",
        id: "check",
        questions: [{ prompt: "Что напечатает программа?", options: ["42", "0"], correctIndex: 0 }],
      };
      const blocks = [single, group, quiz];
      const { id } = await call("create_lesson", { topic: "values", title: "Числа", blocks });
      const read = (language: string) => call("get_lesson", { id, language });
      const original = await read("ru");
      const before = await read("en");
      const one = {
        ...meta,
        id: "one",
        title: "Number",
        notes: [{ line: 2, text: "Print" }],
        explanation: "Print a number.",
      };
      const two = {
        ...meta,
        id: "two",
        title: "Modules",
        entry: "main.js",
        files: [
          { path: "value.js" },
          { path: "main.js", notes: [{ from: 1, to: 2, text: "Import and print" }] },
        ],
      };
      const check = {
        ...quiz,
        questions: [{ ...quiz.questions[0], prompt: "What does the program print?" }],
      };
      const translation = {
        language: "en",
        title: "Values",
        expectedHash: before.translationHash,
        blocks: [one, two, check],
      };
      const pair = {
        id,
        expectedRevision: original.revision,
        title: "Значения",
        blocks,
        translation,
      };
      const preview = await call("update_lesson", { ...pair, dryRun: true });
      expect(preview.pair).toMatchObject({
        previousHash: before.translationHash,
        revision: 2,
        status: "up_to_date",
        changedQuestions: [],
      });
      // Copying source produces the same overlay. Compare it to the proposed original,
      // even if the stored program still matches the supplied copy.
      const withCode = { ...translation, blocks: [{ ...one, code: single.code }, two, check] };
      const copy = { ...pair, translation: withCode };
      expect((await call("update_lesson", { ...copy, dryRun: true })).pair).toEqual(preview.pair);
      const next = { ...single, code: single.code.replace("42", "43") };
      const changed = { ...copy, blocks: [next, group, quiz] };
      expect((await call("update_lesson", changed, true)).error).toContain("cannot change code");
      for (const [invalid, field] of [
        [[{ ...one, language: "ts" }, two, check], "language"],
        [[{ ...one, runnable: false }, two, check], "runnable"],
        [[{ ...one, runtime: "python-3.15" }, two, check], "runtime"],
        [[{ ...one, mode: "edit-code" }, two, check], "mode"],
        [[{ ...one, notes: [{ line: 1, text: "Print" }] }, two, check], "anchor"],
        [[{ ...one, code: single.code, expectedOutput: "42\n" }, two, check], "expectedOutput"],
        [[one, { ...two, entry: "value.js" }, check], "entry"],
        [[one, { ...two, files: [two.files[1], two.files[0]] }, check], "files[0]"],
        [[one, { ...two, files: [{ path: "other.js" }, two.files[1]] }, check], "files[0]"],
        [
          [one, { ...two, files: [two.files[0], { ...two.files[1], code: "1\n2" }] }, check],
          "files[1]",
        ],
        [
          [one, two, { ...check, questions: [{ ...check.questions[0], correctIndex: 1 }] }],
          "correctIndex",
        ],
      ] as const) {
        const input = { ...pair, translation: { ...translation, blocks: invalid } };
        expect((await call("update_lesson", input, true)).error).toContain(field);
      }
      // The same payloads used as originals still need source on every write path.
      for (const [name, args] of [
        ["create_lesson", { topic: "values", title: "No source", blocks: [one] }],
        ["update_lesson", { id, blocks: [one] }],
        ["update_lesson_block", { id, blockId: two.id, block: two }],
        ["insert_lesson_block", { id, block: { ...one, id: "new" } }],
        ["edit_lesson_blocks", { id, ops: [{ op: "update", blockId: one.id, block: one }] }],
      ] as const) {
        expect(await client.callTool({ name, arguments: args }), name).toMatchObject({
          isError: true,
          content: [{ text: expect.stringMatching(/code|files/) }],
        });
      }
      expect(await read("ru")).toEqual(original);
      expect(await read("en")).toEqual(before);
      const saved = await call("update_lesson", pair);
      expect(saved.pair).toEqual(preview.pair);
      expect((await read("ru")).blocks).toEqual(original.blocks);
      const english = await read("en");
      expect(english).toMatchObject({
        revision: 2,
        translation: "up_to_date",
        translationHash: saved.pair.translationHash,
      });
      expect(english.blocks).toEqual([
        { ...single, ...one },
        { ...group, ...two, files: [group.files[0], { ...group.files[1], ...two.files[1] }] },
        {
          ...original.blocks[2],
          questions: [{ ...original.blocks[2].questions[0], prompt: check.questions[0]!.prompt }],
        },
      ]);
      expect((await call("update_lesson", pair, true)).error).toContain("at revision 2");
      expect((await call("update_lesson", { ...pair, expectedRevision: 2 }, true)).error).toContain(
        "expectedHash",
      );
      expect(await read("en")).toEqual(english);
    });

    function queuedWriters(gate: Pick<Database["$client"], "query">, count: number) {
      return vi.waitFor(
        async () => {
          const { rows } = await gate.query(
            `with recursive queue(pid) as (
              select pg_backend_pid()
              union
              select l.pid from pg_locks l join queue q on q.pid = any(pg_blocking_pids(l.pid))
              where not l.granted
            ) select count(*)::int - 1 as waiting from queue`,
          );
          expect(rows[0].waiting).toBe(count);
        },
        { timeout: 5000 },
      );
    }

    test("a bilingual Lesson edit rejects invalid, foreign and stale pairs and rolls back a database failure", async () => {
      const { call, client } = await connect();
      const other = await connect();
      await call("upsert_topics", { topics: [{ slug: "keys", title: "Ключи", language: "ru" }] });
      const block = { type: "theory", id: "key", markdown: "Поле" };
      const { id } = await call("create_lesson", { topic: "keys", title: "Ключ", blocks: [block] });
      const read = () => call("get_lesson", { id, language: "en" });
      const initial = await read();
      const link = { type: "link", id: "docs", url: "https://example.com", title: "Документация" };
      const term = { id: "term", term: "Ключ", definition: "Имя поля" };
      const translation = {
        language: "en",
        title: "Key",
        expectedHash: initial.translationHash,
        terms: [{ id: term.id, term: "Key", definition: "Field name" }],
        blocks: [
          { ...block, markdown: "Field" },
          { ...link, title: "Docs" },
        ],
      };
      const pair = { id, expectedRevision: 1, blocks: [block, link], terms: [term], translation };
      const original = await call("get_lesson", { id });
      for (const dryRun of [true, false]) {
        const input = { ...pair, dryRun };
        expect(await other.call("update_lesson", input, true)).toEqual({ error: "Not found" });
        for (const invalid of [
          { language: "en" },
          { expectedRevision: undefined },
          { expectedRevision: 2 },
          { blocks: [{ ...block, id: undefined }] },
          { terms: [{ ...term, id: undefined }] },
          { blocks: [block] },
          { translation: { ...translation, language: "ru" } },
          { translation: { ...translation, terms: [] } },
          { translation: { ...translation, blocks: [block] } },
          { translation: { ...translation, blocks: [block, { ...link, id: "foreign" }] } },
          {
            translation: {
              ...translation,
              blocks: [block, { ...link, url: "https://other.example" }],
            },
          },
        ]) {
          expect((await call("update_lesson", { ...input, ...invalid }, true)).error).toBeTruthy();
        }
        for (const invalid of [
          { blocks: [block, block] },
          { translation: { ...translation, userId: other.user.id } },
          { translation: { ...translation, language: "fr" } },
          { translation: { ...translation, blocks: [block, { ...link, url: undefined }] } },
        ]) {
          expect(
            (await client.callTool({ name: "update_lesson", arguments: { ...input, ...invalid } }))
              .isError,
          ).toBe(true);
        }
        // PostgreSQL rejects a NUL in text on the second write, after the original UPDATE.
        expect(
          await call(
            "update_lesson",
            { ...input, translation: { ...translation, title: "bad\0text" } },
            true,
          ),
        ).toEqual({ error: "Tool operation failed" });
      }
      expect(await call("get_lesson", { id })).toEqual(original);
      expect(await read()).toEqual(initial);
      const preview = await call("update_lesson", { ...pair, dryRun: true });
      expect(preview.pair.previousHash).toBe(initial.translationHash);
      expect(
        (
          await call(
            "update_lesson",
            { ...pair, translation: { ...translation, expectedHash: undefined } },
            true,
          )
        ).error,
      ).toContain("expectedHash");
      await call("update_lesson", { id, language: "en", title: "Newer" });
      for (const dryRun of [true, false]) {
        expect((await call("update_lesson", { ...pair, dryRun }, true)).error).toContain(
          "expectedHash",
        );
      }
      expect(await call("get_lesson", { id })).toEqual(original);
      expect(await read()).toMatchObject({ title: "Newer", revision: 1 });
      const fresh = { ...translation, expectedHash: (await read()).translationHash };
      await call("update_lesson", { ...pair, translation: fresh });
      expect(await read()).toMatchObject({
        terms: translation.terms,
        blocks: translation.blocks,
        revision: 2,
      });
    }, 15000);

    test("two bilingual Lesson writers serialize while readers see a coherent pair", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "one", title: "Один", language: "ru" }] });
      const { id } = await call("create_lesson", { topic: "one", title: "Один", blocks: [] });
      await call("update_lesson", { id, language: "en", title: "One" });
      const read = () => call("get_lesson", { id, language: "en" });
      const before = await read();
      const write = (title: string, english: string, error: boolean) =>
        call(
          "update_lesson",
          {
            id,
            expectedRevision: 1,
            title,
            translation: {
              language: "en",
              title: english,
              blocks: [],
              expectedHash: before.translationHash,
            },
          },
          error,
        );
      const gate = await environment().db.$client.connect();
      let first, second;
      try {
        await gate.query("begin");
        await gate.query(
          "select lesson_id from lesson_translations where lesson_id=$1 for update",
          [id],
        );
        first = write("Два", "Two", false);
        await queuedWriters(gate, 1);
        second = write("Три", "Three", true);
        await queuedWriters(gate, 2);
        expect(await read()).toEqual(before);
        expect(await call("get_lesson", { id })).toMatchObject({ title: "Один", revision: 1 });
      } finally {
        await gate.query("rollback");
        gate.release();
      }
      const [winner, late] = await Promise.all([first, second]);
      expect(winner).toMatchObject({ title: "Два", revision: 2 });
      expect(late.error).toContain("at revision 2");
      expect(await read()).toMatchObject({
        title: "Two",
        translation: "up_to_date",
        revision: 2,
        translationHash: winner.pair.translationHash,
      });
    }, 15000);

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
        {
          id: "pair",
          type: "comparison",
          language: "text",
          beforeTitle: "Agenda",
          before: "Consider a repair.",
          afterTitle: "Minutes",
          after: "The vote was postponed.",
        },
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

    async function runnerClient(perMinute = "100", authorPerMinute = "100") {
      const fake = await fakeRunner();
      onTestFinished(() => fake.close());
      const appSecret = randomUUID();
      const app = await startBuiltServer({
        DATABASE_URL: process.env.DATABASE_URL_TEST,
        NUXT_APP_SECRET: appSecret,
        NUXT_RUNNER_PER_MINUTE: perMinute,
        NUXT_RUNNER_AUTHOR_PER_MINUTE: authorPerMinute,
        ...fake.env,
      });
      onTestFinished(() => app.close());
      const author = await connect(undefined, app.origin);
      return { fake, app, appSecret, author, call: author.call };
    }

    async function runnerFixture(perMinute = "100", authorPerMinute = "100") {
      const client = await runnerClient(perMinute, authorPerMinute);
      return { ...client, ...(await outputLesson(client.call)) };
    }

    async function outputLesson(call: Awaited<ReturnType<typeof connect>>["call"]) {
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
      return { ref, id, topicId: output };
    }

    test("Code Block experiment readers preserve a paired Lesson and enforce the release phase", async () => {
      const {
        fake,
        author: { user, call, client },
      } = await runnerClient();
      const rollback = await startBuiltServer({
        DATABASE_URL: process.env.DATABASE_URL_TEST,
        NODE_ENV: "test",
        TEST_CODE_EXPERIMENT_WRITES: "0",
        NUXT_APP_SECRET: environment().sessionSecret,
      });
      onTestFinished(() => rollback.close());
      const reader = await connectAs(user, rollback.origin);
      const { tools } = await reader.client.listTools();
      const writer = await client.listTools();
      for (const name of [
        "create_lesson",
        "update_lesson",
        "update_lesson_block",
        "insert_lesson_block",
        "edit_lesson_blocks",
      ]) {
        expect(tools.find((t) => t.name === name)?.description).toContain(
          "experiment writes are disabled",
        );
        expect(writer.tools.find((t) => t.name === name)?.description).toContain(
          "A runnable edit-code Block can include experiment",
        );
      }
      const { id, ref } = await outputLesson(call);
      const trackId = ref.trackId;
      await call("update_track", {
        id: trackId,
        availableLanguages: ["en", "ru"],
        translation: { language: "ru", title: "Таймеры", description: "Изучите задержку." },
      });
      await call("update_topic", { slug: "output", language: "ru", title: "Таймеры" });
      const owner = forUser(environment().db, user.id);
      expect((await owner.markLessonRead(id, { trackId }))?.firstRead).toBe(true);
      const experiment = {
        instructions: "Change **pause** from 60 to 0.",
        interpretation: "The timer still runs asynchronously.",
      };
      const ru = {
        instructions: "Замените **60** на 0.",
        interpretation: "Таймер всё равно срабатывает асинхронно.",
      };
      const original = {
        ...example,
        mode: "edit-code",
        code: "const pause = 60; setTimeout(() => console.log(pause), pause);",
        expectedOutput: "60\n",
        explanation: "Watch the delay.",
        experiment,
      };
      const en = () => reader.call("get_lesson", { id });
      const translated = () => reader.call("get_lesson", { id, language: "ru" });
      const before = await translated();
      const block = {
        id: "demo",
        type: "code",
        language: "ts",
        runtime: "node-26",
        mode: "edit-code",
        runnable: true,
        explanation: "Проследите за задержкой.",
        experiment: ru,
      };
      const translation = {
        language: "ru",
        title: "Задержка",
        blocks: [block],
        expectedHash: before.translationHash,
      };
      const pair = { id, expectedRevision: 1, blocks: [original], translation };
      const disabled = async (args: object) => {
        const result = await reader.call("update_lesson", { ...args }, true);
        expect(result.error).toMatch(/experiment writes are disabled/);
      };
      await disabled({ ...pair, dryRun: true });
      await disabled(pair);
      expect(await translated()).toEqual(before);
      const preview = await call("update_lesson", { ...pair, dryRun: true });
      expect(preview.pair).toMatchObject({
        revision: 2,
        previousHash: before.translationHash,
        changedQuestions: [],
      });
      expect(await translated()).toEqual(before);
      const saved = await call("update_lesson", pair);
      expect(saved.pair).toEqual(preview.pair);
      expect(await en()).toMatchObject({ blocks: [original] });
      const text = await translated();
      expect(text).toMatchObject({
        revision: 2,
        translation: "up_to_date",
        translationHash: saved.pair.translationHash,
        blocks: [{ ...block, code: original.code }],
      });
      expect(text.blocks[0]).not.toHaveProperty("expectedOutput");
      expect((await owner.markLessonRead(id, { trackId }))?.firstRead).toBe(false);
      await disabled({
        id,
        title: "Must roll back",
        expectedRevision: 2,
        translation: {
          ...translation,
          expectedHash: text.translationHash,
          blocks: [{ ...block, experiment }],
        },
      });
      expect(await en()).toMatchObject({ revision: 2, title: "Observe" });
      expect(await translated()).toEqual(text);
      expect((await call("update_lesson", pair, true)).error).toContain("at revision 2");
      expect((await call("update_lesson", { ...pair, expectedRevision: 2 }, true)).error).toContain(
        "expectedHash",
      );
      for (const format of ["json", "markdown"]) {
        const read = async (exclude: string[]) =>
          JSON.stringify(
            (await reader.call("get_track_content", { trackId, language: "ru", format, exclude }))
              .topics[0].lessons[0],
          );
        expect(await read([])).toContain(ru.interpretation);
        const visible = await read(["solutions"]);
        expect(visible).toContain(ru.instructions);
        expect(visible).not.toContain(ru.interpretation);
        expect(visible).not.toContain(experiment.interpretation);
      }
      const review = await reader.call("get_lesson_review_view", {
        trackId,
        lessonId: id,
        language: "ru",
        blockId: "demo",
        side: "after",
      });
      expect(review.learner.lessons[0].blocks[0].fields["experiment.instructions"]).toBe(
        "Замените 60 на 0.",
      );
      expect(JSON.stringify(review)).not.toContain(ru.interpretation);
      const clear = {
        id,
        ops: [{ op: "patch", blockId: "demo", set: { experiment: null } }],
      };
      expect((await reader.call("edit_lesson_blocks", clear, true)).error).toContain(
        "experiment writes are disabled",
      );
      expect(
        (await call("update_lesson_block", { id, blockId: "demo", block: example }, true)).error,
      ).toContain("Reread");
      expect(await translated()).toEqual(text);
      await checkPanelActions(call, trackId, id, fake);
      await call("edit_lesson_blocks", clear);
      expect((await en()).blocks[0]).not.toHaveProperty("experiment");
      expect((await translated()).blocks[0]).not.toHaveProperty("experiment");
    }, 30000);

    test.runIf(process.env.RUNNER_TEST_ENGINE)(
      "check_track runs experiment controls in the sandbox",
      async () => {
        const origin = await experimentServer(process.env.RUNNER_TEST_ENGINE!);
        const { call } = await connect(undefined, origin);
        const { ref, id } = await outputLesson(call);
        await experimentControls(call, ref.trackId, id);
      },
      300000,
    );

    test("check_track replays the declared experiment through the learner's editor", async () => {
      const { call, ref, id, fake } = await runnerFixture();
      await experimentControls(call, ref.trackId, id, fake);
    }, 45000);

    test("check_track binds the experiment to the Owner, program and visible instructions", async () => {
      const { call, ref, id, fake, app } = await runnerFixture();
      const other = await connect(undefined, app.origin);
      await experimentGuards(call, other.call, ref.trackId, id, fake);
    }, 45000);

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
      expect((await preview()).results[0].outputCheck).toEqual({
        status: "not_verified",
        reason: "timeout",
      });
      fake.result.status = "ok";
      fake.status = 502;
      expect((await preview()).results[0].outputCheck).toEqual({
        status: "not_verified",
        reason: "runner_unavailable",
      });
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
      expect(report.outputChecks).toEqual({
        cached: 0,
        total: 1,
        verified: 1,
        matched: 0,
        mismatched: 1,
        notVerified: 0,
        pending: 0,
      });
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
      const replay = await call("check_track", ref);
      expect(replay.outputChecks).toEqual({ ...report.outputChecks, cached: 1 });
      expect(replay.issues).toEqual(report.issues);
      expect((await call("get_track_scorecard", ref)).nextActions).toContainEqual(
        expect.objectContaining({ code: "code_output_failed", targetId: "demo" }),
      );
      expect(fake.requests).toHaveLength(1);
      fake.status = 503;
      const unavailable = await call("check_track", { ...ref, recheck: true });
      expect(unavailable.outputChecks).toEqual({
        cached: 0,
        total: 1,
        verified: 0,
        matched: 0,
        mismatched: 0,
        notVerified: 0,
        pending: 1,
        nextCursor: expect.any(String),
        reason: "runner_busy",
        retryAfterSeconds: 2,
      });
      expect(JSON.stringify(unavailable)).not.toMatch(/expected_output_mismatch|not_verified/);
      const outsider = await connect(undefined, app.origin);
      for (const other of [learner, outsider]) {
        expect(
          await other.call(
            "check_track",
            { ...ref, outputCursor: unavailable.outputChecks.nextCursor },
            true,
          ),
        ).toEqual({ error: "Not found" });
        expect(await other.call("validate_exercise", ref, true)).toEqual({ error: "Not found" });
      }
      expect(fake.requests).toHaveLength(2);
    }, 15000);

    test("Expected Output checks skip nondeterministic examples but report every mismatch past ten", async () => {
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
        expectedOutput: i < 11 ? "" : example.expectedOutput,
      }));
      await call("update_lesson", { id, blocks: [random, ...programs] });
      const report = await call("check_track", ref);
      expect(fake.requests).toHaveLength(12);
      expect(fake.requests.every((r) => r.files[0]?.content === example.code)).toBe(true);
      expect(report.outputChecks).toEqual({
        cached: 0,
        total: 12,
        verified: 12,
        matched: 1,
        mismatched: 11,
        notVerified: 0,
        pending: 0,
      });
      expect(report.runnerBudget.remaining).toBe(88);
      expect(
        report.issues.filter((i: { code: string }) => i.code === "expected_output_mismatch"),
      ).toMatchObject(programs.slice(0, 11).map(({ id }) => ({ blockId: id })));
      fake.status = 429;
      const limited = await call("check_track", { ...ref, recheck: true });
      expect(limited.outputChecks).toEqual({
        cached: 0,
        total: 12,
        verified: 0,
        matched: 0,
        mismatched: 0,
        notVerified: 0,
        pending: 12,
        nextCursor: expect.any(String),
        reason: "runner_rate_limited",
        retryAfterSeconds: 7,
      });
      expect(limited.runnerBudget.remaining).toBe(87);
      expect(fake.requests).toHaveLength(13);
    }, 15000);

    function outputPrograms(count: number) {
      return Array.from({ length: count }, (_, i) => ({
        ...example,
        id: "p" + i,
        code: `console.log(${i})`,
        expectedOutput: "",
      }));
    }

    test("check_track reports unverified blocks, stops when the runner is down, and warns on a nonzero exit", async () => {
      const { fake, call, ref, id, topicId, author } = await runnerFixture();
      await author.seedBlocks(id, outputPrograms(4));
      fake.replies.push(
        { status: "timeout", stdout: "", exitCode: null },
        { stdout: "", exitCode: 2 },
      );
      fake.statusAt.set(3, 502);
      const report = await call("check_track", ref);
      expect(report.ok).toBe(true);
      expect(report.outputChecks).toEqual({
        cached: 0,
        total: 4,
        verified: 1,
        matched: 1,
        mismatched: 0,
        notVerified: 1,
        pending: 2,
        nextCursor: expect.any(String),
        reason: "runner_unavailable",
      });
      expect(fake.requests).toHaveLength(3);
      expect(report.issues).toContainEqual(
        expect.objectContaining({
          code: "expected_output_not_verified",
          severity: "warning",
          slugs: ["output"],
          topicId,
          lessonId: id,
          blockId: "p0",
          patchPath: "expectedOutput",
          message: expect.stringMatching(/timeout/),
        }),
      );
      expect(report.issues).toContainEqual(
        expect.objectContaining({
          code: "expected_output_nonzero_exit",
          severity: "warning",
          slugs: ["output"],
          topicId,
          lessonId: id,
          blockId: "p1",
          message: expect.stringMatching(/expectedOutput[\s\S]*code 2/),
        }),
      );
      expect(
        report.issues.filter((issue: { code: string }) =>
          issue.code.startsWith("expected_output_"),
        ),
      ).toHaveLength(2);
      fake.result.stdout = "";
      const rest = await call("check_track", {
        ...ref,
        outputCursor: report.outputChecks.nextCursor,
      });
      expect(rest.outputChecks).toEqual({
        cached: 0,
        total: 4,
        verified: 2,
        matched: 2,
        mismatched: 0,
        notVerified: 0,
        pending: 0,
        checkedBefore: 2,
      });
      expect(fake.requests).toHaveLength(5);
      const refreshed = await call("check_track", ref);
      expect(refreshed.outputChecks).toMatchObject({ cached: 3, matched: 4, pending: 0 });
      expect(refreshed.issues).toContainEqual(
        report.issues.find(
          (issue: { code: string }) => issue.code === "expected_output_nonzero_exit",
        ),
      );
      expect(fake.requests).toHaveLength(6);
      expect(
        rest.issues.filter((issue: { code: string }) => issue.code.startsWith("expected_output_")),
      ).toEqual([]);
    }, 15000);

    test("check_track resumes after the author budget resets, with no gaps or duplicate runs", async () => {
      const { app, fake, ref, id, call, author } = await runnerFixture("100", "5");
      const blocks = outputPrograms(8);
      await author.seedBlocks(id, blocks);
      fake.replies.push({ stdoutTruncated: true });
      const first = await call("check_track", ref);
      expect(first.outputChecks).toEqual({
        cached: 0,
        total: 8,
        verified: 4,
        matched: 0,
        mismatched: 4,
        notVerified: 1,
        pending: 3,
        reason: "runner_rate_limited",
        retryAfterSeconds: first.runnerBudget.resetsInSeconds,
        nextCursor: expect.any(String),
      });
      expect(fake.requests).toHaveLength(5);
      const outputCursor = first.outputChecks.nextCursor;
      await app.setTime(Date.now() + 61_000);
      const rest = await call("check_track", { ...ref, outputCursor });
      expect(rest.outputChecks).toEqual({
        cached: 0,
        total: 8,
        verified: 3,
        matched: 0,
        mismatched: 3,
        notVerified: 0,
        pending: 0,
        checkedBefore: 5,
      });
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual(blocks.map((b) => b.code));
      const outputIssue = (issue: { code: string }) => issue.code.startsWith("expected_output_");
      expect(rest.issues.filter((issue: { code: string }) => !outputIssue(issue))).toEqual(
        first.issues.filter((issue: { code: string }) => !outputIssue(issue)),
      );
      expect(
        first.issues.filter(
          (issue: { code: string }) => issue.code === "expected_output_not_verified",
        ),
      ).toMatchObject([
        {
          blockId: "p0",
          lessonId: id,
          patchPath: "expectedOutput",
          message: expect.stringMatching(/stdout_truncated/),
        },
      ]);
      expect(rest.issues.filter(outputIssue)).toMatchObject([
        { code: "expected_output_mismatch", blockId: "p5" },
        { code: "expected_output_mismatch", blockId: "p6" },
        { code: "expected_output_mismatch", blockId: "p7" },
      ]);
    }, 15000);

    test("check_track retries a Block interrupted by its deadline", async () => {
      const { fake, id, call, ref, author } = await runnerFixture();
      const blocks = outputPrograms(3);
      await author.seedBlocks(id, blocks);
      fake.holdAt = 2;
      const { outputChecks } = await call("check_track", ref);
      expect(outputChecks).toMatchObject({
        verified: 1,
        notVerified: 0,
        pending: 2,
        reason: "timeout",
        nextCursor: expect.any(String),
      });
      const rest = await call("check_track", { ...ref, outputCursor: outputChecks.nextCursor });
      expect(rest.outputChecks).toMatchObject({ verified: 2, checkedBefore: 1, pending: 0 });
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual(
        [0, 1, 1, 2].map((i) => blocks[i]!.code),
      );
      const replay = await call("check_track", ref);
      expect(replay.outputChecks).toMatchObject({ total: 3, cached: 3, mismatched: 3, pending: 0 });
      expect(fake.requests).toHaveLength(4);
    }, 40_000);

    test("check_track resumes by identity through edits and rejects invalid output cursors before running", async () => {
      const { fake, id, call, ref, author } = await runnerFixture();
      const [a, b, c, d] = outputPrograms(4) as [
        typeof example,
        typeof example,
        typeof example,
        typeof example,
      ];
      await author.seedBlocks(id, [a, b, c, d]);
      fake.statusAt.set(3, 503);
      const { outputChecks } = await call("check_track", ref);
      expect(outputChecks).toMatchObject({
        verified: 2,
        pending: 2,
        reason: "runner_busy",
        retryAfterSeconds: 2,
      });
      const outputCursor = outputChecks.nextCursor;
      const other = await call("create_track", { title: "Other", slug: "other" });
      for (const args of [
        { ...ref, outputCursor: "" },
        { ...ref, outputCursor: outputCursor + "!" },
        { trackId: other.id, outputCursor },
      ])
        expect((await call("check_track", args, true)).error).toMatch(/invalid outputCursor/i);
      expect(fake.requests).toHaveLength(3);
      const { expectedOutput: _omitted, ...noOutput } = c;
      for (const blocks of [
        [b, c, d],
        [b, noOutput, d],
        [b, d],
      ]) {
        await author.seedBlocks(id, blocks);
        const resume = await call("check_track", { ...ref, outputCursor, recheck: true });
        expect(resume.outputChecks).toMatchObject({ checkedBefore: 1, pending: 0 });
      }
      expect(fake.requests.slice(3).map((r) => r.files[0]?.content)).toEqual([
        c.code,
        d.code,
        d.code,
        d.code,
      ]);
      // Interrupt the final candidate and then remove it and its only neighbour.
      // An unrelated new candidate cannot prove the old pass is complete.
      fake.statusAt.set(fake.requests.length + 2, 503);
      const end = (await call("check_track", { ...ref, recheck: true })).outputChecks;
      expect(end.pending).toBe(1);
      const resume = () => call("check_track", { ...ref, outputCursor: end.nextCursor });
      await author.seedBlocks(id, [a]);
      const count = fake.requests.length;
      expect(
        (await call("check_track", { ...ref, outputCursor: end.nextCursor }, true)).error,
      ).toMatch(/stale outputCursor/i);
      await author.seedBlocks(id, [{ type: "theory", markdown: "No candidates remain." }]);
      expect((await resume()).outputChecks).toMatchObject({
        total: 0,
        pending: 0,
        checkedBefore: 0,
      });
      expect(fake.requests).toHaveLength(count);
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
      const { id: _id, ...body } = exerciseV2;
      const exercise = await author.call("create_track_exercise", {
        ...ref,
        body,
        unlockedBy: [id],
      });
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      await reader.enrollTrack((await owner.getPublicHandle())!, track!.slug);
      await reader.updateProfile({ preferredLanguage: "ru" });
      const block = { exerciseId: exercise.id };
      const target = { ...block, stepId: "first" };
      return { ...fixture, owner, reader, learner, block, target };
    }

    function expectLearnerResult(value: unknown) {
      expect(JSON.stringify(value)).not.toMatch(
        /hiddenTest|private-(?:id|case|test)|SECRET|solutionViewed|solution_viewed|submissionId/,
      );
    }

    test("the MCP contract accepts only Track targets for Exercise practice", async () => {
      const { client } = await connect();
      const names = (await client.listTools()).tools.map(({ name }) => name);
      for (const name of [
        "draft_exercise_migration",
        "migrate_lesson_exercises",
        "get_exercise_attempt",
      ])
        expect(names).not.toContain(name);
      for (const name of [
        "list_exercise_attempts",
        "submit_exercise_attempt",
        "get_next_exercise_hint",
        "reveal_exercise_solution",
        "assess_exercise_attempt",
        "validate_exercise",
      ]) {
        expect(names).toContain(name);
        const legacy = { lessonId: randomUUID(), blockId: "old" };
        for (const target of [
          legacy,
          { id: legacy.lessonId, blockId: "old" },
          { ...legacy, exerciseId: randomUUID() },
        ]) {
          const opts =
            name === "reveal_exercise_solution"
              ? { learnerRequested: true }
              : name === "submit_exercise_attempt"
                ? { answer: "text" }
                : name === "assess_exercise_attempt"
                  ? { attemptId: randomUUID(), assessment: "got-it" }
                  : {};
          expect(await client.callTool({ name, arguments: { ...target, ...opts } })).toMatchObject({
            isError: true,
          });
        }
      }
    });

    test("Lesson writes reject new Exercise Blocks and leave the Lesson unchanged", async () => {
      const { call, client } = await connect();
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
          expect(await client.callTool({ name, arguments: args })).toMatchObject({ isError: true });
        }
      }
      expect(await call("get_lesson", { id })).toMatchObject({ revision, blocks: [theory] });
    });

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
        const body = referenceBody({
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
        expect(
          await author.client.callTool({
            name: "assess_exercise_attempt",
            arguments: { ...assessment, assessment: "partly" },
          }),
        ).toMatchObject({ isError: true });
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

    test("answer Steps keep private keys by id on an Owner edit, or replace and regrade on a new hash", async () => {
      const { call, author, ref, id, fake, app } = await runnerFixture();
      const owner = forUser(environment().db, author.user.id);
      const common = { kind: "answer", hints: [], explanation: "Read the map." };
      const place = {
        ...common,
        id: "place",
        instructions: "Name the city.",
        mode: "text",
        acceptedAnswers: ["  ATHENS ", "Pallas-private"],
      };
      const count = {
        ...common,
        id: "count",
        instructions: "How far?",
        mode: "number",
        value: 123.456,
        tolerance: 0.0123,
      };
      const body = {
        type: "exercise",
        title: "A map",
        difficulty: "easy",
        introduction: "Locate the city.",
        capstone: false,
        statement: {
          goal: "Read a map.",
          requirements: [],
          constraints: [],
          estimatedMinutes: 3,
          examples: [],
        },
        steps: [place, count],
      };
      const create = { ...ref, unlockedBy: [id], body };
      for (const [step, field] of [
        [{ ...place, acceptedAnswers: undefined }, "acceptedAnswers"],
        [{ ...place, acceptedAnswers: ["valid", " "] }, "acceptedAnswers"],
        [{ ...count, tolerance: -1 }, "tolerance"],
        [{ ...count, tolerance: undefined }, "tolerance"],
      ] as const) {
        const response = await author.client.callTool({
          name: "validate_exercise",
          arguments: { exercise: { ...body, steps: [step] } },
        });
        expect(response.isError).toBe(true);
        expect(JSON.stringify(response.content)).toContain(field);
      }
      const saved = await call("create_track_exercise", create);
      const target = { exerciseId: saved.id };
      const get = () => call("get_track_exercise", target);
      const original = await get();
      function privateKeys(...values: unknown[]) {
        expect(JSON.stringify(values)).not.toMatch(
          /acceptedAnswers|ATHENS|Pallas-private|tolerance|123\.456|0\.0123|Sparta-private|456\.789|Афины|Секрет/,
        );
      }
      privateKeys(
        original,
        saved,
        await call("list_track_exercises", ref),
        await call("get_track_graph", ref),
      );
      expect((await call("validate_exercise", target)).findings).toEqual([]);
      const update = { ...target, expectedRevision: original.revision };
      const [text, numeric] = original.body.steps;
      for (const altered of [
        [{ ...text, id: "new" }, numeric],
        [{ ...text, mode: "number" }, numeric],
        [text, { ...numeric, value: 987 }],
        [text, { ...numeric, tolerance: 0 }],
        [{ ...text, acceptedAnswers: [] }, numeric],
      ]) {
        const result = await author.client.callTool({
          name: "update_track_exercise",
          arguments: { ...update, body: { ...original.body, steps: altered } },
        });
        expect(result.isError).toBe(true);
        expect(await get()).toEqual(original);
      }
      const edited = { ...original.body, title: "A new title", steps: [numeric, text] };
      const kept = await call("update_track_exercise", { ...update, body: edited });
      expect(
        (await call("update_track_exercise", { ...update, body: edited }, true)).error,
      ).toMatch(/revision/);
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      const learner = await connect(undefined, app.origin);
      const reader = forUser(environment().db, learner.user.id);
      const submit = (stepId: string, answer: string) =>
        learner.call("submit_exercise_attempt", { ...target, stepId, answer });
      const read = () => learner.call("read_track_exercise", target);
      await reader.enrollTrack((await owner.getPublicHandle())!, track!.slug);
      expect(
        await learner.call(
          "submit_exercise_attempt",
          { ...target, stepId: "place", answer: "athens" },
          true,
        ),
      ).toEqual({ error: "Not found" });
      await reader.markLessonRead(id);
      const failed = await submit("count", "0");
      expect(failed).toMatchObject({ serverVerified: true, assessment: "not-yet" });
      expect(
        await learner.call(
          "assess_exercise_attempt",
          { ...target, attemptId: failed.id, assessment: "got-it" },
          true,
        ),
      ).toEqual({ error: "Not found" });
      expect(await submit("place", "Athens!")).toMatchObject({
        serverVerified: true,
        assessment: "got-it",
      });
      expect(await read()).toMatchObject({
        outcome: "not-started",
        steps: [{ solved: false }, { solved: true }],
      });
      await owner.markLessonRead(id);
      expect(
        await call("submit_exercise_attempt", { ...target, stepId: "count", answer: "123,46" }),
      ).toMatchObject({ assessment: "got-it" });
      const replaced = await call("update_track_exercise", {
        ...target,
        expectedRevision: kept.revision,
        body: {
          ...edited,
          steps: [
            { ...numeric, value: 456.789, tolerance: 0.002 },
            { ...text, acceptedAnswers: ["Sparta-private"] },
          ],
        },
      });
      expect(replaced.hash).not.toBe(kept.hash);
      expect(await read()).toMatchObject({
        hash: replaced.hash,
        steps: [{ solved: false }, { solved: false }],
      });
      expect((await submit("place", "Athens!")).assessment).toBe("not-yet");
      expect((await submit("count", "123,46")).assessment).toBe("not-yet");
      expect((await submit("count", "456,791")).assessment).toBe("got-it");
      const delivery = {
        ...target,
        stepId: "place",
        answer: "sparta-PRIVATE.",
        submissionId: randomUUID(),
      };
      const passed = await learner.call("submit_exercise_attempt", delivery);
      expect(passed).toMatchObject({ assessment: "got-it", serverVerified: true });
      expect(await learner.call("submit_exercise_attempt", delivery)).toEqual(passed);
      const history = await learner.call("list_exercise_attempts", target);
      expect(history).toHaveLength(6);
      expect(history.at(-1)).toMatchObject({ versionStatus: "outdated" });
      expect((await read()).outcome).toBe("solved");
      privateKeys(
        kept,
        replaced,
        await get(),
        await read(),
        failed,
        passed,
        history,
        await learner.call("get_track_graph", ref),
      );
      expect(fake.requests).toHaveLength(0);
    }, 20000);

    test("a single answer Step accepts original and current Reading Language variants, never stale or foreign keys", async () => {
      const { call, ref, author, id, fake } = await runnerFixture();
      const owner = forUser(environment().db, author.user.id);
      await owner.updateTrack(ref.trackId, { language: "en", availableLanguages: ["en", "ru"] });
      await owner.markLessonRead(id);
      const body = {
        type: "exercise",
        kind: "answer",
        mode: "text",
        title: "Capital",
        difficulty: "easy",
        capstone: false,
        introduction: "Recall the capital.",
        statement: {
          goal: "Name it.",
          requirements: [],
          constraints: [],
          estimatedMinutes: 2,
          examples: [],
        },
        hints: [],
        explanation: "Read the map.",
        acceptedAnswers: ["Athens"],
      };
      const translation = {
        language: "ru",
        exercise: { title: "Столица", acceptedAnswers: ["Афины"] },
      };
      const create = { ...ref, unlockedBy: [id], body, translation };
      expect(
        (
          await call(
            "create_track_exercise",
            { ...create, translation: { language: "ru", exercise: { title: "Столица" } } },
            true,
          )
        ).error,
      ).toMatch(/acceptedAnswers/);
      const saved = await call("create_track_exercise", create);
      const target = { exerciseId: saved.id };
      const get = () => call("get_track_exercise", target);
      const redacted = await get();
      expect(redacted.translations).toEqual([
        { language: "ru", status: "current", exercise: { title: "Столица" } },
      ]);
      expect(
        (await call("list_track_exercises", ref)).find((e: { id: string }) => e.id === saved.id),
      ).not.toHaveProperty("translations");
      expect(JSON.stringify(redacted)).not.toMatch(/acceptedAnswers|Афины|Athens/);
      const { language, exercise } = redacted.translations[0];
      expect(
        (
          await call(
            "update_track_exercise",
            {
              ...target,
              expectedRevision: redacted.revision,
              body: { ...body, acceptedAnswers: ["Rome"] },
              translation: { language, exercise },
            },
            true,
          )
        ).error,
      ).toMatch(/acceptedAnswers/);
      expect(await get()).toEqual(redacted);
      const edit = await call("update_track_exercise", {
        ...target,
        expectedRevision: redacted.revision,
        body: { ...redacted.body, title: "City" },
        translation: { language, exercise },
      });
      expect(await call("read_track_exercise", { ...target, language: "ru" })).toMatchObject({
        body: { title: "Столица" },
      });
      const answer = async (language: string, answer: string) =>
        (await call("submit_exercise_attempt", { ...target, language, answer })).assessment;
      expect(await answer("en", "афины")).toBe("not-yet");
      expect(await answer("ru", "афины")).toBe("got-it");
      const second = await call("create_track_exercise", create);
      expect(
        (
          await call("submit_exercise_attempt", {
            exerciseId: second.id,
            language: "ru",
            answer: "ATHENS.",
          })
        ).assessment,
      ).toBe("got-it");
      const replacement = await call("update_track_exercise", {
        ...target,
        expectedRevision: edit.revision,
        translation: {
          language: "ru",
          exercise: { title: "Столица", acceptedAnswers: ["Спарта"] },
        },
      });
      expect(replacement.hash).not.toBe(edit.hash);
      const third = await call("create_track_exercise", create);
      await call("update_track_exercise", {
        exerciseId: third.id,
        expectedRevision: third.revision,
        body: { ...body, acceptedAnswers: ["Sparta"] },
      });
      const stale = await call("get_track_exercise", { exerciseId: third.id });
      expect(stale.translations).toEqual([
        { language: "ru", status: "stale", exercise: { title: "Столица" } },
      ]);
      expect(JSON.stringify(stale)).not.toMatch(/acceptedAnswers|Афины|Sparta/);
      expect(
        await call("read_track_exercise", { exerciseId: third.id, language: "ru" }),
      ).toMatchObject({ body: { title: "Capital" } });
      expect(
        (
          await call("submit_exercise_attempt", {
            exerciseId: third.id,
            language: "ru",
            answer: "афины",
          })
        ).assessment,
      ).toBe("not-yet");
      expect(fake.requests).toHaveLength(0);
    }, 15000);

    test("order Steps keep a language-neutral private key through owner edits and learner attempts", async () => {
      const { call, author, app, ref, id, fake } = await runnerFixture();
      const owner = forUser(environment().db, author.user.id);
      await owner.updateTrack(ref.trackId, { language: "en", availableLanguages: ["en", "ru"] });
      const key = ["lake", "bridge", "square", "park"];
      const neutral = [...key].sort();
      const items = key.map((id) => ({ id, text: id.toUpperCase() }));
      const ids = (list: { id: string }[]) => list.map((item) => item.id);
      const body = {
        type: "exercise",
        title: "Places",
        kind: "order",
        difficulty: "easy",
        capstone: false,
        introduction: "Follow the path.",
        statement: {
          goal: "Put the stops in order.",
          estimatedMinutes: 3,
          requirements: [],
          constraints: [],
          examples: [],
        },
        hints: [{ tier: "nudge", text: "Look at the map." }],
        explanation: "Follow the arrows.",
        items,
      };
      for (const invalid of [
        items.slice(0, 2),
        Array.from({ length: 11 }, (_, i) => ({ id: String(i), text: String(i) })),
        [...items, items[0]],
        [...items, { id: "new", text: " " }],
      ]) {
        const result = await author.client.callTool({
          name: "validate_exercise",
          arguments: { exercise: { ...body, items: invalid } },
        });
        expect(result.isError).toBe(true);
        expect(JSON.stringify(result.content)).toContain("items");
      }
      const texts = ["Озеро", "Мост", "Площадь", "Парк"];
      const translated = items.map(({ id }, i) => ({ id, text: texts[i] })).reverse();
      const create = { ...ref, unlockedBy: [id], body };
      const translation = { language: "ru", exercise: { title: "Места", items: translated } };
      for (const wrong of [
        undefined,
        translated.slice(1),
        [...translated.slice(1), { id: "extra", text: "Дом" }],
      ]) {
        const response = await author.client.callTool({
          name: "create_track_exercise",
          arguments: {
            ...create,
            translation: { language: "ru", exercise: { title: "Места", items: wrong } },
          },
        });
        expect(response.isError).toBe(true);
      }
      const saved = await call("create_track_exercise", { ...create, translation });
      const target = { exerciseId: saved.id };
      const get = () => call("get_track_exercise", target);
      const original = await get();
      expect(ids(original.body.items)).toEqual(neutral);
      expect(ids(original.translations[0].exercise.items)).toEqual(neutral);
      expect((await call("validate_exercise", target)).findings).toEqual([]);
      const update = { ...target, expectedRevision: original.revision };
      const extra = { id: "tower", text: "Tower" };
      for (const change of [
        { items: [...items, extra] },
        { items: items.slice(1) },
        { correctOrder: key.slice(1) },
        { correctOrder: [...key.slice(1), "park"] },
      ]) {
        const response = await author.client.callTool({
          name: "update_track_exercise",
          arguments: { ...update, body: { ...body, ...change } },
        });
        expect(response.isError).toBe(true);
        expect(await get()).toEqual(original);
      }
      const edited = {
        ...original.body,
        items: original.body.items.map((item: { id: string; text: string }) => ({
          ...item,
          text: item.text + "!",
        })),
      };
      const kept = await call("update_track_exercise", {
        ...update,
        body: edited,
        translation: {
          language: original.translations[0].language,
          exercise: original.translations[0].exercise,
        },
      });
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      const learner = await connect(undefined, app.origin);
      const reader = forUser(environment().db, learner.user.id);
      await reader.enrollTrack((await owner.getPublicHandle())!, track!.slug);
      const read = (language = "en") =>
        learner.call("read_track_exercise", { ...target, language });
      const history = () => learner.call("list_exercise_attempts", target);
      expect(
        await learner.call("submit_exercise_attempt", { ...target, order: neutral }, true),
      ).toEqual({ error: "Not found" });
      await reader.markLessonRead(id);
      const first = await read();
      expect(await read()).toEqual(first);
      const ru = await read("ru");
      expect(ids(first.body.items)).not.toEqual(key);
      expect(ids(ru.body.items)).toEqual(ids(first.body.items));
      for (const item of ru.body.items) expect(item.text).toBe(texts[key.indexOf(item.id)]);
      for (const order of [
        key.slice(1),
        [...key, "extra"],
        [...key.slice(1), "park"],
        [...key.slice(1), "extra"],
      ]) {
        const response = await learner.client.callTool({
          name: "submit_exercise_attempt",
          arguments: { ...target, order },
        });
        expect(response.isError).toBe(true);
      }
      expect(await history()).toEqual([]);
      const delivery = {
        ...target,
        order: ["bridge", "lake", "square", "park"],
        submissionId: randomUUID(),
      };
      const failed = await learner.call("submit_exercise_attempt", delivery);
      expect(failed).toMatchObject({
        assessment: "not-yet",
        order: delivery.order,
        serverVerified: true,
        inPlace: 2,
        feedback: "2 of 4 in place",
      });
      expect(await learner.call("submit_exercise_attempt", delivery)).toEqual(failed);
      expect(await history()).toEqual([failed]);
      expect((await read()).outcome).toBe("not-started");
      const serialized = JSON.stringify([
        saved,
        original,
        kept,
        await get(),
        await call("list_track_exercises", ref),
        first,
        ru,
        await read(),
        failed,
        await history(),
        await learner.call("get_progress"),
      ]);
      expect(serialized).not.toContain("correctOrder");
      expect(serialized).not.toContain(JSON.stringify(key));
      // Look through every response, including nested Translations, without
      // depending on JSON object property order or the language of the text.
      JSON.parse(serialized, (_name, value: unknown) => {
        if (Array.isArray(value) && value.every((item) => item && typeof item.id === "string"))
          expect(ids(value)).not.toEqual(key);
        return value;
      });
      expect(
        await learner.call("submit_exercise_attempt", { ...target, order: key, language: "ru" }),
      ).toMatchObject({ assessment: "got-it", order: key });
      expect((await read()).outcome).toBe("solved");
      const replaced = await call("update_track_exercise", {
        ...target,
        expectedRevision: kept.revision,
        body: { ...edited, correctOrder: [...key].reverse() },
      });
      expect(replaced.hash).not.toBe(kept.hash);
      expect((await history())[0].versionStatus).toBe("outdated");
      const stale = await get();
      expect(stale.translations[0].status).toBe("stale");
      expect(ids(stale.translations[0].exercise.items)).toEqual(neutral);
      expect(JSON.stringify(stale)).not.toContain("correctOrder");
      await owner.markLessonRead(id);
      expect((await call("submit_exercise_attempt", { ...target, order: key })).assessment).toBe(
        "not-yet",
      );
      expect(
        (await call("submit_exercise_attempt", { ...target, order: [...key].reverse() }))
          .assessment,
      ).toBe("got-it");
      const added = await call("update_track_exercise", {
        ...target,
        expectedRevision: replaced.revision,
        body: { ...edited, items: [...edited.items, extra], correctOrder: [extra.id, ...key] },
      });
      expect(ids((await get()).body.items)).toEqual([...neutral, extra.id]);
      await call("update_track_exercise", {
        ...target,
        expectedRevision: added.revision,
        body: { ...edited, correctOrder: key },
      });
      expect(ids((await get()).body.items)).toEqual(neutral);
      expect(fake.requests).toHaveLength(0);
    }, 20000);

    test("mixed answer Step, order Step and code Step close only after all three pass", async () => {
      const { call, ref, author, id, fake } = await runnerFixture();
      const owner = forUser(environment().db, author.user.id);
      await owner.markLessonRead(id);
      const { id: _id, ...body } = exerciseV2;
      const number = {
        id: "sum",
        kind: "answer",
        mode: "number",
        instructions: "Add one to two.",
        value: 3,
        tolerance: 0,
        hints: [],
        explanation: "Count forward.",
      };
      const { id: exerciseId } = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: {
          ...body,
          steps: [
            number,
            ...body.steps,
            {
              id: "sort",
              kind: "order",
              instructions: "Sort.",
              hints: [],
              explanation: "Count forward.",
              items: [
                { id: "b", text: "1" },
                { id: "c", text: "2" },
                { id: "a", text: "3" },
              ],
            },
          ],
        },
      });
      expect(
        (await call("submit_exercise_attempt", { exerciseId, stepId: "sum", answer: "3,0" }))
          .assessment,
      ).toBe("got-it");
      expect(fake.requests).toHaveLength(0);
      expect((await call("read_track_exercise", { exerciseId })).outcome).toBe("not-started");
      fake.replies.push(incrementReport(true));
      await call("submit_exercise_attempt", {
        exerciseId,
        stepId: "first",
        files: { "inc.js": "export const inc = n => n+1" },
      });
      expect(fake.requests).toHaveLength(1);
      expect((await call("read_track_exercise", { exerciseId })).outcome).toBe("not-started");
      const sort = (order: string[]) =>
        call("submit_exercise_attempt", { exerciseId, stepId: "sort", order });
      expect((await sort(["a", "b", "c"])).inPlace).toBe(0);
      expect((await call("read_track_exercise", { exerciseId })).outcome).toBe("not-started");
      expect((await sort(["b", "c", "a"])).assessment).toBe("got-it");
      expect((await call("read_track_exercise", { exerciseId })).outcome).toBe("solved");
      expect(fake.requests).toHaveLength(1);
    }, 15000);

    async function deletionFixture() {
      const fixture = await runnerFixture();
      const { call, ref, id, author, app } = fixture;
      const { db } = environment();
      const owner = forUser(db, author.user.id);
      await owner.updateTrack(ref.trackId, { language: "en", availableLanguages: ["en", "ru"] });
      const create = () =>
        call("create_track_exercise", {
          ...ref,
          body: {
            type: "exercise",
            kind: "answer",
            mode: "text",
            title: "Capital",
            introduction: "Name the capital of Greece.",
            difficulty: "easy",
            capstone: false,
            statement: explanation.statement,
            acceptedAnswers: ["Athens"],
            hints: [],
            explanation: "Check the map.",
          },
          unlockedBy: [id],
          translation: {
            language: "ru",
            exercise: { title: "Столица", acceptedAnswers: ["Афины"] },
          },
        });
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      async function enroll() {
        const learner = await connect(undefined, app.origin);
        const reader = forUser(db, learner.user.id);
        await reader.enrollTrack((await owner.getPublicHandle())!, track!.slug);
        await reader.markLessonRead(id);
        return { ...learner, reader };
      }
      return { ...fixture, owner, create, enroll };
    }

    async function exerciseRows(exerciseId: string) {
      const { rows } = await environment().db.$client.query(
        `select
          (select count(*)::int from track_exercise_translations where exercise_id=$1) as translations,
          (select count(*)::int from track_exercise_lessons where exercise_id=$1) as links,
          (select count(*)::int from track_exercise_sources where exercise_id=$1) as sources,
          (select count(*)::int from exercise_attempts where exercise_id=$1) as attempts,
          (select count(*)::int from track_exercise_outcomes where exercise_id=$1) as outcomes`,
        [exerciseId],
      );
      return rows[0];
    }
    const deletedRows = { translations: 0, links: 0, sources: 0, attempts: 0, outcomes: 0 };

    test("delete_track protects Enrollments and Track Exercise history before detaching anything", async () => {
      const { db } = environment();
      const {
        call,
        ref,
        id: lessonId,
        topicId,
        author,
        owner,
        create,
        enroll,
      } = await deletionFixture();
      const id = ref.trackId;
      await author.seedBlocks(lessonId, [
        {
          id: "q",
          type: "quiz",
          questions: [
            { prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
          ],
        },
      ]);
      const { id: exerciseId } = await create();
      const learner = await enroll(),
        left = await enroll(),
        revoked = await enroll();
      await left.reader.leaveTrack(id);
      await db.$client.query(
        "update enrollments set revoked_at=now() where user_id=$1 and track_id=$2",
        [revoked.user.id, id],
      );
      await learner.call("submit_exercise_attempt", { exerciseId, answer: "Sparta" });
      await learner.call("submit_exercise_attempt", { exerciseId, answer: "Athens" });
      await owner.markLessonRead(lessonId);
      await call("reveal_exercise_solution", { exerciseId, learnerRequested: true });
      await learner.reader.recordQuizAttempt(lessonId, "q", [0], "ui");
      await learner.reader.submitFlag(
        { scope: "workspace", track: id, lessonId },
        { kind: "unclear" },
      );
      const grill = (await owner.startGrill({ trackId: id, title: "Recall" }))!;
      const legacy = await pastAttempt(db, learner.reader, lessonId, "old", "Answer", id);
      await call("update_track", { id, title: "Capital cities" });
      await call("update_track", { id, translation: { language: "ru", title: "Столицы" } });
      const { revision } = await call("get_track", { id });
      expect(revision).toBeGreaterThan(1);
      const rows = async (table: string, column: string, value: string) =>
        (
          await db.$client.query(`select * from ${table} where ${column} = $1 order by 1, 2`, [
            value,
          ])
        ).rows;
      const snapshot = async () => ({
        track: await rows("tracks", "id", id),
        scoped: await Promise.all(
          [
            "track_topics",
            "enrollments",
            "track_exercises",
            "exercise_attempts",
            "lesson_flags",
            "track_translations",
            "grill_sessions",
          ].map((table) => rows(table, "track_id", id)),
        ),
        exercise: await exerciseRows(exerciseId),
        outcomes: await rows("track_exercise_outcomes", "exercise_id", exerciseId),
        links: await rows("track_exercise_lessons", "exercise_id", exerciseId),
        translations: await rows("track_exercise_translations", "exercise_id", exerciseId),
        kept: await Promise.all([
          rows("topics", "id", topicId),
          rows("lessons", "id", lessonId),
          rows("lesson_progress", "lesson_id", lessonId),
          rows("quiz_attempts", "lesson_id", lessonId),
        ]),
      });
      const before = await snapshot();
      expect(before.scoped.map((r) => r.length)).toEqual([1, 3, 1, 3, 1, 1, 1]);
      expect(before.exercise).toMatchObject({
        attempts: 2,
        outcomes: 2,
        links: 2,
        translations: 1,
      });
      expect(before.kept.every((r) => r.length > 0)).toBe(true);
      const confirmed = { id, confirmDeleteTrack: true, expectedRevision: revision };
      const outsider = await connect();
      await outsider.call("create_track", { title: "Other", slug: "other" });
      for (const user of [learner, outsider, await connect()])
        expect(await user.call("delete_track", confirmed, true)).toEqual({ error: "Not found" });
      expect(await call("delete_track", { ...confirmed, id: randomUUID() }, true)).toEqual({
        error: "Not found",
      });
      const { error } = await call("delete_track", { id }, true);
      expect(error).toContain(
        `Track ${id} has data for 4 learners (Enrollments: 3, Track Exercises: 1, Exercise Attempts: 2 from 1 learner, Exercise outcomes: 2, Flags: 1)`,
      );
      expect(error).toContain("confirmDeleteTrack: true");
      expect(error).toContain("current expectedRevision from get_track or get_track_content");
      for (const args of [
        { id, confirmDeleteTrack: true },
        { ...confirmed, confirmDeleteTrack: false },
      ])
        expect(await call("delete_track", args, true)).toEqual({ error });
      for (const args of [
        { id, expectedRevision: 1 },
        { ...confirmed, expectedRevision: 1 },
      ])
        expect(await call("delete_track", args, true)).toEqual({
          error: `Track ${id} is at revision ${revision}, expected 1`,
        });
      expect(await snapshot()).toEqual(before);
      expect(await call("delete_track", confirmed)).toEqual({ id });
      expect(await snapshot()).toEqual({
        track: [],
        scoped: before.scoped.map(() => []),
        exercise: deletedRows,
        outcomes: [],
        links: [],
        translations: [],
        kept: before.kept,
      });
      for (const [table, row] of [
        ["grill_sessions", grill.id],
        ["exercise_attempts", legacy.id],
      ] as const)
        expect(await rows(table, "id", row)).toMatchObject([
          { track_id: null, track_owner_id: null },
        ]);
    }, 15000);

    test.each([false, true])(
      "delete_track needs no confirmation for unused Exercises or reveal-only outcomes (revealed: %s)",
      async (revealed) => {
        const {
          call,
          ref: { trackId: id },
          id: lessonId,
          create,
          owner,
        } = await deletionFixture();
        const { id: exerciseId } = await create();
        if (revealed) {
          await owner.markLessonRead(lessonId);
          await call("reveal_exercise_solution", { exerciseId, learnerRequested: true });
        }
        const { revision } = await call("get_track", { id });
        for (const opts of [{}, { confirmDeleteTrack: true }])
          expect(
            await call("delete_track", { id, ...opts, expectedRevision: revision + 1 }, true),
          ).toEqual({ error: `Track ${id} is at revision ${revision}, expected ${revision + 1}` });
        expect(await exerciseRows(exerciseId)).toMatchObject({
          outcomes: revealed ? 1 : 0,
          attempts: 0,
        });
        expect(await call("delete_track", { id })).toEqual({ id });
        expect(await exerciseRows(exerciseId)).toEqual(deletedRows);
      },
      15000,
    );

    test("delete_track_exercise removes just the unused Exercise and closes its position", async () => {
      const { call, ref, id, author, create } = await deletionFixture();
      const tool = (await author.client.listTools()).tools.find(
        (t) => t.name === "delete_track_exercise",
      );
      expect(tool?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
      const first = await create();
      const middle = await create();
      const last = await create();
      const target = { exerciseId: middle.id };
      await environment().db.$client.query(
        "insert into track_exercise_sources(user_id,track_id,exercise_id,lesson_id,block_id) values ($1,$2,$3,$4,'old')",
        [author.user.id, ref.trackId, middle.id, id],
      );
      expect(await exerciseRows(middle.id)).toEqual({
        ...deletedRows,
        translations: 1,
        links: 2,
        sources: 1,
      });
      expect(await call("delete_track_exercise", target)).toEqual({
        ...target,
        ...ref,
        title: "Capital",
        position: 1,
        deletedAttempts: 0,
        deletedOutcomes: 0,
      });
      expect(await exerciseRows(middle.id)).toEqual(deletedRows);
      expect(await call("list_track_exercises", ref)).toMatchObject([
        { id: first.id, position: 0, revision: 1 },
        { id: last.id, position: 1, revision: 2 },
      ]);
      expect((await call("get_track_graph", ref)).exercises).toMatchObject([
        { id: first.id },
        { id: last.id },
      ]);
      for (const name of ["get_track_exercise", "delete_track_exercise"])
        expect(await call(name, target, true)).toEqual({ error: "Not found" });
    }, 15000);

    test("delete_track_exercise requires the Owner, confirmation and a current revision for Attempts", async () => {
      const { call, ref, id, topicId, author, owner, create, enroll } = await deletionFixture();
      await author.seedBlocks(id, [
        {
          id: "q",
          type: "quiz",
          questions: [
            { prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
          ],
        },
      ]);
      const { id: exerciseId, revision } = await create();
      const target = { exerciseId };
      const other = { exerciseId: (await create()).id };
      const a = await enroll();
      const b = await enroll();
      await a.call("submit_exercise_attempt", { ...target, answer: "Sparta" });
      await a.call("submit_exercise_attempt", { ...target, answer: "Athens" });
      await b.call("submit_exercise_attempt", { ...target, answer: "Sparta" });
      await a.call("submit_exercise_attempt", { ...other, answer: "Athens" });
      const { reader } = a;
      await reader.recordQuizAttempt(id, "q", [0], "ui");
      await reader.recordReviewResult(topicId, "partial");
      const progress = async () => ({
        quizzes: await reader.latestQuizAttempts(id),
        mastery: await reader.getMastery(topicId),
        readAt: (await reader.getLessonDetails(id))?.readAt,
        reviews: await reader.listReviews(),
        otherAttempts: await a.call("list_exercise_attempts", other),
        otherOutcome: (await a.call("read_track_exercise", other)).outcome,
      });
      const saved = await progress();
      expect(saved.mastery!.level).toBeGreaterThan(0);
      expect(saved.readAt).toBeInstanceOf(Date);
      expect(saved.otherOutcome).toBe("solved");
      expect(saved.quizzes).toHaveLength(1);
      expect([...saved.reviews.due, ...saved.reviews.upcoming]).toHaveLength(1);
      const snapshot = async () => ({
        exercise: await call("get_track_exercise", target),
        rows: await exerciseRows(exerciseId),
        attempts: await a.call("list_exercise_attempts", target),
        outcome: (await a.call("read_track_exercise", target)).outcome,
        started: await b.call("list_exercise_attempts", target),
      });
      const before = await snapshot();
      expect(before.rows).toEqual({
        ...deletedRows,
        translations: 1,
        links: 2,
        attempts: 3,
        outcomes: 1,
      });
      const confirm = { ...target, confirmDeleteAttempts: true };
      const outsider = await connect();
      await outsider.call("create_track", { title: "Other", slug: "other" });
      for (const user of [a, await enroll(), outsider, await connect()])
        expect(
          await user.call(
            "delete_track_exercise",
            { ...confirm, expectedRevision: revision },
            true,
          ),
        ).toEqual({ error: "Not found" });
      for (const args of [
        target,
        { ...target, expectedRevision: revision, confirmDeleteAttempts: false },
        confirm,
      ]) {
        const { error } = await call("delete_track_exercise", args, true);
        expect(error).toContain("Capital");
        expect(error).toContain("2 started, 1 solved");
        expect(error).toContain("confirmDeleteAttempts: true");
        expect(error).toContain("expectedRevision");
        expect(error).toContain("Attempts and outcomes");
        expect(error).not.toContain("Tool operation failed");
      }
      expect(await snapshot()).toEqual(before);

      await owner.markLessonRead(id);
      await call("submit_exercise_attempt", { ...target, answer: "Sparta" });
      await call("reveal_exercise_solution", { ...target, learnerRequested: true });
      expect((await call("delete_track_exercise", target, true)).error).toContain(
        "3 started, 2 solved",
      );
      const edited = await call("update_track_exercise", { ...target, relatedLessons: [] });
      const updated = await snapshot();
      expect(
        await call("delete_track_exercise", { ...confirm, expectedRevision: revision }, true),
      ).toEqual({
        error: `Track Exercise ${exerciseId} is at revision ${edited.revision}, expected ${revision}`,
      });
      expect(await snapshot()).toEqual(updated);
      expect(
        await call("delete_track_exercise", { ...confirm, expectedRevision: edited.revision }),
      ).toEqual({
        ...target,
        ...ref,
        title: "Capital",
        position: 0,
        deletedAttempts: 4,
        deletedOutcomes: 2,
      });
      expect(await exerciseRows(exerciseId)).toEqual(deletedRows);
      expect(await a.call("list_exercise_attempts", target, true)).toEqual({ error: "Not found" });
      expect(await call("list_track_exercises", ref)).toMatchObject([
        { id: other.exerciseId, position: 0 },
      ]);
      expect(await progress()).toEqual(saved);
    }, 15000);

    test("delete_track_exercise counts reveal-only outcomes without requiring an Attempt confirmation", async () => {
      const { call, create, enroll } = await deletionFixture();
      const target = { exerciseId: (await create()).id };
      const learner = await enroll();
      await learner.call("reveal_exercise_solution", { ...target, learnerRequested: true });
      expect(await call("delete_track_exercise", target)).toMatchObject({
        deletedAttempts: 0,
        deletedOutcomes: 1,
      });
      expect(await exerciseRows(target.exerciseId)).toEqual(deletedRows);
    }, 15000);

    test.each([true, false])(
      "delete_track_exercise serializes with HTTP submissions (delete first: %s)",
      async (deleteFirst) => {
        const { call, ref, create, enroll } = await deletionFixture();
        const target = { exerciseId: (await create()).id };
        const learner = await enroll();
        const remove = () => call("delete_track_exercise", target, !deleteFirst);
        const submit = () =>
          learner.call("submit_exercise_attempt", { ...target, answer: "Athens" }, deleteFirst);
        const gate = await environment().db.$client.connect();
        // Queue two real MCP requests behind this Track, in a known order, without sleeps.
        let first, second;
        try {
          await gate.query("begin");
          await gate.query("select id from tracks where id=$1 for update", [ref.trackId]);
          first = deleteFirst ? remove() : submit();
          await queuedWriters(gate, 1);
          second = deleteFirst ? submit() : remove();
          await queuedWriters(gate, 2);
        } finally {
          await gate.query("rollback");
          gate.release();
        }
        const [winner, late] = await Promise.all([first, second]);
        if (deleteFirst) {
          expect(winner).toMatchObject({ ...target, deletedAttempts: 0 });
          expect(late).toEqual({ error: "Not found" });
          expect(await exerciseRows(target.exerciseId)).toEqual(deletedRows);
        } else {
          expect(winner.assessment).toBe("got-it");
          expect(late.error).toContain("1 started, 1 solved");
          expect(await exerciseRows(target.exerciseId)).toMatchObject({ attempts: 1, outcomes: 1 });
        }
      },
      20000,
    );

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
      const reloaded = await read();
      expect(JSON.stringify(reloaded.body)).not.toMatch(/private-|SECRET|onFail/);
      expect(reloaded.steps[0].latest.hiddenChecks).toEqual([
        { title: "private-title", onFail: "private-failure" },
      ]);
      expect(JSON.stringify(reloaded)).not.toMatch(
        /SECRET|private-case|private-id|private-solution/,
      );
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
      const solved = await read();
      expect(solved).toMatchObject({ outcome: "solved" });
      expect(JSON.stringify(solved.body)).not.toMatch(/private-|SECRET|onFail/);
      expect(solved.steps[0].latest.hiddenChecks).toEqual([{ title: "private-title" }]);
      expect(JSON.stringify(solved)).not.toMatch(/SECRET|private-case|private-id|private-solution/);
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
      const { author, call, ref, id, appSecret } = await runnerFixture();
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
      expect(await call("list_track_exercises", ref)).toEqual([
        {
          ...saved,
          auditHash: exerciseAuditHasher(appSecret)(TrackExerciseInput.shape.body.parse(body)),
          audit: "unchecked",
        },
      ]);
    }, 15000);

    test("check_track returns advisory line lengths for stored Lesson and Track Exercise sources", async () => {
      const { call, id, ref, fake } = await runnerFixture();
      const long = "//" + "x".repeat(79);
      await call("update_lesson", {
        id,
        blocks: [{ type: "code", id: "source", language: "js", code: "const n = 1;\n" + long }],
      });
      const { id: _id, ...original } = exerciseV2;
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: {
          ...original,
          introduction: ["Trace the code below.", "", "```js", long, "```"].join("\n"),
        },
      });
      const report = await call("check_track", ref);
      expect(report.ok).toBe(true);
      expect(report.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "code_line_too_long",
            severity: "warning",
            lessonId: id,
            blockId: "source",
            patchPath: "code",
            message: expect.stringMatching(/Line 2 .*81 characters/),
          }),
          expect.objectContaining({
            code: "code_line_too_long",
            severity: "warning",
            exerciseId: saved.id,
            patchPath: "introduction",
            message: expect.stringMatching(/Line 4 .*81 characters/),
          }),
        ]),
      );
      expect(fake.requests).toHaveLength(0);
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
      await call("update_track_exercise", { ...target, body: { ...body, steps: [step] } });
      fake.replies.push(incrementReport(false), incrementReport(false));
      const { findings } = await call("validate_exercise", { ...target, stepId: step.id });
      expect(findings).toEqual(expect.arrayContaining(warnings));
      expect(findings).toContainEqual(
        expect.objectContaining({
          code: "exercise_without_examples",
          patchPath: "statement.examples",
        }),
      );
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
        /Track Exercise.*exerciseId.*inline.*stepId/,
      );
      expect(tools.find((tool) => tool.name === "check_track")?.description).toContain(
        "validate_exercise",
      );
      const { id: _id, ...body } = exerciseV2;
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      const track = await data.setTrackVisibility(ref.trackId, "public", true);
      await forUser(db, learner.user.id).enrollTrack((await data.getPublicHandle())!, track!.slug);
      const target = { exerciseId: saved.id, stepId: "first" };
      for (const exerciseId of [saved.id, randomUUID()]) {
        const denied = await learner.call("validate_exercise", { ...target, exerciseId }, true);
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
      expect(
        (
          await db.$client.query("select id from exercise_attempts where exercise_id=$1", [
            target.exerciseId,
          ])
        ).rows,
      ).toEqual([]);
      expect(
        (await db.$client.query("select id from lesson_progress where lesson_id=$1", [id])).rows,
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
      const { id: _id, ...body } = exercise;
      await author.seedBlocks(id, [{ type: "theory", markdown: "Add one." }]);
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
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
      const args = { exerciseId: saved.id, stepId: "why" };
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
      ]);
      const { id: _id, ...body } = pythonExercise;
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      fake.replies.push({ stdout: "3\n" });
      const report = await call("check_track", ref);
      expect(report.outputChecks).toEqual({
        cached: 0,
        total: 1,
        verified: 1,
        matched: 1,
        mismatched: 0,
        notVerified: 0,
        pending: 0,
      });
      expect(report.issues).toContainEqual(
        expect.objectContaining({
          blockId: "plain",
          code: "code_not_runnable_when_runtime_available",
          message: expect.stringContaining("python-3.15"),
        }),
      );
      const cases: [string, string][] = [["test_main.py", "test_two"]];
      fake.replies.push(runnerReport(cases, ["test_two"]), runnerReport(cases), { stdout: "3\n" });
      expect((await call("validate_exercise", { exerciseId: saved.id })).findings).toEqual([]);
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
      fake.replies.push(checkReport("private-id"), checkReport(), checkReport("private-id"));
      expect((await call("validate_exercise", { exercise })).findings).toMatchObject([
        { code: "exercise_too_few_checks", patchPath: "checks" },
        { status: "not_verified", target: "example", patchPath: "statement.examples[0].output" },
      ]);
      expect(fake.requests).toHaveLength(3);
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
        checkReport("private-id"),
        checkReport("private-id"),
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
      expect(fake.requests.slice(7)).toMatchObject(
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

    const predictionStep = {
      id: "output",
      instructions: "Predict the output.",
      kind: "predict",
      checks: [],
      hints: [],
      explanation: "The call prints OK.",
      files: [
        { path: "show.mjs", role: "readonly", content: 'console.log("OK")' },
        { path: "answer.txt", role: "solution", content: "OK\n" },
      ],
    };

    function predictionBody(...outputs: string[]) {
      const { id: _id, runtime: _runtime, command: _command, ...shared } = exerciseV2;
      return {
        ...shared,
        statement: { ...shared.statement, examples: [] },
        steps: outputs.map((output, i) => ({
          ...predictionStep,
          id: "s" + i,
          files: [
            { ...predictionStep.files[0], content: `console.log(${JSON.stringify(output)})` },
            { ...predictionStep.files[1], content: output + "\n" },
          ],
        })),
      };
    }

    test.each([
      ["check_track", "outputCursor"],
      ["validate_exercise", "exerciseCursor"],
    ] as const)(
      "%s rejects malformed and tampered validation cursors without contacting the Runner",
      async (tool, field) => {
        const { fake, call, appSecret, ref, id } = await runnerFixture();
        const saved = await call("create_track_exercise", {
          ...ref,
          unlockedBy: [id],
          body: predictionBody("Worker ready"),
        });
        // Positive control: this fixture key, scope and boundary resume a real runnable item.
        const current = field === "outputCursor" ? id + ":demo" : saved.id;
        const encode = (text: string) => Buffer.from(text).toString("base64url");
        const sign = (payload: string) =>
          createHmac("sha256", appSecret)
            .update(`mcp:${field}:${ref.trackId}:${payload}`)
            .digest("base64url");
        const boundary = JSON.stringify([null, current, null]);
        const payload = encode(boundary);
        const signature = sign(payload);
        const valid = payload + "." + signature;
        await call(tool, { ...ref, [field]: valid });
        expect(fake.requests).toHaveLength(1);

        const nonJson = encode("not json");
        for (const [label, cursor] of [
          ["extra segment", valid + ".extra"],
          ["changed payload", encode(boundary + " ") + "." + signature],
          ["signed non-JSON", nonJson + "." + sign(nonJson)],
        ]) {
          const result = await call(tool, { ...ref, [field]: cursor }, true);
          expect(fake.requests, label).toHaveLength(1);
          expect.soft(result, label).toEqual({ error: `Invalid ${field} for this Track.` });
        }
      },
      15000,
    );

    test.each([
      ["check_track", "outputCursor"],
      ["validate_exercise", "exerciseCursor"],
    ] as const)(
      "%s rejects a cursor when its current and previous anchors are deleted and a candidate was inserted",
      async (tool, field) => {
        const { fake, call, appSecret, ref, id, author } = await runnerFixture();
        const sign = (boundary: [string | null, string, string | null]) => {
          const payload = Buffer.from(JSON.stringify(boundary)).toString("base64url");
          return (
            payload +
            "." +
            createHmac("sha256", appSecret)
              .update(`mcp:${field}:${ref.trackId}:${payload}`)
              .digest("base64url")
          );
        };
        // Keys are E, C, D. The cursor still names deleted A and B, with C as the next anchor.
        const block = (blockId: string) => ({
          ...example,
          id: blockId,
          code: `console.log(${JSON.stringify(blockId)})`,
          expectedOutput: "",
        });
        let before: string;
        let current: string;
        let after: string;
        let sources: string[];
        if (field === "outputCursor") {
          await author.seedBlocks(id, ["E", "C", "D"].map(block));
          const key = (blockId: string) => id + ":" + blockId;
          before = key("A");
          current = key("B");
          after = key("C");
          sources = ["E", "C", "D"].map((blockId) => block(blockId).code);
        } else {
          const save = (output: string) =>
            call("create_track_exercise", {
              ...ref,
              unlockedBy: [id],
              body: predictionBody(output),
            });
          await save("E");
          const kept = await save("C");
          await save("D");
          before = "A";
          current = "B";
          after = kept.id;
          sources = ["E", "C", "D"].map((output) => `console.log("${output}")`);
        }

        expect(
          (await call(tool, { ...ref, [field]: sign([before, current, after]) }, true)).error,
        ).toBe(`Stale ${field}. Restart without a cursor.`);
        expect(fake.requests).toHaveLength(0);

        // A cursor with no previous anchor restarts at the first candidate, so E is checked.
        const resumed = await call(tool, { ...ref, [field]: sign([null, current, after]) });
        const counts = field === "outputCursor" ? resumed.outputChecks : resumed.summary;
        expect(counts).toMatchObject({ total: 3, pending: 0, checkedBefore: 0 });
        expect(fake.requests.map((request) => request.files[0]?.content)).toEqual(sources);
      },
      20000,
    );

    test.each([
      ["check_track", "outputCursor"],
      ["validate_exercise", "exerciseCursor"],
    ] as const)(
      "%s validates a candidate inserted before a live cursor anchor",
      async (tool, field) => {
        const { fake, call, appSecret, ref, id, author } = await runnerFixture();
        const sign = (boundary: [string | null, string, string | null]) => {
          const payload = Buffer.from(JSON.stringify(boundary)).toString("base64url");
          return (
            payload +
            "." +
            createHmac("sha256", appSecret)
              .update(`mcp:${field}:${ref.trackId}:${payload}`)
              .digest("base64url")
          );
        };
        const block = (blockId: string) => ({
          ...example,
          id: blockId,
          code: `console.log(${JSON.stringify(blockId)})`,
          expectedOutput: "",
        });
        const source = (label: string) => `console.log(${JSON.stringify(label)})`;
        let before: string;
        let current: string;
        let after: string;
        if (field === "outputCursor") {
          await author.seedBlocks(id, ["A", "X", "B", "C"].map(block));
          const key = (blockId: string) => id + ":" + blockId;
          before = key("A");
          current = key("B");
          after = key("C");
        } else {
          const save = (output: string) =>
            call("create_track_exercise", {
              ...ref,
              unlockedBy: [id],
              body: predictionBody(output),
            });
          before = (await save("A")).id;
          await save("X");
          current = (await save("B")).id;
          after = (await save("C")).id;
        }

        // [A, B, C] became [A, X, B, C]. B is still the anchor, so X must be run.
        const resumed = await call(tool, { ...ref, [field]: sign([before, current, after]) });
        const counts = field === "outputCursor" ? resumed.outputChecks : resumed.summary;
        expect(counts).toMatchObject({ total: 4, pending: 0, checkedBefore: 1 });
        expect(fake.requests.map((request) => request.files[0]?.content)).toEqual(
          ["X", "B", "C"].map(source),
        );

        // A was removed and X now sits immediately before the live anchor B.
        if (field === "outputCursor") await author.seedBlocks(id, ["X", "B", "C"].map(block));
        else await call("delete_track_exercise", { exerciseId: before });
        const ran = fake.requests.length;
        expect(
          (await call(tool, { ...ref, [field]: sign([before, current, after]) }, true)).error,
        ).toBe(`Stale ${field}. Restart without a cursor.`);
        expect(fake.requests).toHaveLength(ran);

        // The same list with no signed predecessor restarts at X instead of skipping it.
        const leading = await call(tool, {
          ...ref,
          recheck: true,
          [field]: sign([null, current, after]),
        });
        const leadingCounts = field === "outputCursor" ? leading.outputChecks : leading.summary;
        expect(leadingCounts).toMatchObject({ total: 3, pending: 0, checkedBefore: 0 });
        expect(fake.requests.slice(ran).map((request) => request.files[0]?.content)).toEqual(
          ["X", "B", "C"].map(source),
        );
      },
      20000,
    );

    test("an in-flight verification cannot restore deleted evidence or certify a deleted Lesson", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const owner = forUser(environment().db, author.user.id);
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("Worker ready"),
      });
      fake.beforeReply = async () => {
        await owner.deleteTrackExercise(saved.id);
      };
      expect(await call("validate_exercise", ref)).toMatchObject({
        summary: { passed: 0, notVerified: 1, cached: 0, pending: 0 },
        exercises: [
          {
            exerciseId: saved.id,
            findings: [{ code: "exercise_not_verified", reason: "superseded" }],
          },
        ],
      });
      expect((await owner.verifications.exercises(ref.trackId)).size).toBe(0);
      fake.beforeReply = undefined;
      fake.replies.push({ exitCode: null });
      const incomplete = await call("check_track", ref);
      expect(incomplete.outputChecks).toMatchObject({ notVerified: 1, cached: 0 });
      expect(incomplete.issues).toContainEqual(
        expect.objectContaining({
          code: "expected_output_not_verified",
          message: expect.stringContaining("no_exit_code"),
        }),
      );
      expect((await owner.verifications.blocks([id])).size).toBe(0);
      await expect(
        owner.verifications.save(
          {
            targetKind: "code_block_output",
            lessonId: id,
            blockId: "demo",
            details: { exitCode: 0 },
          },
          "invalid",
          "passed",
        ),
      ).rejects.toThrow();
      const gate = holdNextOutput(fake);
      const pending = call("check_track", ref);
      try {
        await gate.started();
        await call("delete_lesson", { id });
      } finally {
        gate.release();
      }
      const deleted = await pending;
      expect(deleted.outputChecks).toMatchObject({
        matched: 0,
        verified: 0,
        notVerified: 1,
        cached: 0,
        pending: 0,
      });
      expect(deleted.issues).toContainEqual(
        expect.objectContaining({
          code: "expected_output_not_verified",
          message: expect.stringContaining("superseded"),
        }),
      );
      expect((await owner.verifications.blocks([id])).size).toBe(0);
      expect(fake.requests).toHaveLength(3);
    }, 20000);

    test("check_track verifies every mode and the scorecard asks only for a missing Prediction", async () => {
      const { fake, author, call, ref, id } = await runnerFixture();
      const demo = { ...example, notes: [{ line: 1, text: "The worker signals it is ready." }] };
      const blocks = [
        { ...demo, mode: "run-only" },
        { ...demo, id: "edit", mode: "edit-code" },
        { ...demo, id: "legacy" },
        { ...demo, id: "predict", mode: "predict-output" },
      ];
      await author.seedBlocks(id, blocks);
      const report = await call("check_track", ref);
      expect(report.outputChecks).toMatchObject({ total: 4, matched: 4 });
      expect(report.lessonStructure).toMatchObject({
        lessons: 1,
        blockCounts: { code: 4, comparison: 0 },
        runnableModes: { "run-only": 1, "edit-code": 2, "predict-output": 1 },
      });
      expect(report.issues.filter(({ blockId }: { blockId?: string }) => blockId)).toMatchObject([
        { code: "predict_output_without_prediction", blockId: "predict", patchPath: "prediction" },
      ]);
      const score = await call("get_track_scorecard", ref);
      expect(
        score.nextActions.filter(({ code }: { code: string }) => code.includes("prediction")),
      ).toMatchObject([
        { code: "missing_prediction", targetId: "predict", suggestedTool: "edit_lesson_blocks" },
      ]);
      await call("edit_lesson_blocks", {
        id,
        ops: [{ op: "patch", blockId: "predict", set: { prediction: "What prints?" } }],
      });
      const fixed = await call("check_track", ref);
      expect(fixed.outputChecks).toMatchObject({ cached: 4, matched: 4 });
      expect(fixed.issues.some(({ blockId }: { blockId?: string }) => blockId)).toBe(false);
      const repaired = await call("get_track_scorecard", ref);
      expect(
        repaired.dimensions.find(({ key }: { key: string }) => key === "pedagogy").metrics,
      ).toMatchObject({
        runnableBlocksWithPredictionPct: 25,
        runnableBlocksWithMatchingModePct: 100,
      });
      expect(fake.requests).toHaveLength(4);
    }, 20000);

    async function flagshipTrack(
      { fake, call }: Pick<Awaited<ReturnType<typeof runnerClient>>, "fake" | "call">,
      { initiallyRepaired = false, practiceInFirstTopic = false } = {},
    ) {
      const { lessons, exercises, assessment, defaultsLesson } = flagship;
      const { id: trackId } = await call("create_track", {
        title: "Defaults",
        language: "en",
        slug: fixtureIdentity("defaults"),
        description: "Choose a safe retry count when a request omits a field.",
        audience: "Developers reading an options object for the first time.",
      });
      const ref = { trackId };
      const score = () => call("get_track_scorecard", ref);
      const audit = async (): Promise<
        NonNullable<Awaited<ReturnType<ReturnType<typeof forUser>["getTrackAudit"]>>>
      > => call("get_track_audit", ref);
      const topics = await call("upsert_topics", {
        language: "en",
        topics: [
          {
            slug: "absence",
            title: "Missing input",
            objectives: [
              "Identify an omitted field",
              "Interpret null",
              "Preserve a supplied count",
            ],
          },
          {
            slug: "defaults",
            title: "Defaults",
            objectives: ["Choose a fallback", "Apply the profile", "Trace the lookup order"],
          },
        ],
      });
      await call("add_edges", { edges: [{ from: "absence", to: "defaults" }] });
      await call("attach_topics_to_track", { ...ref, slugs: ["absence", "defaults"] });
      await call("update_track", {
        id: trackId,
        translation: {
          language: "ru",
          title: "Значения по умолчанию",
          description: "Выберите число повторов, если в запросе отсутствует поле.",
          audience: "Разработчики, которые впервые читают объект параметров.",
        },
      });
      await call("update_topic", {
        id: topics.absence,
        language: "ru",
        title: "Нет данных",
        objectives: ["Найти пропущенное поле", "Объяснить null", "Сохранить заданное число"],
      });
      await call("update_topic", {
        id: topics.defaults,
        language: "ru",
        title: "Выбор значения",
        objectives: ["Выбрать запасное значение", "Применить профиль", "Проследить порядок поиска"],
      });
      const ids: string[] = [];
      for (const { topic, title, translated, blocks } of lessons) {
        const { id, revision } = await call("create_lesson", {
          topic,
          title,
          blocks: blocks(false, initiallyRepaired),
        });
        ids.push(id);
        await call("update_lesson", {
          id,
          expectedRevision: revision,
          language: "ru",
          title: translated,
          blocks: blocks(true, initiallyRepaired),
        });
      }
      const lessonId = ids[1]!;
      await call("update_track", { id: trackId, availableLanguages: ["en", "ru"] });
      const exerciseText = (translated: string) => ({
        title: translated,
        introduction: translated,
        statement: { goal: translated },
        hints: [
          { tier: "nudge", text: "Изучите запрос." },
          { tier: "concept", text: "Проверьте, есть ли поле." },
          { tier: "near-solution", text: "Проследите, откуда взялось значение." },
        ],
        explanation: "Если поля нет, переходите к следующему источнику.",
      });
      const exerciseIds: string[] = [];
      for (const [i, { title, translated, task }] of exercises.entries()) {
        const { id } = await call("create_track_exercise", {
          ...ref,
          unlockedBy: [practiceInFirstTopic || i < 2 ? lessonId : ids[3]],
          body: {
            ...task,
            type: "exercise",
            difficulty: "easy",
            capstone: false,
            introduction: title,
            statement: {
              goal: title,
              estimatedMinutes: 3,
              requirements: [],
              constraints: [],
              examples: [],
            },
            hints: [
              { tier: "nudge", text: "Look at the request." },
              { tier: "concept", text: "Decide whether the field is present." },
              { tier: "near-solution", text: "Trace which source supplies the value." },
            ],
            explanation: "Use the next source if a field is missing.",
          },
          translation: {
            language: "ru",
            exercise: {
              ...exerciseText(translated),
              ...(task.rubric && { rubric: ["Указано, какого поля нет в запросе."] }),
              ...(task.acceptedAnswers && { acceptedAnswers: task.acceptedAnswers }),
              ...(task.items && {
                items: task.items.map(({ id }, index) => ({
                  id,
                  text: ["Запрос", "Профиль", "Система"][index],
                })),
              }),
            },
          },
        });
        exerciseIds.push(id);
        if (task.kind === "predict") fake.replies.push({ stdout: "10\n" });
        await call("validate_exercise", { exerciseId: id });
      }
      async function verify() {
        fake.replies.push({ stdout: "0\n" });
        const report = await call("check_track", { ...ref, recheck: true });
        expect(report.issues).toEqual([]);
        expect(report.outputChecks).toMatchObject({ matched: 1, cached: 0, pending: 0 });
        expect(fake.requests.at(-1)?.files[0]?.content).toBe(defaultsLesson(false)[0].code);
        return report.lessonStructure;
      }
      async function inspect() {
        const { id: runId } = await call("start_audit_run", ref);
        const { subjects, lessons, exercises } = await audit();
        await call("record_block_audits", {
          runId,
          audits: [
            ...lessons.flatMap(({ id, blocks }) =>
              blocks.map(({ blockId, hash }) => ({ lessonId: id, blockId, hash, level: "green" })),
            ),
            ...exercises.map(({ exerciseId, hash }) => ({ exerciseId, hash, level: "green" })),
          ],
        });
        await call("record_subject_audits", {
          runId,
          audits: [
            { kind: "track_text", trackId, hash: subjects.track!.currentHash },
            { kind: "track_flow", trackId, hash: subjects.trackFlow.currentHash },
            ...subjects.topics.map((t) => ({
              kind: "topic_summary",
              topicId: t.topicId,
              hash: t.currentHash,
            })),
            ...subjects.topicFlows.map((t) => ({
              kind: "topic_flow",
              topicId: t.topicId,
              hash: t.currentHash,
            })),
            ...subjects.lessons.map((l) => ({
              kind: "lesson_flow",
              lessonId: l.lessonId,
              hash: l.flow!.currentHash,
            })),
          ].map((target) => ({ ...target, level: "green" })),
        });
        return runId;
      }
      async function grade(runId: string, repaired: boolean, selected = ids) {
        const content = await call("get_track_content", ref);
        const originals = content.topics.flatMap(
          (t: { lessons: { id: string; revision: number; rubricHash: string }[] }) => t.lessons,
        );
        await call("record_lesson_rubrics", {
          runId,
          rubrics: selected.map((id) => {
            const index = ids.indexOf(id);
            const { revision, rubricHash } = originals[index];
            return {
              lessonId: id,
              revision,
              hash: rubricHash,
              rubric: assessment(index, repaired),
            };
          }),
        });
      }

      return {
        trackId,
        ref,
        topics,
        ids,
        lessonId,
        verify,
        inspect,
        grade,
        score,
        audit,
        exerciseIds,
        exerciseText,
      };
    }

    test("a bilingual Lesson edit preserves Enrollment history and invalidates only the changed original evidence", async () => {
      const client = await runnerClient();
      const { call, author, app, appSecret, fake } = client;
      const { verify, inspect, grade, score, audit, ref, lessonId, trackId } = await flagshipTrack(
        client,
        { initiallyRepaired: true },
      );
      await verify();
      const runId = await inspect();
      await grade(runId, true);
      await call("finish_audit_run", { runId, rubric: flagship.strong });
      const { db } = environment();
      const owner = baseForUser(db, author.user.id, undefined, undefined, appSecret);
      const invited = (await owner.setTrackVisibility(trackId, "invite", true))!;
      const learner = await connect(undefined, app.origin);
      const reader = forUser(db, learner.user.id);
      const [invite] = (await owner.issueInviteCodes(trackId, { count: 2, label: "Study" }))!;
      await reader.enrollTrack((await owner.getPublicHandle())!, invited.slug, invite!.code);
      await reader.markLessonRead(lessonId);
      await reader.recordQuizAttempt(lessonId, "check", [0], "ui");
      const history = async () => ({
        invitations: await owner.listInviteCodes(trackId),
        track: await owner.getTrack(trackId),
        attempts: (
          await db.$client.query("select * from quiz_attempts where lesson_id=$1", [lessonId])
        ).rows,
        progress: (
          await db.$client.query("select * from lesson_progress where lesson_id=$1", [lessonId])
        ).rows,
      });
      const state = await history();
      expect(state.attempts).toHaveLength(1);
      expect(state.progress).toHaveLength(1);
      const original = flagship.defaultsLesson(true);
      const translated = flagship.defaultsLesson(true, true);
      const read = { lessonId, language: "ru" };
      const translation = { language: "ru", title: "Повторы", blocks: translated };
      const args = { lessonId, expectedRevision: 1, blocks: original, translation };
      const preview = await call("update_lesson", { ...args, dryRun: true });
      expect(preview.pair).toMatchObject({ revision: 1, changedQuestions: [] });
      expect(preview.diagnosticComparison.tracks[0].introduced).not.toContainEqual(
        expect.objectContaining({ code: "translation_stale" }),
      );
      const expectedHash = preview.pair.previousHash;
      const saved = await call("update_lesson", {
        ...args,
        translation: { ...translation, expectedHash },
      });
      expect(saved.revision).toBe(1);
      expect(await score()).toMatchObject({
        overallScore: 100,
        editorial: { lessonCounts: { current: 4 } },
      });
      expect((await call("check_track", ref)).outputChecks.cached).toBe(1);
      const updatedCode = original[0].code.replace("0;", "1;");
      const changed = {
        lessonId,
        expectedRevision: 1,
        blocks: [
          { ...original[0], code: updatedCode, expectedOutput: "1\n" },
          original[1],
          original[2],
        ],
        translation: {
          ...translation,
          blocks: [{ ...translated[0], code: updatedCode }, translated[1], translated[2]],
          expectedHash: saved.pair.translationHash,
        },
      };
      for (const dryRun of [true, false])
        expect(await learner.call("update_lesson", { ...changed, dryRun }, true)).toEqual({
          error: "Not found",
        });
      const calls = fake.requests.length;
      const priorAudit = await audit();
      await call("update_lesson", { ...changed, dryRun: true });
      expect(await history()).toEqual(state);
      expect(await audit()).toEqual(priorAudit);
      expect(await score()).toMatchObject({ overallScore: 100 });
      const applied = await call("update_lesson", changed);
      expect(fake.requests).toHaveLength(calls);
      expect((await audit()).lessons[1]!.blocks[0]!.level).toBe("unchecked");
      expect(await score()).toMatchObject({
        editorial: { lessonCounts: { current: 1, stale: 3 }, trackStatus: "stale" },
      });
      expect((await owner.verifications.summary(trackId))!.codeBlockOutputs.unverified).toBe(1);
      fake.replies.push({ stdout: "1\n" });
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        cached: 0,
        matched: 1,
      });
      const shown = await learner.call("get_lesson", read);
      expect(shown).toMatchObject({
        revision: 2,
        title: translation.title,
        translation: "up_to_date",
      });
      expect(shown).not.toHaveProperty("translationHash");
      expect(shown.blocks[0]).not.toHaveProperty("expectedOutput");
      const undone = await call("update_lesson", {
        ...args,
        expectedRevision: 2,
        translation: { ...translation, expectedHash: applied.pair.translationHash },
      });
      expect(undone.pair).toMatchObject({
        revision: 3,
        sourceRevision: 3,
        sourceHash: saved.pair.sourceHash,
      });
      expect((await audit()).lessons[1]!.blocks[0]!.level).toBe("green");
      expect((await audit()).lessons[1]!.rubric.status).toBe("stale");
      expect((await owner.verifications.summary(trackId))!.codeBlockOutputs.unverified).toBe(1);
      expect(await history()).toEqual(state);
    }, 30000);

    test("an Exercise Translation preserves original Track grades and optimistic concurrency", async () => {
      const client = await runnerClient();
      const { call } = client;
      const { verify, inspect, grade, score, audit } = await flagshipTrack(client, {
        initiallyRepaired: true,
      });
      await verify();
      const runId = await inspect();
      await grade(runId, true);
      await call("finish_audit_run", { runId, rubric: flagship.strong });
      const perfect = await score();
      expect(perfect).toMatchObject({ tier: "flagship", overallScore: 100 });
      const before = await audit();
      const target = { exerciseId: before.exercises[2]!.exerciseId };
      const read = () => call("get_track_exercise", target);
      const original = await read();
      expect(original).toMatchObject({ revision: 1, translations: [{ language: "ru" }] });
      const translation = {
        language: "ru",
        exercise: {
          ...original.translations[0].exercise,
          title: "Объясните выбор настройки профиля",
        },
      };
      const edit = { ...target, expectedRevision: original.revision, translation };
      const updated = await call("update_track_exercise", edit);
      expect(updated.revision).toBe(2);
      expect(updated).not.toHaveProperty("translationEdits");
      const after = await read();
      expect(after).toMatchObject({
        revision: 2,
        audit: "green",
        auditHash: original.auditHash,
        translations: [{ ...translation, status: "current" }],
      });
      expect(after).not.toHaveProperty("translationEdits");
      expect((await audit()).subjects.trackFlow).toEqual(before.subjects.trackFlow);
      expect(await score()).toEqual(perfect);

      const stale = { ...target, expectedRevision: 1 };
      for (const patch of [{ translation }, { body: original.body }, { position: 0 }]) {
        expect((await call("update_track_exercise", { ...stale, ...patch }, true)).error).toContain(
          "at revision 2",
        );
      }
      expect((await call("delete_track_exercise", stale, true)).error).toContain("at revision 2");

      // Editing the source alongside its Translation still invalidates the
      // Track grade, even when both original hashes return to their old values.
      await call("update_track_exercise", {
        ...target,
        expectedRevision: 2,
        body: { ...original.body, introduction: "Explain the missing field." },
        translation,
      });
      expect((await read()).audit).toBe("unchecked");
      await call("update_track_exercise", {
        ...target,
        expectedRevision: 3,
        body: original.body,
        translation,
      });
      expect(await read()).toMatchObject({
        revision: 4,
        auditHash: original.auditHash,
        audit: "green",
      });
      expect((await audit()).subjects.trackFlow).toEqual(before.subjects.trackFlow);
      expect(await score()).toMatchObject({
        overallScore: 94,
        editorial: { lessonCounts: { current: 4 }, trackStatus: "stale" },
        nextActions: [{ code: "track_rubric_stale" }],
      });
      const fresh = await inspect();
      await call("finish_audit_run", { runId: fresh, rubric: flagship.strong });
      expect(await score()).toEqual(perfect);
    }, 30000);

    test("external prerequisites affect owned study and flagship readiness without changing Enrollment", async () => {
      const client = await runnerClient();
      const { call, author, app, appSecret } = client;
      await finishOnboarding(author.user.id);
      const { trackId, ref, topics, ids, verify, inspect, grade, score, audit } =
        await flagshipTrack(client, { initiallyRepaired: true });
      const { strong } = flagship;
      await verify();
      const runId = await inspect();
      await grade(runId, true);
      await call("finish_audit_run", { runId, rubric: strong });
      expect(await score()).toMatchObject({ tier: "flagship", overallScore: 100 });

      // The Owner studies through the Catalog. An Enrollment sees only member edges.
      const guide = { track: trackId, mode: "learn" };
      const ready = [{ topicId: topics.absence, lessonId: ids[0] }];
      expect((await call("get_guide", guide)).nextSteps).toMatchObject(ready);
      const { foundation } = await call("upsert_topics", {
        language: "en",
        topics: [{ slug: "foundation", title: "Private foundation" }],
      });
      const edge = { from: "foundation", to: "absence" };
      await call("add_edges", { edges: [edge] });
      expect((await call("get_guide", guide)).nextSteps[0].why).toMatch(/No Topics.*check_track/);
      expect((await call("get_topic", { id: topics.absence })).prerequisites).toMatchObject([
        { id: foundation },
      ]);
      const internal = [{ fromSlug: "absence", toSlug: "defaults" }];
      expect((await call("get_track_graph", ref)).edges).toMatchObject(internal);
      const code = "external_prerequisite";
      expect(await call("check_track", ref)).toMatchObject({
        ok: true,
        issues: [
          {
            code,
            severity: "warning",
            topicId: topics.absence,
            slugs: ["foundation", "absence"],
            message: expect.stringMatching(/missing.*foundation.*teach.*Track Audience.*remove/i),
          },
        ],
      });
      expect(await score()).toMatchObject({
        tier: "invite_ready",
        editorial: { lessonCounts: { stale: 4 }, trackStatus: "stale" },
        nextActions: expect.arrayContaining([
          expect.objectContaining({ code, targetId: topics.absence }),
        ]),
      });
      const changed = await audit();
      expect(changed.inviteReady).toBe(true);
      expect(changed.subjects.trackFlow.checked).toBe(false);
      const full = await call("get_track_content", ref);
      expect(full.flowHash).toBe(changed.subjects.trackFlow.currentHash);
      expect(full.flowAudit).toBe("unchecked");
      const page = await call("get_track_content", { ...ref, cursor: topics.defaults, limit: 1 });
      expect(page.topics[0]).toEqual(full.topics[1]);
      expect(page.topics[0].lessons[0].rubricHash).toBe(changed.lessons[2]!.rubric.currentHash);

      const owner = baseForUser(environment().db, author.user.id, undefined, undefined, appSecret);
      const invited = (await owner.setTrackVisibility(trackId, "invite", true))!;
      const learner = await connect(undefined, app.origin);
      await finishOnboarding(learner.user.id);
      const reader = forUser(environment().db, learner.user.id);
      const handle = (await owner.getPublicHandle())!;
      expect(await reader.enrollTrack(handle, invited.slug)).toBeUndefined();
      const [invite] = (await owner.issueInviteCodes(trackId, { count: 1, label: "Study" }))!;
      await reader.enrollTrack(handle, invited.slug, invite!.code);
      expect((await learner.call("get_guide", guide)).nextSteps).toMatchObject(ready);
      const graph = await learner.call("get_track_graph", ref);
      expect(graph.edges).toMatchObject(internal);
      const content = await learner.call("get_track_content", ref);
      const entry = await learner.call("get_topic", { id: topics.absence });
      expect(entry.prerequisites).toEqual([]);
      expect(JSON.stringify({ graph, content, entry })).not.toMatch(
        /foundation|rubricHash|flowHash/i,
      );
      expect(await learner.call("get_topic", { id: foundation }, true)).toEqual({
        error: "Not found",
      });
      for (const tool of ["check_track", "get_track_audit", "get_track_scorecard"])
        expect(await learner.call(tool, ref, true)).toEqual({ error: "Not found" });

      // The Owner's evidence restores personal access, never general readiness.
      await call("set_mastery", {
        topic: "foundation",
        level: 2,
        evidence: "Demonstrated prior knowledge.",
      });
      expect((await call("get_guide", guide)).nextSteps).toMatchObject(ready);
      const reassessed = await inspect();
      await grade(reassessed, true);
      await call("finish_audit_run", { runId: reassessed, rubric: strong });
      expect(await score()).toMatchObject({
        tier: "invite_ready",
        editorial: { lessonCounts: { current: 4 }, trackStatus: "current" },
        nextActions: [{ code }],
      });
      await call("remove_edge", edge);
      expect((await call("check_track", ref)).issues).toEqual([]);
      expect((await score()).editorial).toMatchObject({
        lessonCounts: { stale: 4 },
        trackStatus: "stale",
      });
    }, 30000);

    test("flagship follows core evidence through a translated repair while learner access and progress stay intact", async () => {
      const client = await runnerClient();
      const { call, app, author } = client;
      const { trackId, ref, lessonId, verify, inspect, grade } = await flagshipTrack(client, {
        initiallyRepaired: true,
      });
      const { db } = environment();
      await db.transaction((tx) => recordTermsAcceptance(tx, author.user.id, "publish"));
      await verify();
      const regrade = async () => {
        const runId = await inspect();
        await grade(runId, true);
        await call("finish_audit_run", { runId, rubric: flagship.strong });
      };
      await regrade();
      const invited = await call("set_track_visibility", { ...ref, visibility: "invite" });
      const [invite] = await call("issue_invite_codes", { ...ref, count: 2, label: "Study" });
      const learner = await connect(undefined, app.origin);
      const reader = forUser(db, learner.user.id);
      const handle = (await forUser(db, author.user.id).getPublicHandle())!;
      await reader.enrollTrack(handle, invited.slug, invite.code);
      await reader.markLessonRead(lessonId);
      const state = async () => ({
        invitations: await call("list_invite_codes", ref),
        progress: (
          await db.$client.query(
            "select * from lesson_progress where lesson_id=$1 and user_id=$2",
            [lessonId, learner.user.id],
          )
        ).rows,
      });
      const before = await state();
      expect(before.progress).toHaveLength(1);
      await flagshipEvidence(call, trackId, lessonId, regrade);
      expect(await state()).toEqual(before);
      expect(await learner.call("get_track_scorecard", ref, true)).toEqual({ error: "Not found" });
      expect(await learner.call("get_track", { id: trackId })).toMatchObject({
        visibility: "invite",
      });
      expect((await call("get_track_audit", ref)).inviteReady).toBe(true);
      expect((await call("check_track", ref)).issues).toEqual([]);
    }, 30000);

    test("flagship requires current evidence of transfer even with perfect technical checks", async () => {
      const { fake, call } = await runnerClient();
      const { ref, ids, lessonId, verify, inspect, grade, score, audit } = await flagshipTrack({
        fake,
        call,
      });
      const { lessons, defaultsLesson, clarity, strong } = flagship;
      const structure = await verify();
      const first = await inspect();
      expect((await audit()).inviteReady).toBe(true);
      expect(await score()).toMatchObject({
        tier: "invite_ready",
        overallScore: 94,
        uncappedScore: 100,
        editorial: { lessonCounts: { missing: 4 }, trackStatus: "missing" },
      });
      await grade(first, false);
      await call("finish_audit_run", { runId: first, rubric: strong });
      const weak = await score();
      expect(weak).toMatchObject({
        tier: "invite_ready",
        overallScore: 94,
        uncappedScore: 100,
        editorial: {
          rubricScope: "original",
          lessonCounts: { current: 4, weak: 1 },
          trackStatus: "current",
        },
        nextActions: [
          {
            code: "lesson_rubric_weak",
            lessonId,
            axis: "clarity",
            score: 2,
            ...clarity,
            suggestedTool: "edit_lesson_blocks",
          },
          { lessonId, axis: "practice", score: 2, blockId: "check" },
        ],
      });
      const [, rule, check] = defaultsLesson(true);
      const expectedRevision = (await audit()).lessons[1]!.revision;
      const patch = {
        lessonId,
        expectedRevision,
        ops: [
          { op: "patch", blockId: "rule", set: { markdown: rule.markdown } },
          { op: "patch", blockId: "check", set: { "questions[0]": check.questions[0] } },
        ],
      };
      await call("edit_lesson_blocks", { ...patch, dryRun: true });
      expect(await score()).toEqual(weak);
      const edit = await call("edit_lesson_blocks", patch);
      expect((await score()).editorial).toMatchObject({
        lessonCounts: { stale: 3, current: 1, weak: 0 },
        trackStatus: "stale",
      });
      const status = await call("get_translation_status", ref);
      expect(status.lessons[1].languages).toContainEqual(
        expect.objectContaining({ language: "ru", status: "stale" }),
      );
      await call("update_lesson", {
        id: lessonId,
        language: "ru",
        expectedRevision: edit.revision,
        title: lessons[1]!.translated,
        blocks: defaultsLesson(true, true),
      });
      expect(await verify()).toEqual(structure);
      const partial = await inspect();
      await grade(partial, true, [lessonId]);
      await call("finish_audit_run", { runId: partial });
      expect(await score()).toMatchObject({
        tier: "invite_ready",
        overallScore: 94,
        dimensions: weak.dimensions,
        editorial: { lessonCounts: { current: 2, stale: 2 }, trackStatus: "stale" },
      });
      const fresh = await call("start_audit_run", ref);
      await grade(fresh.id, true, ids.slice(2));
      expect((await score()).nextActions).toMatchObject([{ code: "track_rubric_stale" }]);
      await call("finish_audit_run", { runId: fresh.id, rubric: strong });
      expect(await score()).toMatchObject({
        tier: "flagship",
        overallScore: 100,
        dimensions: weak.dimensions,
        nextActions: [],
        editorial: {
          lessonCounts: { current: 4, stale: 0, weak: 0 },
          trackStatus: "current",
          issues: [],
        },
      });

      fake.replies.push({ stdout: "0\n", exitCode: 1 });
      const crash = await call("check_track", { ...ref, recheck: true });
      expect(crash.outputChecks).toMatchObject({ matched: 1, mismatched: 0 });
      expect(crash.issues).toMatchObject([{ code: "expected_output_nonzero_exit" }]);
      expect((await audit()).inviteReady).toBe(true);
      expect(await score()).toMatchObject({
        tier: "draft",
        overallScore: 60,
        blockers: expect.arrayContaining([expect.objectContaining({ code: "execution_failed" })]),
        nextActions: [
          {
            code: "expected_output_nonzero_exit",
            lessonId,
            targetKind: "block",
            targetId: "demo",
            message: expect.stringMatching(/code 1.*recheck/),
            suggestedTool: "check_track",
          },
        ],
      });
      await verify();
      expect(await score()).toMatchObject({ tier: "flagship", overallScore: 100, nextActions: [] });
    }, 30000);

    test("reading links and kind mix change diagnostics without raising practice or flagship readiness", async () => {
      const client = await runnerClient();
      const { call } = client;
      const { trackId, ref, ids, lessonId, exerciseIds, verify, inspect, grade, score, audit } =
        await flagshipTrack(client, { initiallyRepaired: true, practiceInFirstTopic: true });
      const { strong } = flagship;
      await verify();
      const runId = await inspect();
      await grade(runId, true);
      await call("finish_audit_run", { runId, rubric: strong });
      const reviewed = await score();
      expect(reviewed).toMatchObject({ tier: "flagship", overallScore: 100, nextActions: [] });

      // Renew only Track evidence after a link edit.
      async function reviewTrack() {
        const { id: runId } = await call("start_audit_run", ref);
        const { subjects } = await audit();
        await call("record_subject_audits", {
          runId,
          audits: [
            { kind: "track_flow", trackId, hash: subjects.trackFlow.currentHash, level: "green" },
          ],
        });
        await call("finish_audit_run", { runId, rubric: strong });
        return score();
      }
      const target = { exerciseId: exerciseIds[0] };
      const { body, unlockedBy, revision } = await call("get_track_exercise", target);
      const relatedLessons = [lessonId, ids[3]];
      await call("update_track_exercise", {
        ...target,
        expectedRevision: revision,
        relatedLessons,
      });
      expect(await call("get_track_exercise", target)).toMatchObject({
        body,
        unlockedBy,
        relatedLessons,
      });
      expect(await score()).toMatchObject({
        tier: "invite_ready",
        editorial: { lessonCounts: { current: 4 }, trackStatus: "stale" },
      });
      const practice = reviewed.dimensions.find((d: { key: string }) => d.key === "practice");
      expect(practice).toMatchObject({
        score: 100,
        metrics: { topicsWithExercisePct: 50, kindsCovered: 4 },
      });
      practice.metrics.topicsWithExercisePct = 100;
      expect(await reviewTrack()).toEqual(reviewed);

      for (const exerciseId of exerciseIds.slice(2))
        await call("delete_track_exercise", { exerciseId });
      practice.metrics.kindsCovered = 2;
      reviewed.teaching.exercises.green = 2;
      expect(await reviewTrack()).toEqual(reviewed);
    }, 30000);

    test("flagship requires visible languages and complete learner-facing Translations", async () => {
      const client = await runnerClient();
      const { app, author, call } = client;
      const { trackId, ref, lessonId, verify, inspect, grade, score, audit, exerciseText } =
        await flagshipTrack(client, { initiallyRepaired: true });
      const { exercises, strong } = flagship;
      await verify();
      const runId = await inspect();
      await grade(runId, true);
      await call("finish_audit_run", { runId, rubric: strong });
      expect(await score()).toMatchObject({ tier: "flagship", overallScore: 100, nextActions: [] });

      const ru = { trackId, language: "ru" };
      const coverage = () => call("get_translation_status", ru);
      const expectGap = async (targetId: string, patchPath: string) => {
        const result = await score();
        expect(result).toMatchObject({
          tier: "invite_ready",
          blockers: [{ code: "flagship_needs_second_language" }],
        });
        expect(result.overallScore).toBeLessThan(95);
        expect(
          result.dimensions.find((d: { key: string }) => d.key === "multilingual"),
        ).toMatchObject({
          score: 91,
          metrics: { missing: 1, stale: 0 },
        });
        expect(result.nextActions).toMatchObject([
          {
            targetId,
            language: "ru",
            code: "translation_missing",
            suggestedTool: "get_translation_status",
            message: expect.stringContaining(patchPath),
            estimatedGain: 100 - result.overallScore,
          },
        ]);
        expect((await audit()).inviteReady).toBe(true);
      };
      for (const [field, value] of [
        ["description", "Выберите число повторов, если в запросе отсутствует поле."],
        ["title", "Значения по умолчанию"],
        ["audience", "Разработчики, которые впервые читают объект параметров."],
      ] as const) {
        const update = (value: string | null) =>
          call("update_track", { id: trackId, translation: { language: "ru", [field]: value } });
        await update(null);
        expect(await coverage()).toMatchObject({
          visibleLanguages: field === "audience" ? ["en", "ru"] : ["en"],
          track: { languages: [{ status: "up_to_date", missingFields: [{ patchPath: field }] }] },
        });
        expect(await call("check_track", ref)).toMatchObject({
          ok: true,
          issues: [
            { code: "translation_missing", severity: "warning", language: "ru", patchPath: field },
          ],
        });
        await expectGap(trackId, field);
        await update(value);
        expect(await score()).toMatchObject({
          tier: "flagship",
          overallScore: 100,
          nextActions: [],
        });
      }

      const { db } = environment();
      const owner = forUser(db, author.user.id);
      const learner = await connect(undefined, app.origin);
      const reader = forUser(db, learner.user.id);
      const published = await owner.setTrackVisibility(trackId, "public", true);
      await reader.enrollTrack((await owner.getPublicHandle())!, published!.slug);
      await reader.markLessonRead(lessonId);
      const { exerciseId } = (await coverage()).exercises[0];
      const read = async () =>
        (await learner.call("read_track_exercise", { exerciseId, language: "ru" })).body;
      const { title, translated, task } = exercises[0]!;
      const write = async (exercise: object) => {
        await call("update_track_exercise", {
          exerciseId,
          expectedRevision: (await call("get_track_exercise", { exerciseId })).revision,
          translation: {
            language: "ru",
            exercise: { ...exercise, acceptedAnswers: task.acceptedAnswers },
          },
        });
        // Translation coverage changes independently of the original assessment.
        expect((await audit()).latestRubric).toMatchObject({ runId, stale: false });
      };
      await write({ title: translated });
      expect(await read()).toMatchObject({
        title: translated,
        introduction: title,
        statement: { goal: title },
      });
      expect(await learner.call("get_translation_status", ru)).not.toHaveProperty("exercises");
      const missingFields = [
        "introduction",
        "statement.goal",
        "explanation",
        "hints[0].text",
        "hints[1].text",
        "hints[2].text",
      ].map((patchPath) => ({ patchPath }));
      expect((await coverage()).exercises[0].languages).toEqual([
        { language: "ru", status: "up_to_date", missingFields },
      ]);
      const warnings = await call("check_track", ref);
      expect(warnings.ok).toBe(true);
      expect(warnings.issues).toHaveLength(missingFields.length);
      for (const field of missingFields)
        expect(warnings.issues).toContainEqual(
          expect.objectContaining({
            exerciseId,
            language: "ru",
            code: "translation_missing",
            ...field,
          }),
        );
      await expectGap(exerciseId, "introduction");
      await write(exerciseText(translated));
      expect(await read()).toMatchObject({
        title: translated,
        introduction: translated,
        statement: { goal: translated },
      });
      expect((await coverage()).exercises[0].languages).toEqual([
        { language: "ru", status: "up_to_date" },
      ]);
      expect((await call("check_track", ref)).issues).toEqual([]);
      expect(await score()).toMatchObject({ tier: "flagship", overallScore: 100, nextActions: [] });
    }, 30000);

    function holdNextOutput(fake: Awaited<ReturnType<typeof fakeRunner>>) {
      const next = fake.requests.length + 1;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      fake.beforeReply = () => (fake.requests.length === next ? gate : Promise.resolve());
      return {
        release,
        started: () =>
          vi.waitFor(() => expect(fake.requests).toHaveLength(next), { timeout: 5000 }),
      };
    }

    async function backgroundOutputs(
      call: Awaited<ReturnType<typeof runnerClient>>["call"],
      ref: { trackId: string },
      recheck = false,
    ) {
      const { jobId } = await call("start_track_verification", { ...ref, recheck });
      return vi.waitFor(
        async () => {
          const job = await call("get_track_verification", { jobId });
          expect(job.status).toBe("completed");
          return job.summary.codeBlocks;
        },
        { timeout: 5000 },
      );
    }

    test.each([
      { slow: "pass", older: {}, newer: { exitCode: 7 }, failed: 1 },
      { slow: "failure", older: { exitCode: 7 }, newer: {}, failed: 0 },
      {
        slow: "timeout",
        older: { status: "timeout" as const, exitCode: null },
        newer: {},
        failed: 0,
      },
    ])(
      "Code Block checks ignore a slow $slow across batch and background runs",
      async ({ slow, older, newer, failed }) => {
        const { fake, call, ref } = await runnerFixture();
        const gate = holdNextOutput(fake);
        const check = () => call("check_track", { ...ref, recheck: true });
        const job = () => backgroundOutputs(call, ref, true);
        const earlier = slow === "pass" ? check() : job();
        try {
          await gate.started();
          // The loopback Runner consumes replies in delivery order.
          fake.replies.push(newer, older);
          await (slow === "pass" ? job() : check());
        } finally {
          gate.release();
        }
        const late = await earlier;
        const replay = await call("check_track", ref);
        expect(replay.outputChecks).toMatchObject({ cached: 1, matched: 1 });
        expect(
          replay.issues.filter((i: { code: string }) => i.code === "expected_output_nonzero_exit"),
        ).toHaveLength(failed);
        const metrics = (await call("get_track_scorecard", ref)).dimensions.find(
          (d: { key: string }) => d.key === "execution",
        ).metrics;
        expect(metrics.codeOutputsFailed).toBe(failed);
        expect(late.issues).toContainEqual(
          expect.objectContaining({
            code: "expected_output_not_verified",
            message: expect.stringContaining("superseded"),
          }),
        );
        expect(fake.requests).toHaveLength(2);
      },
      20000,
    );

    test("Code Block timeout supersedes a flagship pass and retries until conclusive", async () => {
      const client = await runnerClient();
      const { fake, call } = client;
      const { ref, verify, inspect, grade, score, audit } = await flagshipTrack(client, {
        initiallyRepaired: true,
      });
      await verify();
      const runId = await inspect();
      await grade(runId, true);
      await call("finish_audit_run", { runId, rubric: flagship.strong });
      expect((await score()).overallScore).toBe(100);

      const runs = fake.requests.length;
      const timeout = { status: "timeout" as const, stdout: "0\n", exitCode: null };
      const gate = holdNextOutput(fake);
      const earlier = call("check_track", { ...ref, recheck: true });
      let fresh;
      try {
        await gate.started();
        fake.replies.push(timeout, { stdout: "0\n" }, timeout, { stdout: "0\n" });
        fresh = await call("check_track", { ...ref, recheck: true });
      } finally {
        gate.release();
      }
      const late = await earlier;
      expect(fresh.outputChecks).toMatchObject({ cached: 0, notVerified: 1 });
      expect(fresh.issues).toMatchObject([{ code: "expected_output_not_verified" }]);
      expect((await score()).overallScore).toBe(89);
      expect(late.outputChecks).toMatchObject({ cached: 0, notVerified: 1 });
      expect((await audit()).inviteReady).toBe(true);
      expect(await backgroundOutputs(call, ref)).toMatchObject({
        cached: 0,
        notVerified: 1,
        issues: [{ code: "expected_output_not_verified" }],
      });
      expect((await score()).overallScore).toBe(89);
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        cached: 0,
        matched: 1,
      });
      expect((await score()).overallScore).toBe(100);
      expect(await backgroundOutputs(call, ref)).toMatchObject({
        cached: 1,
        matched: 1,
        issues: [],
      });
      expect(fake.requests).toHaveLength(runs + 4);
    }, 30000);

    test("Code Block checks keep proof on interruption and retry historical null exits", async () => {
      const { fake, call, author, id, ref } = await runnerFixture();
      await call("check_track", ref);
      for (const status of [429, 502, 503]) {
        fake.status = status;
        const stopped = await call("check_track", { ...ref, recheck: true });
        expect(stopped.outputChecks).toMatchObject({ pending: 1, nextCursor: expect.any(String) });
        expect((await call("check_track", ref)).outputChecks).toMatchObject({
          cached: 1,
          matched: 1,
        });
      }
      fake.status = 200;
      fake.holdAt = fake.requests.length + 1;
      const { jobId } = await call("start_track_verification", { ...ref, recheck: true });
      await vi.waitFor(() => expect(fake.requests).toHaveLength(fake.holdAt), { timeout: 5000 });
      expect((await call("cancel_track_verification", { jobId })).status).toBe("canceled");
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        cached: 1,
        matched: 1,
      });
      await environment().db.$client.query(
        `update runner_verifications set details = '{"exitCode":null}' where owner_id=$1 and lesson_id=$2 and block_id='demo'`,
        [author.user.id, id],
      );
      fake.replies.push({ stdoutTruncated: true });
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        cached: 0,
        notVerified: 1,
      });
      expect(await backgroundOutputs(call, ref)).toMatchObject({ cached: 0, matched: 1 });
      expect(fake.requests).toHaveLength(7);
    }, 20000);

    test("Code Block results cannot replace proof after an edit, removal or undo", async () => {
      const { fake, call, author, id, ref } = await runnerFixture();
      const data = forUser(environment().db, author.user.id).verifications;
      const changed = { ...example, code: example.code + ";" };
      for (const edit of ["replace", "remove", "undo"]) {
        await author.seedBlocks(id, [example]);
        const gate = holdNextOutput(fake);
        const earlier = call("check_track", { ...ref, recheck: true });
        try {
          await gate.started();
          await author.seedBlocks(
            id,
            edit === "remove" ? [{ type: "theory", markdown: "Observe." }] : [changed],
          );
          if (edit === "replace") await call("check_track", ref);
          if (edit === "undo") await author.seedBlocks(id, [example]);
          fake.replies.push({ exitCode: 7 });
        } finally {
          gate.release();
          await earlier;
        }
        expect((await data.blocks([id])).get(id + ":demo")?.details.exitCode).toBe(0);
        const summary = await data.summary(ref.trackId);
        expect(summary?.codeBlockOutputs.failed).toBe(0);
      }
    }, 20000);

    test("a nonzero exit fails execution on live and cached background checks until a clean run", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const data = forUser(environment().db, author.user.id).verifications;
      const summary = async () => (await data.summary(ref.trackId))?.codeBlockOutputs;
      const score = () => call("get_track_scorecard", ref);
      fake.status = 502;
      expect((await call("check_track", ref)).outputChecks.reason).toBe("runner_unavailable");
      expect(await summary()).toEqual({ verified: 0, failed: 0, unverified: 1 });

      fake.status = 200;
      fake.result.exitCode = 2;
      for (const recheck of [true, false]) {
        const { jobId } = await call("start_track_verification", { ...ref, recheck });
        await vi.waitFor(
          async () =>
            expect(await call("get_track_verification", { jobId })).toMatchObject({
              status: "completed",
              summary: {
                codeBlocks: {
                  matched: 1,
                  cached: recheck ? 0 : 1,
                  issues: [{ code: "expected_output_nonzero_exit" }],
                },
              },
            }),
          { timeout: 5000 },
        );
        // Existing rows store the stdout comparison separately from the process exit.
        expect((await data.blocks([id])).get(id + ":demo")).toMatchObject({
          status: "passed",
          details: { exitCode: 2 },
        });
        expect(await summary()).toEqual({ verified: 0, failed: 1, unverified: 0 });
        expect((await score()).dimensions).toContainEqual(
          expect.objectContaining({
            key: "execution",
            metrics: expect.objectContaining({ codeOutputsVerifiedPct: 0, codeOutputsFailed: 1 }),
          }),
        );
      }
      expect(fake.requests).toHaveLength(2);
      await author.seedBlocks(id, [{ ...example, code: example.code + ";" }]);
      expect(await summary()).toEqual({ verified: 0, failed: 0, unverified: 1 });
      expect((await score()).nextActions).not.toContainEqual(
        expect.objectContaining({ code: "expected_output_nonzero_exit" }),
      );
      fake.result.exitCode = 0;
      await call("check_track", ref);
      expect(await summary()).toEqual({ verified: 1, failed: 0, unverified: 0 });
    }, 20000);

    test("Track scorecard is owner-only and reads current proofs without contacting the Runner", async () => {
      const { fake, app, author, call, ref, id } = await runnerFixture();
      const score = () => call("get_track_scorecard", ref);
      const execution = async () =>
        (await score()).dimensions.find((d: { key: string }) => d.key === "execution");
      const outsider = await connect(undefined, app.origin);
      expect(await outsider.call("get_track_scorecard", ref, true)).toEqual({ error: "Not found" });
      expect(await call("get_track_scorecard", { trackId: randomUUID() }, true)).toEqual({
        error: "Not found",
      });
      expect(await call("get_track_scorecard", { ...ref, targetLanguages: ["de"] }, true)).toEqual({
        error: "Language is not an Available Language of this Track",
      });
      const canonical = await score();
      expect(canonical.targetLanguages).toEqual(["en"]);
      expect(
        (await call("get_track_scorecard", { ...ref, targetLanguages: ["en", "en"] }))
          .targetLanguages,
      ).toEqual(["en"]);
      expect(await execution()).toMatchObject({
        score: 0,
        metrics: { codeOutputsVerifiedPct: 0, exercisesVerifiedPct: null },
      });
      expect(fake.requests).toHaveLength(0);
      expect((await call("check_track", ref)).outputChecks.matched).toBe(1);
      expect(await execution()).toMatchObject({
        score: 100,
        metrics: { codeOutputsVerifiedPct: 100 },
      });
      expect(fake.requests).toHaveLength(1);
      await author.seedBlocks(id, [{ ...example, code: "console.log(9)" }]);
      expect(await execution()).toMatchObject({ score: 0, metrics: { codeOutputsVerifiedPct: 0 } });
      expect(fake.requests).toHaveLength(1);
      const stored = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: explanation,
      });
      expect(stored.id).toBeTruthy();
      expect((await execution()).metrics.exercisesVerifiedPct).toBeNull();
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("Worker ready"),
      });
      expect((await execution()).metrics.exercisesVerifiedPct).toBe(0);
      expect(fake.requests).toHaveLength(1);
      await call("validate_exercise", { exerciseId: saved.id });
      expect((await execution()).metrics.exercisesVerifiedPct).toBe(100);
      expect(fake.requests).toHaveLength(2);
      const owner = forUser(environment().db, author.user.id);
      const track = await owner.setTrackVisibility(ref.trackId, "public", true);
      await forUser(environment().db, outsider.user.id).enrollTrack(
        (await owner.getPublicHandle())!,
        track!.slug,
      );
      expect(await outsider.call("get_track_scorecard", ref, true)).toEqual({ error: "Not found" });
      expect(fake.requests).toHaveLength(2);
    }, 20000);

    test("owners preview unpublished draft languages on the scorecard before enabling them", async () => {
      const { call, client, user } = await connect();
      const other = await connect();
      const track = await call("create_track", {
        title: "Карта",
        slug: fixtureIdentity("draft-score"),
        language: "ru",
        description: "Читать карту.",
        audience: "Для путников, которые читают карты.",
      });
      const ref = { trackId: track.id };
      const { atlas: topicId } = await call("upsert_topics", {
        topics: [{ slug: "atlas", title: "Атлас", language: "ru" }],
      });
      await call("attach_topics_to_track", { ...ref, slugs: ["atlas"] });
      const lesson = await call("create_lesson", {
        topic: "atlas",
        title: "Линия",
        blocks: [{ id: "line", type: "theory", markdown: "Идите вдоль горизонтали." }],
      });
      const preview = () => call("get_track_scorecard", { ...ref, targetLanguages: ["ru", "en"] });
      const multilingual = (score: {
        dimensions: { key: string; score: number; metrics: { missing: number; stale: number } }[];
      }) => score.dimensions.find((d) => d.key === "multilingual")!;
      expect(await call("get_track_scorecard", { ...ref, targetLanguages: ["de"] }, true)).toEqual({
        error: "Language is not an Available Language of this Track",
      });
      expect(
        await client.callTool({
          name: "get_track_scorecard",
          arguments: { ...ref, targetLanguages: ["EN"] },
        }),
      ).toMatchObject({ isError: true });
      await call("update_track", {
        id: track.id,
        translation: { language: "en", title: "Map", description: "Read a map." },
      });
      await call("update_track", { id: track.id, title: "Новая карта" });
      const partial = await preview();
      expect(partial.unpublishedLanguages).toEqual(["en"]);
      expect(partial.blockers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "language_not_available",
            message: expect.stringMatching(/en.*update_track/),
          }),
        ]),
      );
      expect(
        multilingual(partial).metrics.missing + multilingual(partial).metrics.stale,
      ).toBeGreaterThan(0);
      await call("update_track", {
        id: track.id,
        translation: {
          language: "en",
          title: "New map",
          description: "Read a map.",
          audience: "Walkers who read maps.",
        },
      });
      await call("update_topic", { id: topicId, language: "en", title: "Atlas" });
      await call("update_lesson", {
        id: lesson.id,
        language: "en",
        title: "Line",
        blocks: [{ id: "line", type: "theory", markdown: "Follow the contour." }],
      });
      const audit = await call("get_track_audit", ref);
      const { id: runId } = await call("start_audit_run", ref);
      await call("record_block_audits", {
        runId,
        audits: audit.lessons[0].blocks.map((block: { blockId: string; hash: string }) => ({
          lessonId: lesson.id,
          blockId: block.blockId,
          hash: block.hash,
          level: "green",
        })),
      });
      await call("finish_audit_run", { runId });
      const ready = await preview();
      expect(ready.unpublishedLanguages).toEqual(["en"]);
      expect(multilingual(ready).score).toBe(100);
      expect(ready.tier).not.toBe("flagship");
      expect(ready.blockers).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: "language_not_available" })]),
      );
      expect(ready.nextActions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "language_not_available",
            suggestedTool: "update_track",
          }),
        ]),
      );
      await call("update_track", { id: track.id, availableLanguages: ["ru", "en"] });
      const enabled = await preview();
      expect(enabled.unpublishedLanguages).toEqual([]);
      expect(enabled.blockers.map((b: { code: string }) => b.code)).not.toContain(
        "language_not_available",
      );
      expect(
        await other.call("get_track_scorecard", { ...ref, targetLanguages: ["ru", "en"] }, true),
      ).toEqual({ error: "Not found" });
      const owner = forUser(environment().db, user.id);
      await owner.setTrackVisibility(track.id, "public", true);
      await forUser(environment().db, other.user.id).enrollTrack(
        (await owner.getPublicHandle())!,
        track.slug,
      );
      expect(
        await other.call("get_track_scorecard", { ...ref, targetLanguages: ["en"] }, true),
      ).toEqual({ error: "Not found" });
    });

    test("grouped output verification hashes only Runner inputs and never serves another Owner", async () => {
      const { fake, app, author, call, ref, id } = await runnerFixture();
      const { code: _single, ...base } = example;
      const files = [
        { path: "a.js", code: "console.log(1)" },
        { path: "b.js", code: "console.log(2)" },
      ];
      const group = { ...base, language: "javascript", entry: "a.js", files };
      for (const [index, block] of [
        group,
        { ...group, files: files.map((f) => ({ ...f, notes: [{ line: 1, text: "Observe." }] })) },
        { ...group, entry: "b.js" },
        { ...group, entry: "b.js", files: files.map((f) => ({ ...f, code: "console.log(3)" })) },
        { ...example, code: "console.log(3)" },
        { ...example, code: "console.log(4)" },
        { ...example, expectedOutput: "Edited" },
        { ...example, language: "javascript" },
        { ...example, language: "python", runtime: "python-3.15", code: "print(1)" },
      ].entries()) {
        await author.seedBlocks(id, [block]);
        expect((await call("check_track", ref)).outputChecks).toMatchObject({
          cached: index === 1 ? 1 : 0,
          verified: 1,
        });
      }
      expect(fake.requests).toHaveLength(8);
      const outsider = await connect(undefined, app.origin);
      const theirCache = forUser(environment().db, outsider.user.id).verifications;
      expect((await theirCache.blocks([id])).size).toBe(0);
      expect(await theirCache.summary(ref.trackId)).toBeUndefined();
      await expect(
        theirCache.save(
          {
            targetKind: "code_block_output",
            lessonId: id,
            blockId: "demo",
            details: { exitCode: 0 },
          },
          "0".repeat(64),
          "passed",
        ),
      ).resolves.toBe(false);
      expect(await outsider.call("check_track", ref, true)).toEqual({ error: "Not found" });
    }, 20000);

    test("persisted verification replays full results, ignores presentation edits and invalidates each target independently", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("original"),
      });
      const data = forUser(environment().db, author.user.id).verifications;
      await call("validate_exercise", { exercise: predictionBody("original") });
      await call("validate_exercise", { exerciseId: saved.id, stepId: "s0" });
      expect((await data.exercises(ref.trackId)).size).toBe(0);
      const single = await call("validate_exercise", { exerciseId: saved.id });
      const batch = await call("validate_exercise", ref);
      expect(batch.summary).toMatchObject({ cached: 1, failed: 1 });
      expect(batch.exercises[0].findings).toEqual(single.findings);
      expect(fake.requests).toHaveLength(2);
      await call("update_track_exercise", {
        exerciseId: saved.id,
        body: predictionBody("Worker ready"),
      });
      expect((await data.summary(ref.trackId))?.trackExercises).toEqual({
        verified: 0,
        failed: 0,
        unverified: 1,
      });
      fake.status = 502;
      expect((await call("validate_exercise", ref)).summary).toMatchObject({
        cached: 0,
        notVerified: 1,
      });
      fake.status = 200;
      expect((await call("validate_exercise", ref)).summary).toMatchObject({
        cached: 0,
        passed: 1,
      });
      expect((await call("validate_exercise", ref)).summary).toMatchObject({
        cached: 1,
        passed: 1,
      });
      fake.result.stdout = "new output";
      expect((await call("validate_exercise", { ...ref, recheck: true })).summary).toMatchObject({
        cached: 0,
        failed: 1,
      });
      expect((await call("validate_exercise", ref)).summary).toMatchObject({
        cached: 1,
        failed: 1,
      });
      expect(fake.requests).toHaveLength(5);
      const first = await call("check_track", ref);
      expect(first.outputChecks).toMatchObject({ cached: 0, mismatched: 1 });
      await author.seedBlocks(id, [
        { ...example, title: "New walkthrough", notes: [{ line: 1, text: "Observe." }] },
      ]);
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        cached: 1,
        mismatched: 1,
      });
      await author.seedBlocks(id, [{ ...example, expectedOutput: "new output" }]);
      expect((await data.summary(ref.trackId))?.codeBlockOutputs).toEqual({
        verified: 0,
        failed: 0,
        unverified: 1,
      });
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        cached: 0,
        matched: 1,
      });
      expect(await data.summary(ref.trackId)).toEqual({
        codeBlockOutputs: { verified: 1, failed: 0, unverified: 0 },
        trackExercises: { verified: 0, failed: 1, unverified: 0 },
      });
      expect(fake.requests).toHaveLength(7);
      await call("delete_track_exercise", { exerciseId: saved.id });
      expect((await data.exercises(ref.trackId)).size).toBe(0);
      await call("delete_lesson", { id });
      expect((await data.blocks([id])).size).toBe(0);
    }, 20000);

    test("validate_exercise batches preserve single findings and put failures before inconclusive Exercises", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const save = (output: string) =>
        call("create_track_exercise", { ...ref, unlockedBy: [id], body: predictionBody(output) });
      const first = await save("A");
      await save("B");
      const last = await save("C");
      const legacy = await save("D");
      const body = referenceBody({ prompt: "Describe the operation.", solution: "Reference." });
      await environment().db.$client.query(
        "update track_exercises set migration='legacy', body=$1 where user_id=$2 and id=$3",
        [JSON.stringify(body), author.user.id, legacy.id],
      );
      fake.replies.push({ stdoutTruncated: true }, { stdout: "B\n" }, { stdout: "different" });
      const batch = await call("validate_exercise", ref);
      expect(batch.summary).toEqual({
        cached: 0,
        total: 4,
        passed: 1,
        failed: 2,
        notVerified: 1,
        pending: 0,
        probes: { rejected: 0, accepted: 0, skipped: 0, inconclusive: 0 },
      });
      expect(batch).not.toHaveProperty("nextCursor");
      expect(fake.requests).toHaveLength(3);
      fake.replies.push({ stdout: "different" }, { stdoutTruncated: true });
      const single = async (exerciseId: string) =>
        (await call("validate_exercise", { exerciseId })).findings;
      expect(batch.exercises).toEqual([
        { exerciseId: last.id, position: 2, status: "failed", findings: await single(last.id) },
        { exerciseId: legacy.id, position: 3, status: "failed", findings: await single(legacy.id) },
        {
          exerciseId: first.id,
          position: 0,
          status: "not_verified",
          findings: await single(first.id),
        },
      ]);
      expect(batch.exercises[1].findings).toContainEqual(
        expect.objectContaining({ code: "exercise_not_verified", reason: "no_checks" }),
      );
    }, 15000);

    test("validate_exercise batches checkpoint whole Steps and resume after the author minute", async () => {
      const { fake, app, call, ref, id, author } = await runnerFixture("100", "3");
      const save = (...outputs: string[]) =>
        call("create_track_exercise", {
          ...ref,
          unlockedBy: [id],
          body: predictionBody(...outputs),
        });
      const first = await save("A", "B");
      const next = await save("C", "D");
      await save("E");
      fake.replies.push({}, {}, { stdout: "C\n" });
      const batch = await call("validate_exercise", ref);
      expect(batch.summary).toEqual({
        cached: 0,
        total: 3,
        passed: 0,
        failed: 1,
        notVerified: 0,
        pending: 2,
        probes: { rejected: 0, accepted: 0, skipped: 0, inconclusive: 0 },
      });
      expect(batch.exercises).toMatchObject([{ exerciseId: first.id }]);
      expect(batch.runnerBudget.remaining).toBe(0);
      expect(batch).not.toHaveProperty("budgetCanFit");
      expect(batch.reason).toBe("runner_rate_limited");
      expect(batch.retryAfterSeconds).toBe(batch.runnerBudget.resetsInSeconds);
      expect(fake.requests).toHaveLength(3);
      const exerciseCursor = batch.nextCursor;
      expect(exerciseCursor).toEqual(expect.any(String));
      const other = await call("create_track", { title: "Other", slug: "other" });
      for (const args of [
        { ...ref, exerciseCursor: "invalid" },
        { trackId: other.id, exerciseCursor },
      ])
        expect((await call("validate_exercise", args, true)).error).toMatch(
          /invalid exerciseCursor/i,
        );
      for (const args of [
        { ...ref, stepId: "s0" },
        { ...ref, exerciseId: first.id },
        { ...ref, exercise: predictionBody("A") },
        { exerciseId: first.id, exerciseCursor },
        {},
      ])
        expect(
          await author.client.callTool({ name: "validate_exercise", arguments: args }),
        ).toMatchObject({ isError: true });
      expect(
        (await call("check_track", { ...ref, outputCursor: exerciseCursor }, true)).error,
      ).toMatch(/invalid outputCursor/i);
      expect(fake.requests).toHaveLength(3);
      await app.setTime(Date.now() + 61_000);
      fake.replies.push({ stdout: "bad" }, { stdout: "E\n" });
      const rest = await call("validate_exercise", { ...ref, exerciseCursor });
      expect(rest.summary).toEqual({
        cached: 0,
        total: 3,
        passed: 1,
        failed: 1,
        notVerified: 0,
        pending: 0,
        checkedBefore: 1,
        probes: { rejected: 0, accepted: 0, skipped: 0, inconclusive: 0 },
      });
      const replay = await call("validate_exercise", ref);
      expect(replay.summary).toMatchObject({ cached: 3, pending: 0, failed: 2, passed: 1 });
      expect(replay.exercises).toEqual(
        [...batch.exercises, ...rest.exercises].map((exercise) => ({ ...exercise, cached: true })),
      );
      expect(rest.exercises).toMatchObject([{ exerciseId: next.id, findings: [{ stepId: "s1" }] }]);
      expect(rest).not.toHaveProperty("nextCursor");
      expect(JSON.stringify([batch, rest])).not.toContain("run_limit");
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual(
        ["A", "B", "C", "D", "E"].map((item) => `console.log("${item}")`),
      );
    }, 15000);

    test("validate_exercise finishes a multi-Step Exercise larger than one budget window without repeating Step 1", async () => {
      const { fake, app, call, ref, id, author } = await runnerFixture("100", "1");
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("A", "B"),
      });
      const sql = (q: string) => environment().db.$client.query(q, [author.user.id, saved.id]);
      const rows = async () =>
        (
          await sql(
            "select step_key from exercise_step_checkpoints where owner_id=$1 and exercise_id=$2 order by step_key",
          )
        ).rows;
      fake.replies.push({ stdout: "old A\n" });
      await call("validate_exercise", { exerciseId: saved.id, stepId: "s0" });
      const ordinary = await call("validate_exercise", ref);
      expect(ordinary.reason).toBe("runner_rate_limited");
      const time = Date.now();
      await app.setTime(time + 61_000);
      fake.replies.push({ stdout: "A\n" }, { stdout: "B\n" });
      const batch = await call("validate_exercise", {
        ...ref,
        exerciseCursor: ordinary.nextCursor,
        recheck: true,
      });
      expect(batch).toMatchObject({
        summary: { total: 1, pending: 1 },
        reason: "runner_rate_limited",
        nextCursor: expect.any(String),
        exercises: [],
        runnerBudget: { remaining: 0 },
      });
      expect(await rows()).toEqual([{ step_key: "s0" }]);
      expect(
        (await sql("select status from runner_verifications where owner_id=$1 and exercise_id=$2"))
          .rowCount,
      ).toBe(0);
      await app.setTime(time + 122_000);
      const done = await call("validate_exercise", {
        ...ref,
        exerciseCursor: batch.nextCursor,
        recheck: true,
      });
      expect(done.summary).toMatchObject({ pending: 0, passed: 1, cached: 0 });
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual([
        'console.log("A")',
        'console.log("A")',
        'console.log("B")',
      ]);
      expect(await rows()).toEqual([]);
      expect((await call("validate_exercise", ref)).summary.cached).toBe(1);
    }, 15000);

    test("validate_exercise batches preserve completed Steps, retry the interrupted Step and follow deletions", async () => {
      const { fake, author, call, ref, id } = await runnerFixture();
      const save = (...outputs: string[]) =>
        call("create_track_exercise", {
          ...ref,
          unlockedBy: [id],
          body: predictionBody(...outputs),
        });
      await save("A");
      const middle = await save("B", "C");
      await save("D");
      fake.statusAt.set(3, 429);
      const batch = await call("validate_exercise", ref);
      expect(batch).toMatchObject({
        summary: { total: 3, failed: 1, pending: 2, notVerified: 0 },
        reason: "runner_rate_limited",
        retryAfterSeconds: 7,
        nextCursor: expect.any(String),
      });
      expect(batch.exercises).toHaveLength(1);
      fake.statusAt.set(4, 503);
      const resume = () => call("validate_exercise", { ...ref, exerciseCursor: batch.nextCursor });
      expect(await resume()).toMatchObject({
        summary: { pending: 2, checkedBefore: 1, failed: 0 },
        exercises: [],
        reason: "runner_busy",
        retryAfterSeconds: 2,
        nextCursor: batch.nextCursor,
      });
      expect((await resume()).summary).toMatchObject({ pending: 0, failed: 2, checkedBefore: 1 });
      await environment().db.$client.query(
        "delete from track_exercises where user_id=$1 and id=$2",
        [author.user.id, middle.id],
      );
      expect((await resume()).summary).toMatchObject({
        total: 2,
        pending: 0,
        failed: 1,
        checkedBefore: 1,
      });
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual(
        ["A", "B", "C", "C", "C", "D"].map((item) => `console.log("${item}")`),
      );
    }, 15000);

    test("validate_exercise batches allow twelve runs for an Exercise while its single call still caps at ten", async () => {
      const { fake, call, ref, id } = await runnerFixture();
      const { id: _id, ...shared } = exerciseV2;
      const steps = Array.from({ length: 6 }, (_, i) => ({ ...exerciseV2.steps[0]!, id: "s" + i }));
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: { ...shared, steps },
      });
      for (let i = 0; i < 11; i++)
        fake.replies.push(checkReport("positive"), checkReport(), checkReport("private-id"));
      const batch = await call("validate_exercise", ref);
      expect(fake.requests).toHaveLength(18);
      expect(batch.exercises).toMatchObject([
        {
          exerciseId: saved.id,
          status: "not_verified",
          findings: [{ reason: "ambiguous_example" }],
        },
      ]);
      const single = await call("validate_exercise", { exerciseId: saved.id, recheck: true });
      expect(fake.requests).toHaveLength(28);
      expect(single.findings).toContainEqual(
        expect.objectContaining({ stepId: "s5", reason: "run_limit" }),
      );
    }, 15000);

    test("Track verification limits workers globally and by owner, and queued cancel never reaches the Runner", async () => {
      const { fake, app, call, ref } = await runnerFixture();
      const others = await Promise.all([
        connect(undefined, app.origin),
        connect(undefined, app.origin),
      ]);
      const create = async (c: typeof call, name: string) => {
        const { id: trackId } = await c("create_track", { title: name, slug: name });
        await c("upsert_topics", { topics: [{ slug: name, title: name, language: "en" }] });
        await c("attach_topics_to_track", { trackId, slugs: [name] });
        await c("create_lesson", {
          topic: name,
          title: name,
          blocks: [{ ...example, code: "console.log(" + JSON.stringify(name) + ")" }],
        });
        return { trackId };
      };
      const [same, other, third] = await Promise.all([
        create(call, "same-owner"),
        create(others[0]!.call, "second-owner"),
        create(others[1]!.call, "third-owner"),
      ]);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      fake.beforeReply = () => gate;
      try {
        const a = await call("start_track_verification", ref);
        const b = await call("start_track_verification", same);
        await vi.waitFor(() => expect(fake.requests).toHaveLength(1), { timeout: 5000 });
        const c = await others[0]!.call("start_track_verification", other);
        await vi.waitFor(() => expect(fake.requests).toHaveLength(2), { timeout: 5000 });
        const d = await others[1]!.call("start_track_verification", third);
        expect((await call("get_track_verification", { jobId: b.jobId })).status).toBe("queued");
        expect((await others[1]!.call("get_track_verification", { jobId: d.jobId })).status).toBe(
          "queued",
        );
        expect((await call("cancel_track_verification", { jobId: b.jobId })).status).toBe(
          "canceled",
        );
        release();
        await vi.waitFor(
          async () => {
            expect((await call("get_track_verification", { jobId: a.jobId })).status).toBe(
              "completed",
            );
            expect(
              (await others[0]!.call("get_track_verification", { jobId: c.jobId })).status,
            ).toBe("completed");
            expect(
              (await others[1]!.call("get_track_verification", { jobId: d.jobId })).status,
            ).toBe("completed");
          },
          { timeout: 5000 },
        );
        expect(fake.requests.map((r) => r.files[0]?.content)).toEqual([
          example.code,
          'console.log("second-owner")',
          'console.log("third-owner")',
        ]);
      } finally {
        release();
      }
    }, 20000);

    test("Track verification cancels a Runner wait and a new job resumes its completed Step", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("A", "B"),
      });
      const q = () =>
        environment().db.$client.query(
          "select step_key from exercise_step_checkpoints where owner_id=$1 and exercise_id=$2",
          [author.user.id, saved.id],
        );
      fake.statusAt.set(3, 429);
      const old = await call("start_track_verification", { ...ref, recheck: true });
      await vi.waitFor(() => expect(fake.requests).toHaveLength(3), { timeout: 5000 });
      expect((await call("cancel_track_verification", { jobId: old.jobId })).status).toBe(
        "canceled",
      );
      expect((await q()).rows).toEqual([{ step_key: "s0" }]);
      const next = await call("start_track_verification", ref);
      await vi.waitFor(
        async () =>
          expect((await call("get_track_verification", { jobId: next.jobId })).status).toBe(
            "completed",
          ),
        { timeout: 5000 },
      );
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual([
        example.code,
        'console.log("A")',
        'console.log("B")',
        'console.log("B")',
      ]);
      expect((await q()).rowCount).toBe(0);
    }, 15000);

    test("Track verification persists two observed pauses with frequent or no MCP polling", async () => {
      const { fake, app, call, ref, author } = await runnerFixture();
      const jobs = forUser(environment().db, author.user.id).verificationJobs;
      fake.retryAfterSeconds = 2;
      let now = Date.now();
      await app.setTime(now);
      for (const poll of [true, false]) {
        const offset = fake.requests.length;
        fake.statusAt.set(offset + 1, 429);
        fake.statusAt.set(offset + 2, 429);
        const { jobId, summary } = await call("start_track_verification", {
          ...ref,
          recheck: true,
        });
        expect(summary.waits).toEqual({ count: 0, durationMs: 0, byReason: {} });
        for (const elapsed of [2150, 2375]) {
          const resumeAt = new Date(now + 2000).toISOString();
          await vi.waitFor(
            async () => expect((await jobs.get(jobId))?.summary.waiting?.resumeAt).toBe(resumeAt),
            { timeout: 5000 },
          );
          if (poll) {
            for (let i = 0; i < 3; i++)
              expect((await call("get_track_verification", { jobId })).waiting).toEqual({
                reason: "runner_rate_limited",
                resumeAt,
                retryAfterSeconds: 2,
              });
            expect(await call("start_track_verification", ref)).toMatchObject({
              jobId,
              deduplicated: true,
            });
          }
          now += elapsed;
          await app.setTime(now);
        }
        await vi.waitFor(async () => expect((await jobs.get(jobId))?.status).toBe("completed"), {
          timeout: 5000,
        });
        expect(fake.requests).toHaveLength(offset + 3);
        const terminal = await call("get_track_verification", { jobId });
        expect(terminal).toMatchObject({
          status: "completed",
          waiting: null,
          summary: { codeBlocks: { matched: 1, cached: 0 } },
        });
        expect(terminal.summary.waits).toEqual({
          count: 2,
          durationMs: 4525,
          byReason: { runner_rate_limited: { count: 2, durationMs: 4525 } },
        });
        expect((await jobs.get(jobId))?.summary).toEqual(terminal.summary);
        expect((await call("get_track_verification", ref)).summary).toEqual(terminal.summary);
      }
    }, 25000);

    test("Track verification recovers a crashed worker once at its last heartbeat", async () => {
      const { fake, app, call, ref, author } = await runnerFixture();
      const { db, origin } = environment();
      const jobs = forUser(db, author.user.id).verificationJobs;
      const start = Date.now() - 600_000;
      await app.setTime(start);
      fake.retryAfterSeconds = 3;
      fake.statusAt.set(1, 429);
      fake.statusAt.set(2, 503);
      const { jobId } = await call("start_track_verification", ref);
      const resumeAt = new Date(start + 3000).toISOString();
      const paused = (reason: string) =>
        vi.waitFor(
          async () =>
            expect((await jobs.get(jobId))?.summary.waiting).toMatchObject({ reason, resumeAt }),
          { timeout: 5000 },
        );
      await paused("runner_rate_limited");
      // A retry can schedule another pause with exactly the same resumeAt.
      await app.setTime(start + 1000);
      await paused("runner_busy");
      await app.close();
      await db.$client.query(
        "update track_verification_jobs set heartbeat_at=$3 where owner_id=$1 and id=$2",
        [author.user.id, jobId, new Date(start + 1350)],
      );
      const other = await connect();
      for (const name of ["get_track_verification", "cancel_track_verification"])
        expect(await other.call(name, { jobId }, true)).toEqual({ error: "Not found" });
      expect((await jobs.get(jobId))?.status).toBe("running");

      const { call: read } = await connectAs(author.user, origin);
      const [job, latest] = await Promise.all([
        read("get_track_verification", { jobId }),
        read("get_track_verification", ref),
      ]);
      expect(job).toMatchObject({ status: "failed", error: "server_restarted", waiting: null });
      expect(job.summary.waits).toEqual({
        count: 2,
        durationMs: 1350,
        partial: true,
        byReason: {
          runner_rate_limited: { count: 1, durationMs: 1000 },
          runner_busy: { count: 1, durationMs: 350 },
        },
      });
      expect(latest).toEqual(job);
      expect((await read("cancel_track_verification", { jobId })).summary).toEqual(job.summary);
      expect((await jobs.get(jobId))?.summary).toEqual(job.summary);
    }, 15000);

    test("Track verification reports waiting while the Runner is rate limited or busy", async () => {
      const { fake, app, call, ref } = await runnerFixture();
      const pause = async (
        status: 429 | 503,
        reason: "runner_rate_limited" | "runner_busy",
        maxWait: number,
      ) => {
        fake.statusAt.set(fake.requests.length + 1, status);
        const started = await call("start_track_verification", { ...ref, recheck: true });
        expect(started).toMatchObject({
          status: expect.stringMatching(/queued|running/),
          waiting: null,
        });
        await vi.waitFor(
          async () => {
            const mid = await call("get_track_verification", { jobId: started.jobId });
            expect(mid).toMatchObject({
              status: "running",
              waiting: { reason, resumeAt: expect.any(String) },
            });
            expect(Number.isNaN(Date.parse(mid.waiting.resumeAt))).toBe(false);
            const remaining = Math.max(
              0,
              Math.ceil((Date.parse(mid.waiting.resumeAt) - Date.now()) / 1000),
            );
            expect(Math.abs(mid.waiting.retryAfterSeconds - remaining)).toBeLessThanOrEqual(1);
            expect(mid.waiting.retryAfterSeconds).toBeGreaterThan(0);
            expect(mid.waiting.retryAfterSeconds).toBeLessThanOrEqual(maxWait);
            expect(mid.summary).not.toHaveProperty("waiting");
          },
          { timeout: 5000 },
        );
        return started.jobId as string;
      };
      const limited = await pause(429, "runner_rate_limited", 7);
      await vi.waitFor(
        async () =>
          expect(await call("get_track_verification", { jobId: limited })).toMatchObject({
            status: "completed",
            waiting: null,
          }),
        { timeout: 15000 },
      );
      fake.statusAt.clear();
      const busy = await pause(503, "runner_busy", 2);
      const { waiting } = await call("get_track_verification", { jobId: busy });
      await app.setTime(Date.parse(waiting.resumeAt) - 1750);
      const canceled = await call("cancel_track_verification", { jobId: busy });
      expect(canceled).toMatchObject({ status: "canceled", waiting: null });
      expect(canceled.summary.waits).toEqual({
        count: 1,
        durationMs: 250,
        byReason: { runner_busy: { count: 1, durationMs: 250 } },
      });
      expect((await call("get_track_verification", { jobId: busy })).summary).toEqual(
        canceled.summary,
      );
      fake.statusAt.clear();
      const resumed = await call("start_track_verification", { ...ref, recheck: true });
      await vi.waitFor(
        async () =>
          expect(await call("get_track_verification", { jobId: resumed.jobId })).toMatchObject({
            status: "completed",
            waiting: null,
            summary: { waits: { count: 0, durationMs: 0, byReason: {} } },
          }),
        { timeout: 5000 },
      );
      fake.status = 500;
      const failed = await call("start_track_verification", { ...ref, recheck: true });
      await vi.waitFor(async () =>
        expect(await call("get_track_verification", { jobId: failed.jobId })).toMatchObject({
          status: "failed",
          error: "runner_unavailable",
          waiting: null,
          summary: { waits: { count: 0, durationMs: 0, byReason: {} } },
        }),
      );
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        cached: 1,
        matched: 1,
      });
    }, 40000);

    test("Track verification persists each target, resumes after a busy Step and cancels without losing progress", async () => {
      const { fake, app, call, ref, id, author } = await runnerFixture();
      const other = await connect(undefined, app.origin);
      const save = (...s: string[]) =>
        call("create_track_exercise", { ...ref, unlockedBy: [id], body: predictionBody(...s) });
      const first = await save("A", "B");
      const second = await save("C");
      fake.statusAt.set(3, 503);
      fake.holdAt = 5;
      expect(await call("get_track_verification", ref)).toBeNull();
      const starts = await Promise.all([
        call("start_track_verification", ref),
        call("start_track_verification", ref),
      ]);
      const job = starts.find((r) => !r.deduplicated);
      const selector = { jobId: job.jobId };
      expect(starts.filter((s) => s.deduplicated === true)).toHaveLength(1);
      expect(starts.filter((s) => s.deduplicated === false)).toHaveLength(1);
      expect(starts[0].jobId).toBe(starts[1].jobId);
      for (const [name, args] of [
        ["start_track_verification", ref],
        ["get_track_verification", selector],
        ["get_track_verification", ref],
        ["cancel_track_verification", selector],
      ] as const)
        expect(await other.call(name, args, true)).toEqual({ error: "Not found" });
      for (const args of [{}, { ...ref, ...selector }])
        expect(
          await author.client.callTool({ name: "get_track_verification", arguments: args }),
        ).toMatchObject({ isError: true });
      await vi.waitFor(() => expect(fake.requests).toHaveLength(3), { timeout: 5000 });
      const mid = await call("get_track_verification", selector);
      expect(mid).toMatchObject({
        status: "running",
        currentTarget: { kind: "track_exercise", exerciseId: first.id, stepId: "s1" },
        summary: { codeBlocks: { matched: 1 } },
      });
      expect((await call("check_track", ref)).outputChecks).toMatchObject({
        matched: 1,
        cached: 1,
      });
      const score = await call("get_track_scorecard", ref);
      expect(
        score.dimensions.find((d: { key: string }) => d.key === "execution").metrics
          .codeOutputsVerifiedPct,
      ).toBe(100);
      expect(
        (
          await environment().db.$client.query(
            "select step_key from exercise_step_checkpoints where owner_id=$1 and exercise_id=$2",
            [author.user.id, first.id],
          )
        ).rows,
      ).toEqual([{ step_key: "s0" }]);
      await vi.waitFor(() => expect(fake.requests).toHaveLength(5), { timeout: 7000 });
      expect((await call("get_track_verification", ref)).currentTarget.exerciseId).toBe(second.id);
      expect(
        (
          await environment().db.$client.query(
            "select status from runner_verifications where owner_id=$1 and exercise_id=$2",
            [author.user.id, first.id],
          )
        ).rows,
      ).toEqual([{ status: "failed" }]);
      expect(await call("cancel_track_verification", selector)).toMatchObject({
        status: "canceled",
        finishedAt: expect.any(String),
        waiting: null,
        summary: { waits: { count: 1, byReason: { runner_busy: { count: 1 } } } },
      });
      const retry = await call("start_track_verification", ref);
      await vi.waitFor(
        async () =>
          expect(await call("get_track_verification", { jobId: retry.jobId })).toMatchObject({
            status: "completed",
            currentTarget: null,
            summary: { codeBlocks: { cached: 1, matched: 1 }, exercises: { cached: 1, failed: 2 } },
          }),
        { timeout: 5000 },
      );
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual([
        example.code,
        'console.log("A")',
        'console.log("B")',
        'console.log("B")',
        'console.log("C")',
        'console.log("C")',
      ]);
    }, 25000);

    test("an inconclusive probe retains conclusive sibling Steps even with a cached whole-Exercise verdict", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const { id: _id, ...shared } = exerciseV2;
      const body = {
        ...shared,
        statement: { ...shared.statement, examples: [] },
        steps: [predictionBody("A").steps[0], shared.steps[0]],
      };
      const saved = await call("create_track_exercise", { ...ref, unlockedBy: [id], body });
      fake.replies.push({ stdout: "A\n" }, checkReport("positive"), checkReport(), {
        status: "timeout",
        stdout: "",
        exitCode: null,
      });
      const one = () => call("validate_exercise", { exerciseId: saved.id });
      const checkpoints = async () =>
        (
          await environment().db.$client.query(
            "select step_key from exercise_step_checkpoints where owner_id=$1 and exercise_id=$2",
            [author.user.id, saved.id],
          )
        ).rows;
      expect((await one()).probes).toContainEqual(
        expect.objectContaining({ stepId: "first", status: "inconclusive" }),
      );
      expect((await call("validate_exercise", ref)).summary.cached).toBe(1);
      expect(await checkpoints()).toEqual([{ step_key: "s0" }]);
      fake.replies.push(checkReport("positive"), checkReport(), checkReport("private-id"));
      const n = fake.requests.length;
      expect((await one()).probes).toContainEqual(
        expect.objectContaining({ stepId: "first", status: "rejected" }),
      );
      expect(fake.requests.slice(n).map((r) => r.command)).toEqual(["test", "test", "test"]);
      expect(await checkpoints()).toEqual([]);
    }, 15000);

    test("a later live Step failure supersedes a whole pass until full validation", async () => {
      const { fake, call, ref, id } = await runnerFixture();
      const { id: exerciseId } = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("Worker ready", "Worker ready"),
      });
      const one = { exerciseId };
      const step = { ...one, stepId: "s0" };
      const metrics = async () =>
        (await call("get_track_scorecard", ref)).dimensions.find(
          (d: { key: string }) => d.key === "execution",
        ).metrics;
      await call("check_track", ref);
      expect((await call("validate_exercise", one)).findings).toEqual([]);
      expect((await metrics()).exercisesVerifiedPct).toBe(100);
      fake.replies.push({ stdout: "wrong" });
      const failed = await call("validate_exercise", step);
      expect(failed.findings).toMatchObject([{ code: "exercise_solution_fails_checks" }]);
      expect(await metrics()).toMatchObject({ exercisesVerifiedPct: 0, exercisesFailed: 1 });
      // Cancel a fresh pass after the Code Block but before its first Step finishes.
      fake.statusAt.set(fake.requests.length + 2, 429);
      const fresh = await call("start_track_verification", { ...ref, recheck: true });
      const selector = { jobId: fresh.jobId };
      await vi.waitFor(
        async () =>
          expect((await call("get_track_verification", selector)).waiting?.reason).toBe(
            "runner_rate_limited",
          ),
        { timeout: 5000 },
      );
      await call("cancel_track_verification", selector);
      expect((await metrics()).exercisesFailed).toBe(1);
      const { jobId } = await call("start_track_verification", ref);
      await vi.waitFor(
        async () =>
          expect(await call("get_track_verification", { jobId })).toMatchObject({
            status: "completed",
            summary: {
              exercises: { failed: 1, passed: 0, findings: [{ findings: failed.findings }] },
            },
          }),
        { timeout: 5000 },
      );
      expect(await call("validate_exercise", ref)).toMatchObject({
        summary: { failed: 1, passed: 0 },
        exercises: [{ exerciseId, findings: failed.findings }],
      });
      expect((await call("validate_exercise", step)).findings).toEqual([]);
      expect((await metrics()).exercisesVerifiedPct).toBe(0);
      expect((await call("validate_exercise", ref)).summary).toMatchObject({
        passed: 1,
        cached: 0,
      });
      expect((await metrics()).exercisesVerifiedPct).toBe(100);
    }, 20000);

    test("a timeout supersedes an earlier pass and retries only unresolved Steps", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const { id: exerciseId } = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("A", "B"),
      });
      const target = { exerciseId };
      const first = { stdout: "A\n" };
      const last = { stdout: "B\n" };
      const timeout = { status: "timeout" as const, stdout: "", exitCode: null };
      const proof = async () =>
        (await forUser(environment().db, author.user.id).verifications.summary(ref.trackId))
          ?.trackExercises;
      const history = async () =>
        (
          await environment().db.$client.query(
            "select status, verified_at, details from runner_verifications where owner_id=$1 and exercise_id=$2",
            [author.user.id, exerciseId],
          )
        ).rows;
      await call("check_track", ref);
      fake.replies.push(first, last);
      await call("validate_exercise", target);
      expect((await proof())?.verified).toBe(1);
      const previous = await history();
      expect(previous).toMatchObject([{ status: "passed", details: null }]);
      fake.replies.push(first, timeout, timeout, timeout);
      const result = await call("validate_exercise", { ...target, recheck: true });
      expect(result.findings[0]).toMatchObject({
        code: "exercise_not_verified",
        reason: "timeout",
      });
      expect(await proof()).toEqual({ verified: 0, failed: 0, unverified: 1 });
      const metrics = (await call("get_track_scorecard", ref)).dimensions.find(
        (d: { key: string }) => d.key === "execution",
      ).metrics;
      expect(metrics).toMatchObject({ exercisesVerifiedPct: 0, exercisesFailed: 0 });
      expect(await history()).toEqual([
        { ...previous[0], details: { findings: [], superseded: true } },
      ]);
      const pending = { passed: 0, failed: 0, notVerified: 1, cached: 0 };
      expect((await call("validate_exercise", ref)).summary).toMatchObject(pending);
      const { jobId } = await call("start_track_verification", ref);
      await vi.waitFor(
        async () =>
          expect(await call("get_track_verification", { jobId })).toMatchObject({
            status: "completed",
            summary: { exercises: pending },
          }),
        { timeout: 5000 },
      );
      fake.replies.push(last);
      expect((await call("validate_exercise", target)).findings).toEqual([]);
      expect(fake.requests.slice(-5).map((r) => r.files[0]!.content)).toEqual(
        ["A", "B", "B", "B", "B"].map((s) => 'console.log("' + s + '")'),
      );
      expect((await proof())?.verified).toBe(1);
      fake.replies.push(timeout);
      await call("validate_exercise", { ...target, stepId: "s1" });
      expect(await proof()).toEqual({ verified: 0, failed: 0, unverified: 1 });
      fake.replies.push(first, last);
      expect((await call("validate_exercise", { ...ref, recheck: true })).summary.passed).toBe(1);
      expect((await proof())?.verified).toBe(1);
    }, 20000);

    test.each(["whole", "Step"] as const)(
      "a slow %s cannot replace newer same-version evidence",
      async (slow) => {
        const { fake, call, ref, id } = await runnerFixture();
        const { id: exerciseId } = await call("create_track_exercise", {
          ...ref,
          unlockedBy: [id],
          body: predictionBody("Worker ready", "Worker ready"),
        });
        const step = { exerciseId, stepId: "s0" };
        const whole = { exerciseId, recheck: true };
        await call("validate_exercise", whole);
        const held = slow === "whole" ? 4 : 3;
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        fake.beforeReply = () => (fake.requests.length === held ? gate : Promise.resolve());
        const earlier = call("validate_exercise", slow === "whole" ? whole : step);
        try {
          await vi.waitFor(() => expect(fake.requests).toHaveLength(held), { timeout: 5000 });
          if (slow === "whole") fake.replies.push({ stdout: "wrong" });
          await call("validate_exercise", slow === "whole" ? step : whole);
          if (slow === "Step") fake.replies.push({ stdout: "wrong" });
        } finally {
          release();
          expect((await earlier).findings).toContainEqual(
            expect.objectContaining({ code: "exercise_not_verified", reason: "superseded" }),
          );
        }
        const metrics = (await call("get_track_scorecard", ref)).dimensions.find(
          (d: { key: string }) => d.key === "execution",
        ).metrics;
        expect(metrics.exercisesVerifiedPct).toBe(slow === "whole" ? 0 : 100);
        expect((await call("validate_exercise", { exerciseId })).findings).toHaveLength(
          slow === "whole" ? 1 : 0,
        );
      },
      20000,
    );

    test.each(["pass", "failure", "fresh", "legacy", "unchallenged"] as const)(
      "restoring an Exercise after checking another version respects its prior %s evidence",
      async (scenario) => {
        const { fake, call, ref, id, author } = await runnerFixture();
        const body = predictionBody("Worker ready", "Worker ready");
        const { id: exerciseId } = await call("create_track_exercise", {
          ...ref,
          unlockedBy: [id],
          body,
        });
        const one = { exerciseId };
        const step = { exerciseId, stepId: "s1" };
        const proof = async () =>
          (await forUser(environment().db, author.user.id).verifications.summary(ref.trackId))
            ?.trackExercises;
        const wrong = { stdout: "late\n" };
        const wasFailed = scenario === "failure";
        if (wasFailed) fake.replies.push({}, wrong);
        await call("validate_exercise", one);
        expect((await proof())?.verified).toBe(wasFailed ? 0 : 1);
        if (scenario !== "unchallenged") {
          if (!wasFailed) fake.replies.push(wrong);
          await call("validate_exercise", step);
          if (scenario === "legacy") {
            // Before the marker, only the newer checkpoint hid the pass.
            await environment().db.$client.query(
              "update runner_verifications set details=null where owner_id=$1 and exercise_id=$2",
              [author.user.id, exerciseId],
            );
          }
          expect(await proof()).toMatchObject({ verified: 0, failed: wasFailed ? 0 : 1 });
        }

        await call("update_track_exercise", { ...one, body: predictionBody("B", "Worker ready") });
        if (scenario === "fresh") {
          // A fresh pass clears s1 before its own s1 has an outcome.
          fake.statusAt.set(fake.requests.length + 2, 429);
          expect((await call("validate_exercise", { ...ref, recheck: true })).reason).toBe(
            "runner_rate_limited",
          );
        } else {
          await call("validate_exercise", step);
        }
        await call("update_track_exercise", { ...one, body });
        const before = fake.requests.length;
        if (scenario === "unchallenged") {
          expect((await call("validate_exercise", ref)).summary).toMatchObject({
            cached: 1,
            passed: 1,
          });
          expect(fake.requests).toHaveLength(before);
          return;
        }
        expect(await proof()).toEqual({ verified: 0, failed: 0, unverified: 1 });
        if (!wasFailed) fake.replies.push({}, wrong);
        expect((await call("validate_exercise", ref)).summary).toMatchObject({
          cached: 0,
          failed: wasFailed ? 0 : 1,
          passed: wasFailed ? 1 : 0,
        });
        expect(fake.requests).toHaveLength(before + 2);
        expect((await call("validate_exercise", { ...one, recheck: true })).findings).toEqual([]);
        expect((await proof())?.verified).toBe(1);
      },
      20000,
    );

    test.each(["Step", "whole"] as const)(
      "in-flight %s outcomes survive a Translation but report discarded original versions",
      async (scope) => {
        const { fake, call, ref, id, author } = await runnerFixture();
        const body = predictionBody("Worker ready", "Worker ready");
        const { id: exerciseId } = await call("create_track_exercise", {
          ...ref,
          unlockedBy: [id],
          body,
        });
        const one = { exerciseId };
        const target =
          scope === "Step" ? { exerciseId, stepId: "s1" } : { exerciseId, recheck: true };
        const proof = async () =>
          (await forUser(environment().db, author.user.id).verifications.summary(ref.trackId))
            ?.trackExercises;
        let revision = 1;
        const edit = async (original?: typeof body) => {
          const saved = await call("update_track_exercise", {
            ...one,
            expectedRevision: revision,
            body: original,
            translation: {
              language: "ru",
              exercise: { title: "Задание " + revision, steps: [{ id: "s0" }, { id: "s1" }] },
            },
          });
          expect(saved.revision).toBe(++revision);
        };
        const duringRun = async (
          change: () => Promise<void>,
          reply: (typeof fake.replies)[number],
        ) => {
          if (scope === "whole") fake.replies.push({});
          fake.replies.push(reply);
          fake.beforeReply = async () => {
            if (fake.replies.length !== 1) return;
            fake.beforeReply = undefined;
            await change();
          };
          const result = await call("validate_exercise", target);
          expect(fake.beforeReply).toBeUndefined();
          return result.findings;
        };

        await edit();
        await call("validate_exercise", one);
        expect((await proof())?.verified).toBe(1);
        expect(await duringRun(edit, { stdout: "late\n" })).toMatchObject([
          { code: "exercise_solution_fails_checks" },
        ]);
        expect((await proof())?.failed).toBe(1);
        expect((await call("validate_exercise", ref)).summary).toMatchObject({
          failed: 1,
          cached: scope === "whole" ? 1 : 0,
        });
        expect(await duringRun(edit, {})).toEqual([]);
        expect((await proof())?.verified).toBe(scope === "whole" ? 1 : 0);
        expect((await call("validate_exercise", ref)).summary.passed).toBe(1);
        const timeout = await duringRun(edit, { status: "timeout", exitCode: null, stdout: "" });
        expect(timeout.map((f: { reason: string }) => f.reason)).toEqual(["timeout", "timeout"]);
        expect((await proof())?.unverified).toBe(1);
        const n = fake.requests.length;
        expect((await call("validate_exercise", ref)).summary).toMatchObject({
          cached: 0,
          passed: 1,
        });
        expect(fake.requests).toHaveLength(n + (scope === "whole" ? 1 : 2));

        const discarded = expect.objectContaining({
          code: "exercise_not_verified",
          reason: "superseded",
        });
        const undo = async () => {
          await edit({ ...body, introduction: "Changed original" });
          await edit(body);
        };
        expect(await duringRun(undo, { stdout: "late\n" })).toContainEqual(discarded);
        const remove = async () => {
          await call("delete_track_exercise", { ...one, expectedRevision: revision });
        };
        expect(await duringRun(remove, {})).toContainEqual(discarded);
        expect(await proof()).toEqual({ verified: 0, failed: 0, unverified: 0 });
      },
      25000,
    );

    test("an old Step finishing after an Exercise edit cannot evict new-version evidence", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("A", "B"),
      });
      const target = { exerciseId: saved.id, stepId: "s0" };
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      fake.beforeReply = () => (fake.requests.length === 1 ? gate : Promise.resolve());
      const slow = call("validate_exercise", target);
      try {
        await vi.waitFor(() => expect(fake.requests).toHaveLength(1), { timeout: 5000 });
        await call("update_track_exercise", {
          exerciseId: saved.id,
          body: predictionBody("C", "D"),
        });
        await call("validate_exercise", target);
        const cp = async () =>
          (
            await environment().db.$client.query(
              "select step_key,content_hash from exercise_step_checkpoints where owner_id=$1 and exercise_id=$2",
              [author.user.id, saved.id],
            )
          ).rows;
        const fresh = await cp();
        expect(fresh).toHaveLength(1);
        release();
        await slow;
        expect(await cp()).toEqual(fresh);
        await call("validate_exercise", { exerciseId: saved.id });
        expect(fake.requests.map((r) => r.files[0]?.content)).toEqual(
          ["A", "C", "D"].map((x) => "console.log(" + JSON.stringify(x) + ")"),
        );
        expect(await cp()).toEqual([]);
      } finally {
        release();
        await slow;
      }
    }, 20000);

    test("Track verification recovers stale jobs and ignores checkpoints for a new hash or fresh check", async () => {
      const { call, fake, ref, id, author } = await runnerFixture();
      const pool = environment().db.$client;
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: predictionBody("A", "B"),
      });
      const target = { exerciseId: saved.id };
      const one = () => call("validate_exercise", { ...target, stepId: "s0" });
      const checkpoints = () =>
        pool.query(
          "select step_key,content_hash from exercise_step_checkpoints where owner_id=$1 and exercise_id=$2",
          [author.user.id, saved.id],
        );
      await one();
      const old = (await checkpoints()).rows[0];
      await one();
      expect((await checkpoints()).rows).toEqual([old]);
      await call("update_track_exercise", { ...target, body: predictionBody("C", "D") });
      await call("validate_exercise", target);
      expect((await checkpoints()).rowCount).toBe(0);
      await one();
      await call("validate_exercise", { ...target, recheck: true });
      expect(fake.requests.map((r) => r.files[0]?.content)).toEqual(
        ["A", "A", "C", "D", "C", "C", "D"].map((x) => "console.log(" + JSON.stringify(x) + ")"),
      );
      await one();
      await call("delete_track_exercise", target);
      expect((await checkpoints()).rowCount).toBe(0);
      for (const status of ["queued", "running"]) {
        const {
          rows: [stale],
        } = await pool.query(
          "insert into track_verification_jobs(owner_id,track_id,status,created_at,heartbeat_at) values ($1,$2,$3,now()-interval '10 minutes',case when $3='running' then now()-interval '10 minutes' end) returning id",
          [author.user.id, ref.trackId, status],
        );
        await expect(
          pool.query(
            "insert into track_verification_jobs(owner_id,track_id,status) values($1,$2,'queued')",
            [author.user.id, ref.trackId],
          ),
        ).rejects.toMatchObject({ code: "23505" });
        const legacy = await call("get_track_verification", { jobId: stale.id });
        expect(legacy).toMatchObject({
          status: "failed",
          error: "server_restarted",
          finishedAt: expect.any(String),
          waiting: null,
        });
        expect(legacy.summary).not.toHaveProperty("waits");
      }
      const fresh = await call("start_track_verification", ref);
      expect(fresh.deduplicated).toBe(false);
      await vi.waitFor(
        async () =>
          expect((await call("get_track_verification", { jobId: fresh.jobId })).status).toBe(
            "completed",
          ),
        { timeout: 5000 },
      );
    }, 20000);

    test("check_track and validate_exercise accept a saved prediction without examples", async () => {
      const { fake, call, id, ref, author } = await runnerFixture();
      await author.seedBlocks(id, [{ type: "theory", markdown: "Observe the output." }]);
      const { id: _id, runtime: _runtime, command: _command, ...shared } = exerciseV2;
      const body = {
        ...shared,
        statement: { ...shared.statement, examples: [] },
        steps: [predictionStep],
      };
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      const report = await call("check_track", ref);
      expect(report.ok).toBe(true);
      expect(report.issues).not.toContainEqual(
        expect.objectContaining({ code: "exercise_without_examples" }),
      );
      expect(fake.requests).toHaveLength(0);
      fake.result.stdout = "OK\n";
      expect((await call("validate_exercise", { exerciseId: saved.id })).findings).toEqual([]);
      expect(fake.requests).toMatchObject([{ command: "run", stdin: "" }]);
    }, 15000);

    const keyedSteps = [
      {
        id: "recall",
        kind: "answer",
        mode: "text",
        instructions: "Name the stop.",
        acceptedAnswers: ["private-station-key"],
        hints: [],
        explanation: "Check the map.",
      },
      {
        id: "route",
        kind: "order",
        instructions: "Order the stops.",
        hints: [],
        explanation: "Follow the route.",
        items: ["private-z", "private-a", "private-m"].map((id) => ({ id, text: id })),
      },
    ];

    test("validate_exercise checks a prediction with answer and order Steps without applying examples or exposing keys", async () => {
      const { fake, call } = await runnerFixture();
      const mixed = predictionBody("OK");
      fake.result.stdout = "OK\n";
      for (const examples of [[], [{ input: "ignored", output: "not the prediction" }]]) {
        const before = fake.requests.length;
        const result = await call("validate_exercise", {
          exercise: {
            ...mixed,
            steps: [...mixed.steps, ...keyedSteps],
            statement: { ...mixed.statement, examples },
          },
        });
        expect(result.findings).toEqual([]);
        expect(JSON.stringify(result)).not.toMatch(/acceptedAnswers|correctOrder|private-/);
        expect(fake.requests.slice(before)).toMatchObject([
          {
            command: "run",
            stdin: "",
            files: [{ path: "show.mjs", content: 'console.log("OK")' }],
          },
        ]);
      }
    }, 15000);

    test("validate_exercise with stepId runs examples only on the selected write or fix Step", async () => {
      const { fake, call, ref, id } = await runnerFixture();
      const edits = (["write", "fix"] as const).map((kind) => {
        const step = structuredClone(exerciseV2.steps[0]!);
        step.files[2]!.path = "main.js";
        step.files[1]!.content = `console.log("${kind}")`;
        return { ...step, kind, id: kind };
      });
      const exercise = {
        ...exerciseV2,
        steps: [predictionStep, ...keyedSteps, ...edits],
        statement: {
          ...exerciseV2.statement,
          examples: [{ input: "sample stdin", output: "expected" }],
        },
      };
      const { id: _id, ...body } = exercise;
      const saved = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: { ...body, steps: edits },
      });
      for (const source of [{ exercise }, { exerciseId: saved.id }])
        for (const step of edits) {
          const before = fake.requests.length;
          fake.replies.push(
            checkReport("positive"),
            checkReport(),
            checkReport("private-id"),
            checkReport("private-id"),
            { stdout: "other" },
          );
          const result = await call("validate_exercise", { ...source, stepId: step.id });
          expect(result.findings).toContainEqual(
            expect.objectContaining({
              code: "exercise_example_mismatch",
              stepId: step.id,
              patchPath: "statement.examples[0].output",
            }),
          );
          expect(fake.requests.slice(before)).toMatchObject([
            { command: "test" },
            { command: "test" },
            { command: "test" },
            { command: "test" },
            {
              command: "run",
              stdin: "sample stdin",
              files: [{ path: "main.js", content: step.files[1]!.content }, { path: "fixture.js" }],
            },
          ]);
        }
      const beforeFull = fake.requests.length;
      const full = await call("validate_exercise", { exerciseId: saved.id });
      expect(fake.requests.length).toBe(beforeFull);
      expect(full.findings).toContainEqual(
        expect.objectContaining({
          code: "exercise_not_verified",
          reason: "ambiguous_example",
          patchPath: "statement.examples[0].output",
        }),
      );
      expect(
        full.findings.filter((f: { code: string }) => f.code === "exercise_example_mismatch"),
      ).toEqual([]);
      fake.result.stdout = "OK\n";
      for (const step of [predictionStep, ...keyedSteps]) {
        const before = fake.requests.length;
        const result = await call("validate_exercise", { exercise, stepId: step.id });
        expect(result.findings).toEqual([]);
        expect(fake.requests.slice(before)).toMatchObject(
          step.kind === "predict"
            ? [{ command: "run", stdin: "", files: [{ path: "show.mjs" }] }]
            : [],
        );
      }
    }, 15000);

    test("validate_exercise checks both predictions in one run and ignores even mismatched examples", async () => {
      const { fake, call } = await runnerFixture();
      const exercise = {
        ...exerciseV2,
        ...predictionStep,
        statement: {
          ...exerciseV2.statement,
          examples: [
            { input: "", output: "wrong" },
            { input: "ignored", output: "wrong" },
          ],
        },
        runtime: undefined,
        command: undefined,
        steps: undefined,
      };
      fake.result.stdout = "";
      expect((await call("validate_exercise", { exercise })).findings).toMatchObject([
        { code: "exercise_starter_passes_all_checks", patchPath: "files[0].content" },
        { code: "exercise_solution_fails_checks", patchPath: "files[1].content" },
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
      expect(fake.requests).toHaveLength(2);
    }, 15000);

    test("validate_exercise checks a mixed Statement against the write solution, not the prediction", async () => {
      const { fake, call } = await runnerFixture();
      const write = { ...structuredClone(exerciseV2.steps[0]!), kind: "write" };
      write.files[2]!.path = "main.js";
      write.files[1]!.content = 'console.log(+require("node:fs").readFileSync(0, "utf8") + 1)';
      const exercise = {
        ...exerciseV2,
        steps: [predictionStep, write],
        statement: { ...exerciseV2.statement, examples: [{ input: "2", output: "OK\n" }] },
      };
      fake.replies.push(
        { stdout: "OK\n" },
        checkReport("positive"),
        checkReport(),
        checkReport("private-id"),
        checkReport("private-id"),
        { stdout: "3\n" },
      );
      expect((await call("validate_exercise", { exercise })).findings).toMatchObject([
        { code: "exercise_too_few_checks", stepId: write.id },
        {
          code: "exercise_example_mismatch",
          stepId: write.id,
          patchPath: "statement.examples[0].output",
        },
      ]);
      expect(fake.requests).toMatchObject([
        { command: "run", stdin: "", files: [{ path: "show.mjs" }] },
        { command: "test" },
        { command: "test" },
        { command: "test" },
        { command: "test" },
        {
          command: "run",
          stdin: "2",
          files: [{ path: "main.js", content: write.files[1]!.content }, { path: "fixture.js" }],
        },
      ]);
      fake.result.stdout = "OK\n";
      const args = {
        exercise: { ...exercise, statement: { ...exercise.statement, examples: [] } },
        stepId: predictionStep.id,
      };
      expect((await call("validate_exercise", args)).findings).toEqual([]);
    }, 15000);

    test("validate_exercise caps runs across Steps and stops after a Runner rate limit", async () => {
      const { fake, call } = await runnerFixture();
      const steps = Array.from({ length: 6 }, (_, i) => ({ ...exerciseV2.steps[0]!, id: "s" + i }));
      const exercise = { ...exerciseV2, steps };
      for (let i = 0; i < 5; i++)
        fake.replies.push(checkReport("positive"), checkReport(), checkReport("private-id"));
      const result = await call("validate_exercise", { exercise });
      expect(result.findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            stepId: "s3",
            status: "not_verified",
            target: "solution",
            reason: "run_limit",
          }),
          expect.objectContaining({
            stepId: "s5",
            status: "not_verified",
            target: "starter",
            reason: "run_limit",
          }),
          expect.objectContaining({
            stepId: "s5",
            status: "not_verified",
            target: "solution",
            reason: "run_limit",
          }),
          expect.objectContaining({
            status: "not_verified",
            target: "example",
            reason: "ambiguous_example",
          }),
        ]),
      );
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

    test("validate_exercise reports weak hidden Checks and caches a weak Exercise as failed", async () => {
      const { fake, call, ref, id } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const covered = {
        ...steps[0]!,
        kind: "write" as const,
        checks: [
          ...steps[0]!.checks,
          {
            id: "zero",
            title: "Keeps zero",
            visibility: "hidden" as const,
            onFail: "Keep zero.",
          },
        ],
        files: [
          ...steps[0]!.files,
          {
            path: "zero-case.js",
            role: "hiddenTest" as const,
            content: "test('zero', () => assert.equal(inc(0), 1))",
          },
        ],
      };
      const tests: [string, string][] = [
        ["inc.test.js", "positive"],
        ["private-case.js", "private-id"],
        ["zero-case.js", "zero"],
      ];
      const report = (...failures: string[]) => runnerReport(tests, failures);
      const weakEmpty = {
        ...shared,
        ...covered,
        statement: { ...shared.statement, examples: [] },
      };
      fake.replies.push(report("positive", "private-id", "zero"), report(), report());
      expect((await call("validate_exercise", { exercise: weakEmpty })).findings).toContainEqual(
        expect.objectContaining({
          code: "exercise_weak_checks",
          probe: "empty",
          patchPath: "checks",
        }),
      );

      const stubbed = {
        ...weakEmpty,
        files: covered.files.map((file) =>
          file.role === "starter" ? { ...file, path: "main.js" } : file,
        ),
        statement: { ...shared.statement, examples: [{ input: "2\n", output: "3\n" }] },
      };
      fake.replies.push(
        report("positive", "private-id", "zero"),
        report(),
        report("positive", "private-id", "zero"),
        report(),
        { stdout: "3\n" },
      );
      expect((await call("validate_exercise", { exercise: stubbed })).findings).toContainEqual(
        expect.objectContaining({
          code: "exercise_weak_checks",
          probe: "first_example",
          patchPath: "checks",
        }),
      );

      fake.replies.push(
        report("positive", "private-id", "zero"),
        report(),
        report("positive", "private-id", "zero"),
      );
      expect(
        (await call("validate_exercise", { exercise: weakEmpty })).findings.filter(
          (finding: { code?: string }) => finding.code === "exercise_weak_checks",
        ),
      ).toEqual([]);

      const { id: _id, ...body } = weakEmpty;
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      fake.replies.push(report("positive", "private-id", "zero"), report(), report());
      await call("validate_exercise", { exerciseId: saved.id });
      const cached = await call("validate_exercise", ref);
      expect(cached.summary).toMatchObject({ cached: 1, failed: 1 });
      expect(cached.exercises[0]).toMatchObject({
        exerciseId: saved.id,
        status: "failed",
        cached: true,
        findings: expect.arrayContaining([
          expect.objectContaining({ code: "exercise_weak_checks", probe: "empty" }),
        ]),
        probes: expect.arrayContaining([
          expect.objectContaining({ kind: "empty", status: "accepted" }),
        ]),
      });
    }, 15000);

    test("validate_exercise reports rejected, accepted, skipped and inconclusive probes", async () => {
      const { fake, call, ref, id } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const covered = {
        ...steps[0]!,
        kind: "write" as const,
        checks: [
          ...steps[0]!.checks,
          {
            id: "zero",
            title: "Keeps zero",
            visibility: "hidden" as const,
            onFail: "Keep zero.",
          },
        ],
        files: [
          ...steps[0]!.files,
          {
            path: "zero-case.js",
            role: "hiddenTest" as const,
            content: "test('zero', () => assert.equal(inc(0), 1))",
          },
        ],
      };
      const tests: [string, string][] = [
        ["inc.test.js", "positive"],
        ["private-case.js", "private-id"],
        ["zero-case.js", "zero"],
      ];
      const report = (...failures: string[]) => runnerReport(tests, failures);
      const hidden = {
        ...shared,
        ...covered,
        statement: { ...shared.statement, examples: [] },
      };

      fake.replies.push(
        report("positive", "private-id", "zero"),
        report(),
        report("positive", "private-id", "zero"),
      );
      expect((await call("validate_exercise", { exercise: hidden })).probes).toEqual([
        { kind: "empty", status: "rejected" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);

      fake.replies.push(report("positive", "private-id", "zero"), report(), report());
      const accepted = await call("validate_exercise", { exercise: hidden });
      expect(accepted.probes).toEqual([
        { kind: "empty", status: "accepted" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);
      expect(accepted.findings).toContainEqual(
        expect.objectContaining({ code: "exercise_weak_checks", probe: "empty" }),
      );

      const visibleOnly = {
        ...hidden,
        checks: covered.checks.filter((check) => check.visibility === "visible"),
        files: covered.files.filter((file) => file.role !== "hiddenTest"),
      };
      fake.replies.push(
        runnerReport([["inc.test.js", "positive"]], ["positive"]),
        runnerReport([["inc.test.js", "positive"]]),
      );
      expect((await call("validate_exercise", { exercise: visibleOnly })).probes).toEqual([
        { kind: "empty", status: "skipped", reason: "no hidden checks" },
        { kind: "first-example", status: "skipped", reason: "no hidden checks" },
      ]);

      fake.replies.push(
        report("positive", "private-id", "zero"),
        report("positive", "private-id", "zero"),
      );
      expect((await call("validate_exercise", { exercise: hidden })).probes).toEqual([
        { kind: "empty", status: "skipped", reason: "solution failed" },
        { kind: "first-example", status: "skipped", reason: "solution failed" },
      ]);

      const emptyFix = {
        ...hidden,
        kind: "fix" as const,
        files: covered.files.map((file) =>
          file.role === "starter" ? { ...file, content: "" } : file,
        ),
      };
      fake.replies.push(report("positive", "private-id", "zero"), report());
      expect((await call("validate_exercise", { exercise: emptyFix })).probes).toEqual([
        { kind: "empty", status: "skipped", reason: "fix task with empty starter" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);

      fake.replies.push(report("positive", "private-id", "zero"), report(), {
        status: "timeout",
        stdout: "",
        exitCode: null,
      });
      const timedOut = await call("validate_exercise", { exercise: hidden });
      expect(
        timedOut.findings.filter(
          (finding: { code?: string }) => finding.code === "exercise_weak_checks",
        ),
      ).toEqual([]);
      expect(
        timedOut.findings.some(
          (finding: { code?: string }) => finding.code === "exercise_not_verified",
        ),
      ).toBe(false);
      expect(timedOut.probes).toEqual([
        { kind: "empty", status: "inconclusive", reason: "timeout" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);

      const { id: _id, ...body } = hidden;
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      fake.replies.push(report("positive", "private-id", "zero"), report(), {
        status: "timeout",
        stdout: "",
        exitCode: null,
      });
      const first = await call("validate_exercise", { exerciseId: saved.id });
      expect(first.probes).toEqual([
        { kind: "empty", status: "inconclusive", reason: "timeout" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);
      const cached = await call("validate_exercise", ref);
      expect(cached.summary).toMatchObject({
        cached: 1,
        failed: 1,
        probes: { rejected: 0, accepted: 0, skipped: 1, inconclusive: 1 },
      });
      expect(cached.exercises).toContainEqual(
        expect.objectContaining({
          exerciseId: saved.id,
          status: "failed",
          cached: true,
          probes: first.probes,
        }),
      );

      fake.statusAt.set(fake.requests.length + 3, 502);
      const runnerErrorBody = { ...body, introduction: "Practice addition again." };
      const errored = await call("create_track_exercise", {
        ...ref,
        body: runnerErrorBody,
        unlockedBy: [id],
      });
      fake.replies.push(report("positive", "private-id", "zero"), report());
      const unavailable = await call("validate_exercise", { exerciseId: errored.id });
      expect(unavailable.probes).toContainEqual({
        kind: "empty",
        status: "inconclusive",
        reason: "runner_unavailable",
      });
      expect(
        unavailable.findings.some(
          (finding: { code?: string }) => finding.code === "exercise_not_verified",
        ),
      ).toBe(false);
    }, 20000);

    test("validate_exercise replays cached probes and re-runs a stale validator hash", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const covered = {
        ...steps[0]!,
        kind: "write" as const,
        checks: [
          ...steps[0]!.checks,
          {
            id: "zero",
            title: "Keeps zero",
            visibility: "hidden" as const,
            onFail: "Keep zero.",
          },
        ],
        files: [
          ...steps[0]!.files,
          {
            path: "zero-case.js",
            role: "hiddenTest" as const,
            content: "test('zero', () => assert.equal(inc(0), 1))",
          },
        ],
      };
      const tests: [string, string][] = [
        ["inc.test.js", "positive"],
        ["private-case.js", "private-id"],
        ["zero-case.js", "zero"],
      ];
      const report = (...failures: string[]) => runnerReport(tests, failures);
      const { id: _id, ...body } = {
        ...shared,
        ...covered,
        statement: { ...shared.statement, examples: [] },
      };
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      fake.replies.push(
        report("positive", "private-id", "zero"),
        report(),
        report("positive", "private-id", "zero"),
      );
      const single = await call("validate_exercise", { exerciseId: saved.id });
      expect(single.probes).toEqual([
        { kind: "empty", status: "rejected" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);
      const ran = fake.requests.length;
      const cached = await call("validate_exercise", ref);
      expect(fake.requests).toHaveLength(ran);
      expect(cached.summary).toMatchObject({
        cached: 1,
        failed: 1,
        probes: { rejected: 1, accepted: 0, skipped: 1, inconclusive: 0 },
      });
      expect(cached.exercises).toContainEqual(
        expect.objectContaining({
          exerciseId: saved.id,
          status: "failed",
          cached: true,
          probes: single.probes,
        }),
      );

      const owner = forUser(environment().db, author.user.id);
      const staleHash = "0".repeat(64);
      await environment().db.$client.query(
        "update runner_verifications set content_hash=$1, status='passed', details=$2 where owner_id=$3 and exercise_id=$4",
        [
          staleHash,
          JSON.stringify({ findings: [], probes: single.probes }),
          author.user.id,
          saved.id,
        ],
      );
      expect((await owner.verifications.exercises(ref.trackId)).get(saved.id)?.contentHash).toBe(
        staleHash,
      );
      fake.replies.push(
        report("positive", "private-id", "zero"),
        report(),
        report("positive", "private-id", "zero"),
      );
      const rerun = await call("validate_exercise", ref);
      expect(rerun.summary).toMatchObject({ cached: 0, failed: 1 });
      expect(fake.requests.length).toBe(ran + 3);

      fake.replies.push(report("positive", "private-id", "zero"), report(), report());
      const weak = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body: { ...body, introduction: "Practice addition with a weak check." },
      });
      await call("validate_exercise", { exerciseId: weak.id });
      const failedReplay = await call("validate_exercise", ref);
      expect(failedReplay.exercises).toContainEqual(
        expect.objectContaining({
          exerciseId: weak.id,
          status: "failed",
          cached: true,
          probes: [
            { kind: "empty", status: "accepted" },
            { kind: "first-example", status: "skipped", reason: "no first example stub" },
          ],
        }),
      );
    }, 20000);

    test("validate_exercise classifies Hidden Test import failures without masking a weak suite", async () => {
      const { fake, call } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const covered = {
        ...steps[0]!,
        kind: "write" as const,
        checks: [
          ...steps[0]!.checks,
          {
            id: "zero",
            title: "Keeps zero",
            visibility: "hidden" as const,
            onFail: "Keep zero.",
          },
        ],
        files: [
          ...steps[0]!.files,
          {
            path: "zero-case.js",
            role: "hiddenTest" as const,
            content: "import { inc } from './inc.js'; test('zero', () => assert.equal(inc(0), 1))",
          },
        ],
      };
      const tests: [string, string][] = [
        ["inc.test.js", "positive"],
        ["private-case.js", "private-id"],
        ["zero-case.js", "zero"],
      ];
      const report = (...failures: string[]) => runnerReport(tests, failures);
      const hidden = {
        ...shared,
        ...covered,
        statement: { ...shared.statement, examples: [] },
      };
      const importFail = (file: string, message: string) => ({
        stdout: JSON.stringify({
          file,
          type: "test:fail",
          data: { name: file, assertion: false, message },
        }),
        exitCode: 1,
      });
      const hiddenPass = runnerReport(
        [
          ["private-case.js", "private-id"],
          ["zero-case.js", "zero"],
        ],
        [],
      );

      fake.replies.push(report("positive", "private-id", "zero"), report(), {
        stdout: [
          importFail(
            "inc.test.js",
            "The requested module './main.mjs' does not provide an export named 'inc'",
          ).stdout,
          hiddenPass.stdout,
        ].join("\n"),
        exitCode: 1,
      });
      const masked = await call("validate_exercise", { exercise: hidden });
      expect(masked.probes).toEqual([
        { kind: "empty", status: "accepted" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);
      expect(masked.findings).toContainEqual(
        expect.objectContaining({ code: "exercise_weak_checks", probe: "empty" }),
      );

      fake.replies.push(
        report("positive", "private-id", "zero"),
        report(),
        importFail("private-case.js", "does not provide an export named 'inc'"),
      );
      expect((await call("validate_exercise", { exercise: hidden })).probes).toEqual([
        { kind: "empty", status: "rejected" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);

      const pythonTests: [string, string][] = [
        ["test_inc.py", "test_positive"],
        ["test_private.py", "test_private"],
        ["test_zero.py", "test_zero"],
      ];
      const pythonReport = (...failures: string[]) => runnerReport(pythonTests, failures);
      const python = {
        ...hidden,
        runtime: "python-3.15" as const,
        files: [
          { path: "main.py", role: "starter" as const, content: "def inc(n):\n    return n\n" },
          {
            path: "solution.py",
            role: "solution" as const,
            content: "def inc(n):\n    return n + 1\n",
          },
          {
            path: "test_inc.py",
            role: "test" as const,
            content:
              "import unittest\nfrom main import inc\nclass Inc(unittest.TestCase):\n    def test_positive(self):\n        self.assertEqual(inc(2), 3)\n",
          },
          {
            path: "test_private.py",
            role: "hiddenTest" as const,
            content:
              "import unittest\nfrom main import inc\nclass Hidden(unittest.TestCase):\n    def test_private(self):\n        self.assertEqual(inc(-23), -22)\n",
          },
          {
            path: "test_zero.py",
            role: "hiddenTest" as const,
            content:
              "import unittest\nfrom main import inc\nclass Zero(unittest.TestCase):\n    def test_zero(self):\n        self.assertEqual(inc(0), 1)\n",
          },
        ],
        checks: [
          {
            id: "test_private",
            title: "private-title",
            visibility: "hidden" as const,
            onFail: "private-failure",
          },
          {
            id: "test_positive",
            title: "Increments two",
            visibility: "visible" as const,
            onFail: "private-visible-failure",
          },
          {
            id: "test_zero",
            title: "Keeps zero",
            visibility: "hidden" as const,
            onFail: "Keep zero.",
          },
        ],
      };
      fake.replies.push(
        pythonReport("test_positive", "test_private", "test_zero"),
        pythonReport(),
        {
          stdout: "",
          stderr: "ImportError: cannot import name 'inc' from 'main'",
          exitCode: 1,
        },
      );
      expect((await call("validate_exercise", { exercise: python })).probes).toEqual([
        { kind: "empty", status: "rejected" },
        { kind: "first-example", status: "skipped", reason: "no first example stub" },
      ]);

      for (const change of [
        { status: "timeout" as const, stdout: "", exitCode: null },
        { signal: "SIGKILL", stdout: "", exitCode: null },
        { stdoutTruncated: true },
        { stderrTruncated: true },
      ]) {
        fake.replies.push(report("positive", "private-id", "zero"), report(), change);
        expect((await call("validate_exercise", { exercise: hidden })).probes).toContainEqual({
          kind: "empty",
          status: "inconclusive",
          reason: "status" in change ? "timeout" : "incomplete_report",
        });
      }
    }, 20000);

    test("batch validate_exercise lists inconclusive probes and the scorecard keeps them unverified", async () => {
      const { fake, call, ref, id, author } = await runnerFixture();
      const { steps, ...shared } = structuredClone(exerciseV2);
      const covered = {
        ...steps[0]!,
        kind: "write" as const,
        checks: [
          ...steps[0]!.checks,
          {
            id: "zero",
            title: "Keeps zero",
            visibility: "hidden" as const,
            onFail: "Keep zero.",
          },
        ],
        files: [
          ...steps[0]!.files.map((file) =>
            file.role === "starter" ? { ...file, path: "main.js" } : file,
          ),
          {
            path: "zero-case.js",
            role: "hiddenTest" as const,
            content: "test('zero', () => assert.equal(inc(0), 1))",
          },
        ],
      };
      const tests: [string, string][] = [
        ["inc.test.js", "positive"],
        ["private-case.js", "private-id"],
        ["zero-case.js", "zero"],
      ];
      const report = (...failures: string[]) => runnerReport(tests, failures);
      const { id: _id, ...body } = {
        ...shared,
        ...covered,
        statement: { ...shared.statement, examples: [{ input: "2\n", output: "3\n" }] },
      };
      const saved = await call("create_track_exercise", { ...ref, body, unlockedBy: [id] });
      fake.replies.push(
        report("positive", "private-id", "zero"),
        report(),
        { status: "timeout", stdout: "", exitCode: null },
        report("positive", "private-id", "zero"),
        { stdout: "3\n" },
      );
      const fresh = await call("validate_exercise", ref);
      expect(fresh.summary.probes.inconclusive).toBeGreaterThan(0);
      expect(fresh.exercises).toContainEqual(
        expect.objectContaining({
          exerciseId: saved.id,
          position: 0,
          findings: [],
          probes: expect.arrayContaining([
            expect.objectContaining({ kind: "empty", status: "inconclusive" }),
          ]),
        }),
      );
      const cached = await call("validate_exercise", ref);
      expect(cached.summary).toMatchObject({
        cached: 1,
        probes: { inconclusive: 1 },
      });
      expect(cached.exercises).toContainEqual(
        expect.objectContaining({
          exerciseId: saved.id,
          position: 0,
          cached: true,
          findings: [],
          probes: expect.arrayContaining([
            expect.objectContaining({ kind: "empty", status: "inconclusive" }),
          ]),
        }),
      );
      const data = forUser(environment().db, author.user.id).verifications;
      expect((await data.summary(ref.trackId))?.trackExercises).toEqual({
        verified: 0,
        failed: 0,
        unverified: 1,
      });
      const score = await call("get_track_scorecard", ref);
      expect(score.overallScore).toBeLessThanOrEqual(89);
      expect(score.tier).not.toBe("flagship");
      expect(score.blockers).toContainEqual(
        expect.objectContaining({ code: "execution_incomplete", cap: 89 }),
      );
      expect(score.nextActions).toContainEqual(
        expect.objectContaining({
          suggestedTool: "validate_exercise",
          targetId: saved.id,
        }),
      );
    }, 20000);

    test("only the author reading original Blocks receives Expected Output", async () => {
      const { db } = environment();
      const author = await connect();
      const learner = await connect();
      const data = forUser(db, author.user.id);
      const track = await data.createTrack({
        title: "Output",
        slug: fixtureIdentity("output"),
        language: "en",
        availableLanguages: ["en", "ru"],
      });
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
        outputChecks: {
          verified: 0,
          matched: 0,
          mismatched: 0,
          notVerified: 0,
          pending: 1,
          reason: "runner_unavailable",
          nextCursor: expect.any(String),
        },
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
      expect(original.results).toMatchObject([
        { outputCheck: { status: "not_verified", reason: "runner_unavailable" } },
      ]);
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
      reads.push(await author.call("get_track_content", { ...ref, language: "ru" }));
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
      const lessonId = (await owner.getTrackExercise(block.exerciseId))!.unlockedBy[0]!;
      await finishOnboarding(learner.user.id);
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
      await author.seedBlocks(lessonId, [quiz]);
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
        trackExercises: { solved: 1, total: 1, solvedWithHelp: 0 },
        dueReviews: [{ title: "Output" }],
        nextStep: { kind: "review", topicId: report.dueReviews[0].topicId },
      });
      expect(await author.call(name, { track: track.id })).toMatchObject({
        perTrack: [{ readCount: 0 }],
        quizMistakes: [],
        dueReviews: [],
        trackExercises: { solved: 0, total: 1, solvedWithHelp: 0 },
      });
      await reader.recordQuizAttempt(lessonId, "count", [{ choice: 1 }, { choice: 0 }], "ui");
      expect((await summary()).quizMistakes).toEqual([]);
      await reader.recordQuizAttempt(lessonId, "count", [{ choice: 0 }, { choice: 1 }], "ui");
      await owner.updateLesson(lessonId, {
        blocks: [
          {
            ...quiz,
            questions: [{ ...quiz.questions[0], prompt: "How many values?" }, quiz.questions[1]],
          },
        ],
      });
      const changed = await summary();
      expect(changed.quizMistakes).toEqual([]);
      expect(changed.trackExercises.solved).toBe(1);
      await reader.leaveTrack(track.id);
      for (const key of [track.slug, track.id, randomUUID()])
        expect(await learner.call(name, { track: key }, true)).toEqual({ error: "Not found" });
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

    test("installable skills name available MCP Tools, Track check issues and scorecard blockers", async () => {
      const { client } = await connect();
      const tools = (await client.listTools()).tools.map((tool) => tool.name);
      const names = [
        ...tools,
        ...trackCheckIssueCodes,
        ...Object.keys(SCORECARD_CAPS),
        "exercise_starter_passes_all_checks",
        "exercise_solution_fails_checks",
        "exercise_example_mismatch",
        "exercise_weak_checks",
        "exercise_not_verified",
        "incomplete_report",
        "runner_rate_limited",
        "runner_busy",
        "runner_unavailable",
        "obstacle_limited" satisfies BoardCompactResult["status"],
        ...ExerciseAssessmentMethod.options,
        ...ProbeChallenge.shape.isolation.options,
        ...EvidenceEntry.options.map(({ shape }) => shape.operation.value),
        ...EvidenceJudgment.options.flatMap(({ shape: { kind } }) =>
          "options" in kind ? kind.options : [kind.value],
        ),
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
        if (
          [
            "startodel-build-track",
            "startodel-build-track-from-repo",
            "startodel-rebuild-track",
            "startodel-content-audit",
          ].includes(folder)
        ) {
          expect(skill).toContain("](references/teaching-review.md)");
          expect(skill).toContain("teaching.core");
          const reference = await readFile(
            join(skills, folder, "references/teaching-review.md"),
            "utf8",
          );
          expect(reference).toBe(sections.find((s) => s.id === "references/teaching-review")!.body);
          expect(reference).toContain("flagship_needs_teaching_recheck");
          const standard = await readFile(
            join(skills, folder, "references/flagship-standard.md"),
            "utf8",
          );
          // Installed references link to sibling files. MCP serves the same
          // passage with a resource URI.
          expect(await readdir(join(skills, folder, "references"))).toContain("lesson-design.md");
          expect(
            standard.replace(
              "](lesson-design.md)",
              "](startodel://guide/references/lesson-design)",
            ),
          ).toBe(sections.find((s) => s.id === "references/flagship-standard")!.body);
          expect(standard).toContain("teaching.flagshipHeld");
          for (const name of reference.match(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g) ?? [])
            expect(names, folder).toContain(name);
        }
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
        ["rebuild-track", "rebuild-track", "chapter"],
        ["boards", "boards", "chapter"],
        ["board-operations", "references/board-operations", "reference"],
        ["editorial-standard", "references/editorial-standard", "reference"],
        ["flagship-standard", "references/flagship-standard", "reference"],
        ["lesson-design", "references/lesson-design", "reference"],
        ["teaching-plan", "references/teaching-plan", "reference"],
        ["teaching-review", "references/teaching-review", "reference"],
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

    test("only learning guidance can seed missing ReviewItems for the same Owner", async () => {
      const { db, publicOrigin } = environment();
      const { user, call } = await connect();
      const track = await call("create_track", { title: "Practice" });
      await call("upsert_topics", { topics: [{ slug: "loops", title: "Loops" }] });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["loops"] });
      const lesson = await call("create_lesson", {
        topic: "loops",
        title: "Turns",
        blocks: [
          {
            id: "q",
            type: "quiz",
            questions: [
              { prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 },
            ],
          },
        ],
      });
      await call("mark_lesson_read", { lessonId: lesson.id });
      await db.$client.query("delete from review_items where user_id=$1", [user.id]);
      const reviews = async () =>
        (await db.$client.query("select * from review_items where user_id=$1", [user.id])).rows;
      const { boards, ...account } = forUser(db, user.id);
      const [token] = await account.mcpTokens.list();
      const credential = { kind: "token", id: token!.id } as const;
      const data = {
        ...account,
        userId: user.id,
        boards: boards.forCredential(credential),
        boardReviews: boards.reviewsForCredential(credential),
      };
      for (const capability of ["boards", "author"] as const) {
        const scoped = createToolServer(data, publicOrigin, undefined, undefined, [capability]);
        const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
        const client = new Client({ name: "internal", version: "1" });
        try {
          await scoped.connect(serverSide);
          await client.connect(clientSide);
          const guide = (args: object) =>
            client.callTool({ name: "get_guide", arguments: { ...args } });
          expect((await guide({ mode: "learn", track: track.id })).isError).toBe(true);
          expect(
            (await guide(capability === "author" ? { track: track.id } : {})).isError,
          ).toBeFalsy();
          await expect(client.callTool({ name: "get_progress", arguments: {} })).rejects.toThrow(
            /not found/,
          );
          expect(await reviews()).toHaveLength(0);
        } finally {
          await client.close();
          await scoped.close();
        }
      }
      const readBoardGuide = async () => {
        await call("read_guide", { name: "boards" });
        await call("list_boards");
      };
      await readBoardGuide();
      await call("get_guide", { mode: "author", phase: "edit", track: track.id });
      expect(await reviews()).toHaveLength(0);
      await call("get_guide", { track: track.id });
      const due = await reviews();
      expect(due).toHaveLength(1);
      await call("get_guide", { mode: "author", phase: "draft", track: track.id });
      await readBoardGuide();
      const board = await call("create_board", {
        title: "Callback order",
        requestId: randomUUID(),
      });
      await call("get_board", { boardId: board.boardId });
      expect(await reviews()).toEqual(due);
    });

    test.each(["2025-11-25", "2026-07-28"] as const)(
      "one %s connection can plan, draft, edit, review and publish a disposable Track",
      async (revision) => {
        const { client, call, user } = await connect(undefined, undefined, revision);
        expect(client.getNegotiatedProtocolVersion()).toBe(revision);
        const catalog = await client.listTools();
        expect(catalog.tools).toHaveLength(97);
        const guide = async (phase: string, track?: string) => {
          const result = await call("get_guide", { mode: "author", phase, track });
          expect(result).toMatchObject({
            phase,
            contractVersion: client.getServerVersion()!.version.split("+")[1],
            nextSteps: [{ id: phase }],
          });
          return result;
        };
        expect((await guide("plan")).nextSteps[0].tools).toContain("create_track");
        const audience = "Readers who can follow a callback.";
        const track = await call("create_track", {
          title: "Node.js timers",
          slug: "timers",
          audience,
        });
        const trackId = track.id;
        await call("upsert_topics", { topics: [{ slug: "wait", title: "Waiting for time" }] });
        await call("attach_topics_to_track", { trackId, slugs: ["wait"] });
        expect((await guide("draft", track.slug)).nextSteps[0].tools).toContain("create_lesson");
        expect(
          await call("check_teaching_plan", {
            trackId,
            priors: [{ key: "callback", audienceQuote: audience }],
            steps: [{ key: "eligible", needs: ["callback"] }],
          }),
        ).toMatchObject({ basis: "plan", findings: [] });
        const lesson = await call("create_lesson", {
          topic: "wait",
          title: "When a timer fires",
          blocks: [
            { id: "explain", type: "theory", markdown: "A deadline makes a callback eligible." },
          ],
        });
        const edit = await guide("edit", trackId);
        expect(edit.guideSections[0]).toEqual({
          id: "lessons-and-blocks",
          uri: "startodel://guide/lessons-and-blocks",
          heading: "Edit one Block",
        });
        const { id: name, heading } = edit.guideSections[0];
        const excerpt = await call("read_guide", { name, heading });
        expect(excerpt.body).toContain("update_lesson_block");
        expect(excerpt.body).not.toContain("## Edit several Blocks");
        const full = await call("read_guide", { name });
        expect(full.body).toContain(excerpt.body);
        expect(full.body).toContain("## Edit several Blocks");
        const { revision: expectedRevision } = await call("get_lesson", { id: lesson.id });
        const patch = {
          lessonId: lesson.id,
          blockId: "explain",
          expectedRevision,
          block: {
            type: "theory",
            markdown:
              "A deadline makes a callback eligible. If the current work continues past that deadline, the callback must still wait for it to return.",
          },
        };
        await call("update_lesson_block", { ...patch, dryRun: true });
        await call("update_lesson_block", patch);
        expect((await call("get_lesson", { id: lesson.id })).blocks[0].markdown).toBe(
          patch.block.markdown,
        );
        expect((await guide("check", trackId)).nextSteps[0].tools).toContain("check_track");
        expect((await call("check_track", { trackId })).ok).toBe(true);
        expect((await guide("review", trackId)).nextSteps[0].tools).toContain("get_track_audit");
        expect((await call("get_track_audit", { trackId })).inviteReady).toBe(false);
        expect((await guide("publish", trackId)).nextSteps[0].tools).toContain(
          "set_track_visibility",
        );
        const publish = { trackId, visibility: "public" };
        await call("set_track_visibility", publish, true);
        await environment().db.transaction((tx) => recordTermsAcceptance(tx, user.id, "publish"));
        expect(await call("set_track_visibility", publish)).toMatchObject({ visibility: "public" });
        expect(
          (await call("get_guide", { mode: "author", track: trackId })).authoring.emptyTopics,
        ).toBe(0);
        expect(await client.listTools()).toEqual(catalog);
      },
    );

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
        "check_teaching_plan",
        "check_track",
        "get_board",
        "get_board_review",
        "get_grill",
        "get_grill_candidates",
        "get_guide",
        "get_lesson",
        "get_lesson_review_view",
        "get_next_exercise_hint",
        "get_probe_evidence",
        "get_probe_packet",
        "get_probe_validity",
        "get_profile",
        "get_progress",
        "get_topic",
        "get_track",
        "get_track_analytics",
        "get_track_audit",
        "get_track_content",
        "get_track_exercise",
        "get_track_graph",
        "get_track_scorecard",
        "get_track_verification",
        "get_translation_status",
        "list_audit_runs",
        "list_boards",
        "list_due_reviews",
        "list_exercise_attempts",
        "list_flags",
        "list_grills",
        "list_invite_codes",
        "list_lessons",
        "list_topics",
        "list_track_exercises",
        "list_track_probes",
        "list_tracks",
        "read_guide",
        "read_track_exercise",
        "request_track_reset",
        "search_track_content",
        "validate_exercise",
      ]);
    });

    test("teaching review resumes matched controls, linked retests and independent practice across Topics", async () => {
      const { call } = await connect();
      await runTeachingReview(call);
    }, 30000);

    test("an author can use the worked progression and cold read through MCP", async () => {
      const { call, client } = await connect();
      expect(client.getInstructions()).toContain("one observable outcome");
      const { id: trackId } = await call("create_track", {
        title: "Check the club rules",
        audience: "Readers who can compare whole numbers and read a JavaScript log.",
      });
      const { guideSections } = await call("get_guide", { track: trackId, mode: "author" });
      expect(guideSections).toContainEqual(
        expect.objectContaining({
          id: "rules",
          body: expect.stringContaining("startodel://guide/rebuild-track"),
        }),
      );
      const { body } = await call("read_guide", { name: "lesson-design" });
      const [first, second, exercise] = [...body.matchAll(/^(`{3,})json\n([\s\S]*?)\n\1$/gm)].map(
        ([, , json]) => JSON.parse(json),
      );
      await call("upsert_topics", {
        topics: [
          {
            slug: "signs",
            title: "Read a sign",
            summary: "Two signs can differ on the exact birthday.",
            objectives: ["Identify the first age allowed", "Compare signs", "Justify a test age"],
          },
          {
            slug: "checks",
            title: "Check the rule",
            summary: "One symbol determines who gets in on the exact birthday.",
            objectives: ["Read each comparison", "Match it to a sign", "Diagnose a changed policy"],
          },
        ],
      });
      await call("add_edges", { edges: [{ from: "signs", to: "checks" }] });
      await call("attach_topics_to_track", { trackId, slugs: ["signs", "checks"] });
      const signs = await call("create_lesson", { topic: "signs", ...first });
      const draft = structuredClone(second);
      draft.blocks[1].markdown = "Use an inclusive comparison predicate.";
      draft.blocks.pop();
      const checks = await call("create_lesson", { topic: "checks", ...draft });
      const saved = await call("create_track_exercise", {
        trackId,
        body: exercise,
        unlockedBy: [signs.id, checks.id],
        relatedLessons: [checks.id],
      });
      const { body: standard } = await call("read_guide", { name: "flagship-standard" });
      const [weak, firstGrade, revised, summary] = [
        ...standard.matchAll(/^```json\n([\s\S]*?)\n```$/gm),
      ].map(([, json]) => JSON.parse(json));
      function grade(
        { id, revision, rubricHash }: { id: string; revision: number; rubricHash: string },
        rubric: object,
      ) {
        return { lessonId: id, revision, hash: rubricHash, rubric };
      }
      const { id: baseline } = await call("start_audit_run", { trackId });
      const before = (await call("get_track_content", { trackId })).topics[1].lessons[0];
      await call("record_lesson_rubrics", {
        runId: baseline,
        rubrics: [grade(before, weak.rubric)],
      });
      await call("finish_audit_run", { runId: baseline });
      const initial = await call("get_track_audit", { trackId });
      expect(initial.lessons[1].rubric).toMatchObject({
        ...weak.rubric,
        status: "current",
        weakAxes: ["clarity", "practice", "pacing", "style"],
      });
      const score = () => call("get_track_scorecard", { trackId });
      const baselineScore = await score();
      expect(baselineScore.blockers).toContainEqual(
        expect.objectContaining({ code: "flagship_needs_rubrics", cap: 94 }),
      );
      expect(baselineScore.editorial).toMatchObject({
        rubricScope: "original",
        lessonCounts: { current: 1, missing: 1, stale: 0, weak: 1 },
        trackStatus: "missing",
        issues: [
          { code: "lesson_rubric_missing", lessonId: signs.id, axis: "all" },
          { lessonId: checks.id, axis: "clarity", ...weak.rubric.findings.clarity },
          { lessonId: checks.id, axis: "practice" },
          { lessonId: checks.id, axis: "style" },
          { lessonId: checks.id, axis: "pacing" },
          { code: "track_rubric_missing", axis: "all" },
        ],
      });
      expect(baselineScore.nextActions).toHaveLength(Math.min(20, baselineScore.totalActionCount));
      const repair = {
        lessonId: checks.id,
        expectedRevision: before.revision,
        ops: [
          { op: "update", blockId: "equals", block: second.blocks[1] },
          { op: "insert", afterBlockId: "equals", block: second.blocks[2] },
        ],
      };
      await call("edit_lesson_blocks", { ...repair, dryRun: true });
      await call("edit_lesson_blocks", repair);
      expect((await call("get_track_audit", { trackId })).lessons[1].rubric.status).toBe("stale");
      const target = { exerciseId: saved.id };
      const task = await call("get_track_exercise", target);
      expect(task).toMatchObject({
        body: { kind: "explain" },
        unlockedBy: [signs.id, checks.id],
        relatedLessons: [checks.id],
      });
      expect((await call("validate_exercise", target)).findings).toEqual([]);
      const { issues, lessonStructure } = await call("check_track", { trackId });
      expect(lessonStructure).toMatchObject({
        lessons: 2,
        distinctSequences: 2,
        blockCounts: { comparison: 1, quiz: 1 },
        runnableModes: { "run-only": 1, "predict-output": 0 },
      });
      expect(issues).toContainEqual(
        expect.objectContaining({ code: "topic_without_quiz", slugs: ["checks"] }),
      );
      expect(issues).not.toContainEqual(
        expect.objectContaining({ code: "predict_output_without_prediction" }),
      );
      const cold = await call("get_track_content", { trackId, exclude: ["solutions"] });
      const question = cold.topics[0].lessons[0].blocks[2].questions[0];
      expect(question.options).toHaveLength(3);
      expect(question).not.toHaveProperty("correctIndex");
      expect(question).not.toHaveProperty("explanation");
      expect(question.options[0]).not.toHaveProperty("feedback");
      const lesson = cold.topics[1].lessons[0];
      expect(lesson.id).toBe(checks.id);
      expect(lesson.revision).toBe(before.revision + 1);
      expect(lesson.flowHash).not.toBe(before.flowHash);
      expect(lesson.blocks[0]).toMatchObject({ mode: "run-only", notes: expect.any(Array) });
      expect(lesson.blocks[0]).not.toHaveProperty("expectedOutput");
      expect(lesson.blocks[1].markdown).toContain("greater than or equal to");
      const { id: runId } = await call("start_audit_run", { trackId });
      const original = await call("get_track_content", { trackId });
      expect(original.topics[1].lessons[0].flowHash).toBe(lesson.flowHash);
      expect(original.topics[0].lessons[0].blocks[2].questions[0].correctIndex).toBe(1);
      const [topicA, topicB] = original.topics;
      const [lessonA, lessonB] = [topicA.lessons[0], topicB.lessons[0]];
      await call("record_block_audits", {
        runId,
        audits: [
          ...[lessonA, lessonB].flatMap((item) =>
            item.blocks.map((block: { id: string; hash: string }) => ({
              lessonId: item.id,
              blockId: block.id,
              hash: block.hash,
              level: "green",
            })),
          ),
          { exerciseId: task.id, hash: task.auditHash, level: "green" },
        ],
      });
      await call("record_subject_audits", {
        runId,
        audits: [
          { kind: "track_text", trackId, hash: original.textHash, level: "green" },
          { kind: "track_flow", trackId, hash: original.flowHash, level: "green" },
          ...[topicA, topicB].flatMap(({ id, summaryHash, flowHash }) => [
            { kind: "topic_summary", topicId: id, hash: summaryHash, level: "green" },
            { kind: "topic_flow", topicId: id, hash: flowHash, level: "green" },
          ]),
          ...[lessonA, lessonB].flatMap(({ id, summaryHash, flowHash }) => [
            { kind: "lesson_summary", lessonId: id, hash: summaryHash, level: "green" },
            { kind: "lesson_flow", lessonId: id, hash: flowHash, level: "green" },
          ]),
        ],
      });
      expect(
        await call("record_lesson_rubrics", {
          runId,
          rubrics: [grade(lessonA, firstGrade.rubric), grade(lessonB, revised.rubric)],
        }),
      ).toEqual({ recorded: 2 });
      await call("finish_audit_run", { runId, rubric: summary });
      const report = await call("get_track_audit", { trackId });
      expect(report).toMatchObject({
        rubricScope: "original",
        latestRubric: { runId, ...summary, stale: false },
        lessonRubrics: { counts: { current: 2, missing: 0, stale: 0 } },
        lessons: [
          { id: signs.id, rubric: { ...firstGrade.rubric, status: "current" } },
          { id: checks.id, rubric: { ...revised.rubric, status: "current" } },
        ],
      });
      const repaired = await score();
      expect(repaired.editorial).toMatchObject({
        lessonCounts: { current: 2, missing: 0, stale: 0, weak: 0 },
        trackStatus: "current",
        issues: [],
      });
      expect(repaired.tier).not.toBe("flagship");
      await call("update_lesson", {
        lessonId: signs.id,
        expectedRevision: lessonA.revision,
        summary: "Check whether the sign includes the exact birthday.",
      });
      const changed = await call("get_track_audit", { trackId });
      expect(changed.latestRubric.stale).toBe(true);
      expect(changed.lessonRubrics.counts.stale).toBe(2);
      expect(changed.lessons[1]).toMatchObject({
        revision: lessonB.revision,
        rubric: { status: "stale" },
      });
      expect(changed.lessons[1].rubric).not.toHaveProperty("accuracy");
      expect((await score()).editorial.issues).toMatchObject([
        { code: "lesson_rubric_stale", lessonId: signs.id },
        { code: "lesson_rubric_stale", lessonId: checks.id },
        { code: "track_rubric_stale" },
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
        expect(description, name).toContain("one observable outcome in one coherent scenario");
        expect(description, name).toContain("read_guide with name lesson-design");
        expect(description, name).toContain("visible in the Lesson feed");
        expect(description, name).toContain("without answer choices");
        expect(description, name).toContain("create_track_exercise");
        expect(description, name).toContain("The Lesson stands alone");
        expect(description, name).not.toMatch(
          /2 to 4 Quiz questions|one practical tip|End at the tip|three (?:checkable|recap) statements/i,
        );
        for (const mode of ["run-only", "edit-code", "predict-output"])
          expect(description, name).toContain(mode);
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
        "rebuild-track",
        "boards",
        "references/board-operations",
        "references/browser-tasks",
        "references/array-reduce-beginner",
        "references/editorial-standard",
        "references/exercise-quality",
        "references/flagship-standard",
        "references/lesson-design",
        "references/level-pair",
        "references/python",
        "references/reference-topic",
        "references/roadmap-skeleton",
        "references/stream-roles-beginner",
        "references/teaching-plan",
        "references/teaching-review",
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
      const boardGuide =
        documents[resources.findIndex((r) => r.uri === "startodel://guide/boards")];
      for (const id of guideIds.filter((id) => id.startsWith("references/"))) {
        expect(id === "references/board-operations" ? boardGuide : lessonGuide).toContain(
          `](startodel://guide/${id})`,
        );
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
      expect(blocks.at(-1).markdown).toMatch(
        /shorter timer delay cannot interrupt.*click handler/i,
      );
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
      await step("first-steps");
      await call("update_profile", {
        stack: ["TypeScript"],
        yearsOfExperience: 0,
        experience: "junior",
      });
      await step("first-steps");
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
      await step("first-steps");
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

    test("tools/list ties outcomes to evidence and scopes code guidance to programming", async () => {
      const { client } = await connect();
      const { tools } = await client.listTools();
      const help = (name: string) => tools.find((tool) => tool.name === name)!.description!;
      for (const name of ["create_lesson", "update_lesson"]) {
        expect(help(name)).toMatch(
          /one observable outcome.*evidence.*passage or a calculation.*who acts and why.*Code Notes/,
        );
      }
      for (const name of ["insert_lesson_block", "update_lesson_block", "edit_lesson_blocks"]) {
        expect(help(name)).toMatch(
          /claim a passage supports.*Only for a question about code.*questions\[i\].code/,
        );
        expect(help(name)).not.toContain("What will this print?");
      }
      for (const name of ["create_lesson", "update_lesson", "edit_lesson_blocks"]) {
        expect(help(name)).toMatch(
          /For programming examples only.*runnable: true.*node-26.*python-3.15/,
        );
      }
      expect(help("get_profile")).toMatch(
        /prior knowledge of the subject.*optional software context/,
      );
      expect(help("get_profile")).not.toMatch(/project examples|requested technology/);
      for (const name of ["create_track", "update_track"]) {
        expect(help(name)).toMatch(
          /Sources are optional.*primary sources.*sources.docs.*sources.repo only/,
        );
      }
      expect(help("check_track")).toMatch(
        /explain Step uses a rubric and runs nothing.*only to executable Steps.*Only when checking code-writing coverage/,
      );
      expect(help("check_track")).not.toContain("Runner findings on each Track Exercise");
      expect(help("validate_exercise")).toMatch(
        /explain Step needs a rubric and runs nothing.*only to write, fix and predict.*unfinished starter/,
      );
    });

    test("get_guide uses the current subject, not a legacy developer Profile", async () => {
      const { call } = await connect();
      const repo = "build-track-from-repo";
      const chapters = (guide: { guideSections: { id: string }[] }) =>
        guide.guideSections.map((s) => s.id);
      const empty = await call("get_guide");
      expect(empty.nextSteps[0]).toMatchObject({
        id: "first-steps",
        tools: ["get_profile", "list_topics", "create_track"],
      });
      expect(chapters(empty)).not.toContain(repo);
      expect(empty.learnerContext).not.toHaveProperty("levelHint");
      const answers = {
        stack: ["SQL"],
        goals: ["Understand indexes"],
        notes: "Start from scratch",
        experience: "middle",
        yearsOfExperience: 4,
        preferredLanguage: "en",
      };
      await call("update_profile", answers);
      const personal = { goals: answers.goals, notes: answers.notes, preferredLanguage: "en" };
      const software = { ...answers, levelHint: "intermediate" };
      expect((await call("get_guide")).learnerContext).toEqual(personal);
      expect(await call("get_profile")).toMatchObject(answers);

      for (const goal of [
        "Study Java in the colonial period",
        "Learn rust prevention",
        "History of SQL databases",
        "A brief history of PostgreSQL",
        "Остров Kotlin на карте",
      ]) {
        await call("update_profile", { goals: [goal] });
        const guide = await call("get_guide");
        expect(guide.nextSteps[0].id).toBe("first-steps");
        expect(chapters(guide)).not.toContain(repo);
        expect(guide.learnerContext).toEqual({ ...personal, goals: [goal] });
      }
      const archive = "https://github.com/history/athens-inscriptions";
      for (const url of [archive, "https://github.com/nodejs/node"]) {
        await call("update_profile", { goals: [url] });
        const guide = await call("get_guide");
        expect(guide.nextSteps[0].id).toBe("first-steps");
        expect(chapters(guide)).toContain(repo);
        expect(guide.learnerContext).toEqual({ ...personal, goals: [url] });
      }
      for (const goal of [
        "Learn Node.js",
        "Learn Python",
        "React 19 с нуля",
        "Изучить SQL",
        "PostgreSQL 19",
        "Kotlin programming",
      ]) {
        await call("update_profile", { goals: [goal] });
        const guide = await call("get_guide");
        expect(guide.nextSteps[0].id).toBe("build-track-technology");
        expect(chapters(guide)).toContain(repo);
        expect(guide.learnerContext).toEqual({ ...software, goals: [goal] });
      }
      await call("update_profile", { goals: ["Learn Node.js", "Read a historical account"] });
      expect(chapters(await call("get_guide"))).not.toContain(repo);
      const goals = ["Learn Node.js"];
      await call("update_profile", { goals });
      const history = await call("create_track", {
        title: "How did the Greeks react to the vote?",
        sources: { docs: ["https://example.org/assembly"] },
      });
      const materials = await call("create_track", { title: "Learn rust prevention" });
      const guide = await call("get_guide", { track: materials.slug });
      expect(guide.learnerContext).toEqual({ ...personal, goals });
      expect(chapters(guide)).not.toContain(repo);
      const transcripts = await call("create_track", {
        title: "Athenian inscriptions",
        sources: { repo: archive },
      });
      const runtime = await call("create_track", {
        title: "Node.js timers",
        sources: { repo: "https://github.com/nodejs/node" },
      });
      await call("upsert_topics", { topics: [{ slug: "council", title: "Council" }] });
      await call("attach_topics_to_track", { trackId: history.id, slugs: ["council"] });
      await call("create_lesson", {
        topic: "council",
        title: "Assembly",
        blocks: [{ type: "theory", markdown: "Who casts a vote?" }],
      });
      for (const args of [{}, { track: history.slug }]) {
        const neutral = await call("get_guide", args);
        expect(neutral.nextSteps[0]).toMatchObject({ trackId: history.id, id: "agent-workflow" });
        expect(neutral.learnerContext).toEqual({ ...personal, goals });
        expect(chapters(neutral)).not.toContain(repo);
      }
      await call("attach_topics_to_track", { trackId: transcripts.id, slugs: ["council"] });
      for (const mode of ["learn", "author"]) {
        const neutral = await call("get_guide", { track: history.id, mode });
        expect(chapters(neutral)).not.toContain(repo);
        expect(JSON.stringify(neutral.nextSteps)).not.toMatch(
          /repository|runner|software|code block/i,
        );
        const sourced = await call("get_guide", { track: transcripts.slug, mode });
        expect(chapters(sourced)).toContain(repo);
        if (mode === "learn") expect(sourced.learnerContext).toEqual({ ...personal, goals });
        else
          expect(sourced.nextSteps.at(-1)).toMatchObject({ id: "rules", tools: ["check_track"] });

        const coding = await call("get_guide", { track: runtime.slug, mode });
        expect(chapters(coding)).toContain(repo);
        if (mode === "learn") expect(coding.learnerContext).toEqual({ ...software, goals });
        else {
          expect(coding).not.toHaveProperty("learnerContext");
          expect(coding.nextSteps.at(-1)).toMatchObject({
            id: "build-track-technology",
            tools: ["check_track"],
          });
          expect(neutral.nextSteps.at(-1)).toMatchObject({ id: "rules", tools: ["check_track"] });
        }
      }
    });

    test("get_guide detects actual code, not prose, without inventing a repository", async () => {
      const { call } = await connect();
      await call("update_profile", {
        stack: ["TypeScript"],
        experience: "senior",
        goals: ["Read a historical account"],
      });
      const { id: trackId } = await call("create_track", { title: "Timers" });
      await call("upsert_topics", { topics: [{ slug: "timers", title: "Timers" }] });
      await call("attach_topics_to_track", { trackId, slugs: ["timers"] });
      const { id } = await call("create_lesson", {
        topic: "timers",
        title: "Trace a timer",
        blocks: [{ type: "code", language: "js", code: "setTimeout(() => {}, 1);" }],
      });
      for (const args of [{}, { track: trackId }]) {
        const coding = await call("get_guide", args);
        expect(coding.learnerContext).toMatchObject({ stack: ["TypeScript"], levelHint: "senior" });
        expect(coding.guideSections).not.toContainEqual(
          expect.objectContaining({ id: "build-track-from-repo" }),
        );
      }
      await call("update_lesson", {
        id,
        blocks: [{ type: "theory", markdown: "Observe the hourglass." }],
      });
      const subject = async () => (await call("get_guide", { track: trackId })).learnerContext;
      expect(await subject()).not.toHaveProperty("stack");
      const comparison = { type: "comparison", labels: "before-after" };
      await call("update_lesson", {
        id,
        blocks: [
          { ...comparison, language: "JavaScript", before: "let n = 1", after: "let n = 2" },
        ],
      });
      expect(await subject()).toMatchObject({ levelHint: "senior" });
      for (const language of ["text", "Ancient Greek"]) {
        await call("update_lesson", {
          id,
          blocks: [{ ...comparison, language, before: "Day", after: "Night" }],
        });
        expect(await subject()).not.toHaveProperty("stack");
      }
      const stranger = await connect();
      expect(
        await forUser(environment().db, stranger.user.id).getGuideSubject(trackId),
      ).toBeUndefined();
      const { id: exerciseId } = await call("create_track_exercise", {
        trackId,
        unlockedBy: [id],
        body: explanation,
      });
      expect(await subject()).not.toHaveProperty("stack");
      const { id: _id, ...body } = exerciseV2;
      await call("update_track_exercise", { exerciseId, body });
      expect(await subject()).toMatchObject({ stack: ["TypeScript"], levelHint: "senior" });
    });

    test("authoring hints follow Track membership from the roadmap to the last Lesson", async () => {
      const { call } = await connect();
      const first = await call("create_track", { title: "First" });
      const second = await call("create_track", { title: "Second" });
      const track = { id: first.id, slug: first.slug };
      expect(first.authoring).toMatchObject({
        track,
        emptyTopics: 0,
        totalTopics: 0,
        next: [],
        message:
          "No Topics are attached. Next: call upsert_topics to create Topics or list_topics to reuse them, then attach_topics_to_track.",
      });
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
        message:
          "Every Topic has Lessons. Use get_guide in author mode for this Track. Recheck the saved reading with check_teaching_plan. Follow teaching-review across Topics before grading and check_track.",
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
      expect(scoped.nextSteps[0].why).toMatch(/check_teaching_plan.*write Lessons.*intro/i);
      expect(scoped.nextSteps[0].tools.slice(0, 2)).toEqual(["read_guide", "check_teaching_plan"]);
      expect(scoped.nextSteps[0].tools).toContain("create_lesson");
      await call("update_profile", { preferredLanguage: "ru" });
      expect((await call("get_guide", { track: course.id })).nextSteps[0].why).toMatch(
        /check_teaching_plan.*Напишите уроки.*intro/,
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
        { id: "first-steps", tools: ["list_tracks"], why: expect.stringMatching(/own/) },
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
      const write = {
        topicId: scans,
        tools: ["read_guide", "check_teaching_plan", "create_lesson"],
      };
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
      expect(guide.nextSteps[1]).toMatchObject({
        flagId: flag.id,
        lessonId: target.lessonId,
        tools: expect.arrayContaining(["list_flags", "resolve_flag"]),
      });
      expect(guide.nextSteps).not.toContainEqual(
        expect.objectContaining({ kind: "editorial_readiness" }),
      );
      expect(guide.nextSteps.at(-1)).toMatchObject({ trackId: track.id, tools: ["check_track"] });
      await call("resolve_flag", { id: flag.id });
      expect((await call("get_guide", input)).nextSteps).not.toContainEqual(
        expect.objectContaining({ flagId: flag.id }),
      );
    });

    test("get_guide points past the action preview to editorial readiness after green audits", async () => {
      const { call } = await connect();
      const { id: trackId, slug } = await call("create_track", { title: "Node.js defaults" });
      const ref = { trackId };
      const { absence: topicId } = await call("upsert_topics", {
        topics: [{ slug: "absence", title: "Missing input" }],
      });
      await call("attach_topics_to_track", { ...ref, slugs: ["absence"] });
      const initial = await call("start_audit_run", ref);
      await call("finish_audit_run", { runId: initial.id, rubric: flagship.strong });
      for (let i = 0; i < 60; i++) {
        await call("create_lesson", {
          topic: "absence",
          title: `Missing field ${i}`,
          blocks: [{ type: "theory", id: "rule", markdown: "An absent field reads as undefined." }],
        });
      }

      async function inspect(grade?: "weak" | "strong") {
        const { id: runId } = await call("start_audit_run", ref);
        const content = await call("get_track_content", ref);
        const topic = content.topics[0];
        const flows = [];
        const audits = [];
        const rubrics = [];
        for (const lesson of topic.lessons) {
          const { id: lessonId, revision, rubricHash, flowHash, blocks } = lesson;
          flows.push({ kind: "lesson_flow", lessonId, hash: flowHash });
          audits.push({ lessonId, blockId: "rule", hash: blocks[0].hash, level: "green" });
          if (!grade) continue;
          const rubric = flagship.assessment(0, true);
          if (grade === "weak" && lesson === topic.lessons.at(-1)) {
            rubric.clarity = 3;
            rubric.findings.clarity.correction = "Contrast absence with an explicit null.";
          }
          rubrics.push({ lessonId, revision, hash: rubricHash, rubric });
        }
        await call("record_subject_audits", {
          runId,
          audits: [
            { kind: "track_text", trackId, hash: content.textHash },
            { kind: "track_flow", trackId, hash: content.flowHash },
            { kind: "topic_flow", topicId, hash: topic.flowHash },
            ...flows,
          ].map((subject) => ({ ...subject, level: "green" })),
        });
        await call("record_block_audits", { runId, audits });
        for (let i = 0; i < rubrics.length; i += 25)
          await call("record_lesson_rubrics", { runId, rubrics: rubrics.slice(i, i + 25) });
        await call("finish_audit_run", { runId, ...(grade && { rubric: flagship.strong }) });
        return call("get_track_scorecard", ref);
      }

      const guide = async () =>
        (await call("get_guide", { mode: "author", track: slug })).nextSteps;
      const missing = await inspect();
      expect(missing.editorial).toMatchObject({
        lessonCounts: { missing: 60 },
        trackStatus: "stale",
      });
      expect(missing.editorial.issues).toHaveLength(61);
      expect(missing.nextActions).toHaveLength(20);
      const steps = await guide();
      expect(steps).toMatchObject([
        {
          id: "content-audit",
          kind: "teaching_review",
          trackId,
          tools: expect.arrayContaining([
            "list_track_probes",
            "get_probe_evidence",
            "get_lesson_review_view",
            "get_probe_validity",
            "get_probe_packet",
            "record_probe_validity",
            "record_probe_evidence",
            "retract_probe_isolation",
          ]),
        },
        {
          id: "content-audit",
          kind: "editorial_readiness",
          trackId,
          tools: [
            "get_track_scorecard",
            "get_lesson_review_view",
            "get_track_audit",
            "get_track_content",
            "start_audit_run",
            "record_lesson_rubrics",
            "finish_audit_run",
          ],
        },
        { trackId, tools: ["check_track"] },
      ]);
      expect(steps[1].why).toMatch(/editorial\.issues.*nextActions/);
      expect(steps[1].why).toMatch(/cold read.*fresh Audit Run.*Track rubric/i);

      const weak = await inspect("weak");
      expect(weak.editorial).toMatchObject({
        lessonCounts: { current: 60, weak: 1 },
        trackStatus: "current",
        issues: [{ code: "lesson_rubric_weak", axis: "clarity" }],
      });
      expect(await guide()).toEqual(steps);
      await call("update_track", { id: trackId, audience: "New JavaScript developers" });
      expect((await inspect()).editorial.lessonCounts.stale).toBe(60);
      expect(await guide()).toEqual(steps);
      expect((await inspect("strong")).editorial.issues).toEqual([]);
      const passing = await guide();
      expect(passing).toEqual(steps);
      expect(passing[0].why).toMatch(/teaching-review.*challenge.*freeze.*perfect scorecard/i);
      expect(passing[1].why).toContain("cannot establish teaching support");
    }, 30000);

    test("a historical Track rubric survives the owner MCP round trip without earning credit", async () => {
      const { call, client, user } = await connect();
      const { track } = await createFlagSource(environment().db, user.id);
      const ref = { trackId: track.id };
      const score = await call("get_track_scorecard", ref);
      const { id: runId } = await call("start_audit_run", ref);
      const rubric = {
        accuracy: 5,
        clarity: 4,
        practice: 5,
        pacing: 4,
        style: 5,
        comment: "Check the last transition.",
      };
      expect(
        (
          await client.callTool({
            name: "finish_audit_run",
            arguments: { runId, rubric: { ...rubric, pacing: 6 } },
          })
        ).isError,
      ).toBe(true);
      expect(await call("get_track_audit", ref)).toHaveProperty("latestRubric", null);
      const { finishedAt } = await call("finish_audit_run", { runId, rubric });
      expect(finishedAt).toEqual(expect.any(String));
      expect(await call("finish_audit_run", { runId })).toMatchObject({ finishedAt, rubric });
      expect(
        await call("finish_audit_run", { runId, rubric: { ...rubric, pacing: 3 } }, true),
      ).toEqual({ error: "Audit Run is finished" });
      const plain = await call("start_audit_run", ref);
      expect(await call("finish_audit_run", { runId: plain.id })).toHaveProperty("rubric", null);
      expect(await call("list_audit_runs", ref)).toMatchObject([
        { id: plain.id, rubric: null },
        { id: runId, rubric },
      ]);
      expect((await call("get_track_audit", ref)).latestRubric).toEqual({
        runId,
        finishedAt,
        ...rubric,
        stale: true,
        staleReason: "content_changed",
      });
      expect(score.editorial.trackStatus).toBe("missing");
      expect(await call("get_track_scorecard", ref)).toMatchObject({
        tier: score.tier,
        dimensions: score.dimensions,
        overallScore: score.overallScore,
        editorial: { trackStatus: "stale" },
      });
    });

    test("a green partial re-audit cannot revive a previous Track or Lesson grade", async () => {
      const { call, user, client } = await connect();
      const { track, target } = await createFlagSource(environment().db, user.id);
      const trackId = track.id;
      const { lessonId } = target;
      const content = await call("get_track_content", { trackId });
      const topic = content.topics[0];
      const lesson = topic.lessons[0];
      const { id: runId } = await call("start_audit_run", { trackId });
      await call("record_block_audits", {
        runId,
        audits: lesson.blocks.map((block: { id: string; hash: string }) => ({
          lessonId,
          blockId: block.id,
          hash: block.hash,
          level: "green",
        })),
      });
      await call("record_subject_audits", {
        runId,
        audits: [
          { kind: "track_text", trackId, hash: content.textHash, level: "green" },
          { kind: "track_flow", trackId, hash: content.flowHash, level: "green" },
          { kind: "topic_flow", topicId: topic.id, hash: topic.flowHash, level: "green" },
          { kind: "lesson_flow", lessonId, hash: lesson.flowHash, level: "green" },
        ],
      });
      const rubric = { accuracy: 5, clarity: 4, practice: 5, pacing: 4, style: 5 };
      const entry = {
        lessonId,
        revision: lesson.revision,
        hash: lesson.rubricHash,
        rubric: {
          ...rubric,
          findings: {
            accuracy: { blockId: "cost", comment: "Estimated cost is labeled as an estimate." },
            clarity: { blockId: "cost", comment: "The heading identifies the plan." },
            practice: { blockId: "cost", comment: "The test case compares two scans." },
            pacing: {
              blockId: "cost",
              comment: "The title introduces the estimate before the plan.",
            },
            style: { blockId: "cost", comment: "Cost keeps one name." },
          },
          evidence: {
            blockId: lesson.blocks[0].id,
            distinction: "Relative work differs from elapsed time.",
            changedCase: "A cached scan can run faster at the same estimated cost.",
          },
        },
      };
      for (const invalid of [
        { ...entry, rubric },
        { ...entry, rubric: { ...entry.rubric, findings: {} } },
        { ...entry, rubric: { ...entry.rubric, style: 2 } },
        { ...entry, userId: user.id },
      ]) {
        expect(
          (
            await client.callTool({
              name: "record_lesson_rubrics",
              arguments: { runId, rubrics: [invalid] },
            })
          ).isError,
        ).toBe(true);
      }
      expect(await call("record_lesson_rubrics", { runId, rubrics: [entry] })).toEqual({
        recorded: 1,
      });
      await call("finish_audit_run", { runId, rubric });
      const recorded = await call("get_track_audit", { trackId });
      expect(recorded.rubricScope).toBe("original");
      const requested = recorded.lessons[0].originalLanguage === "ru" ? "en" : "ru";
      const localized = await call("get_track_content", { trackId, language: requested });
      expect(localized.topics[0].lessons[0]).not.toHaveProperty("rubricHash");
      expect(recorded.latestRubric).toMatchObject({
        runId,
        ...rubric,
        stale: false,
        staleReason: null,
      });
      await call("update_lesson_block", {
        id: lessonId,
        blockId: lesson.blocks[0].id,
        block: { type: "theory", markdown: "Compare the estimated cost." },
      });
      expect((await call("get_track_audit", { trackId })).latestRubric).toMatchObject({
        runId,
        stale: true,
        staleReason: "content_changed",
      });
      const next = await call("start_audit_run", { trackId });
      const fresh = await call("get_track_content", { trackId });
      const revised = fresh.topics[0].lessons[0];
      expect(
        (await call("record_lesson_rubrics", { runId: next.id, rubrics: [entry] }, true)).error,
      ).toMatch(/revision|hash/);
      await call("record_block_audits", {
        runId: next.id,
        audits: [
          { lessonId, blockId: revised.blocks[0].id, hash: revised.blocks[0].hash, level: "green" },
        ],
      });
      await call("record_subject_audits", {
        runId: next.id,
        audits: [
          { kind: "track_flow", trackId, hash: fresh.flowHash, level: "green" },
          { kind: "topic_flow", topicId: topic.id, hash: fresh.topics[0].flowHash, level: "green" },
          { kind: "lesson_flow", lessonId, hash: revised.flowHash, level: "green" },
        ],
      });
      await call("finish_audit_run", { runId: next.id });
      const audit = await call("get_track_audit", { trackId });
      expect(audit).toMatchObject({
        latestRubric: { runId, stale: true },
        subjects: { counts: { unchecked: 0, yellow: 0, red: 0 } },
        lessonRubrics: { counts: { current: 0, stale: 1, missing: 0 }, weakest: [] },
        lessons: [
          {
            id: lessonId,
            revision: revised.revision,
            rubric: {
              status: "stale",
              runId,
              hash: entry.hash,
              currentHash: revised.rubricHash,
            },
          },
        ],
      });
      expect(audit.lessons[0].blocks.every((b: { level: string }) => b.level === "green")).toBe(
        true,
      );
      expect(audit.lessons[0].rubric).not.toHaveProperty("clarity");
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
      expect((await guide()).nextSteps[1]).toMatchObject({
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
        { kind: "teaching_review", trackId },
        {
          id: "content-audit",
          kind: "topic_flow",
          trackId,
          topicId: topic.id,
          remaining: 1,
          tools,
        },
        { id: "content-audit", kind: "track_flow", trackId, tools },
        { kind: "editorial_readiness", trackId },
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
      expect((await guide()).nextSteps).toMatchObject([
        { kind: "teaching_review", trackId },
        { kind: "editorial_readiness", trackId },
        { trackId, tools: ["check_track"] },
      ]);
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
      const editorial = { kind: "editorial_readiness", trackId };
      const start = ["get_track_audit", "get_track_content", "start_audit_run"];
      expect((await guide()).nextSteps).toMatchObject([
        { kind: "teaching_review", trackId },
        {
          ...issue,
          subjectIssues: 1,
          blockIssues: 1,
          tools: [...start, "record_subject_audits", "record_block_audits", "finish_audit_run"],
        },
        editorial,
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
        { kind: "teaching_review", trackId },
        {
          ...issue,
          subjectIssues: 0,
          blockIssues: 1,
          tools: [...start, "record_block_audits", "finish_audit_run"],
        },
        editorial,
        check,
      ]);
      await call("record_block_audits", {
        runId: next.id,
        audits: [{ ...targetBlock, level: "green" }],
      });
      await call("finish_audit_run", { runId: next.id });
      expect((await guide()).nextSteps).toMatchObject([
        { kind: "teaching_review", trackId },
        editorial,
        check,
      ]);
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
      const requested = { ...input, phase: "publish" };
      expect(await learner.call("get_guide", requested, true)).toEqual({ error: "Not found" });
      await startFlagTrack(forUser(db, learner.user.id), forUser(db, author.user.id), source);
      const guide = await learner.call("get_guide", input);
      expect(await learner.call("get_guide", requested)).toEqual(guide);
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

    test("Lesson writes save the content and report advisory Markdown warnings", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "markup", title: "Markup" }] });
      const saved = await call("create_lesson", { topic: "markup", title: "Markup", blocks: [] });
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
      const middle = { slug: "middle" };
      const { error } = await call("delete_topic", middle, true);
      expect(error).toContain("1 learner (");
      expect(error).toContain("Grill Questions: 1");
      expect(await storedProgress()).toEqual({ reads: 1, reviews: 1, mastery: 1 });
      const { revision } = (await call("get_topic", middle)).topic;
      expect(
        await call("delete_topic", {
          ...middle,
          expectedRevision: revision,
          confirmDeleteProgress: true,
        }),
      ).toEqual({ id: ids.middle });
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

    test("check_track distinguishes prose examples from code examples", async () => {
      const { call } = await connect();
      const track = await call("create_track", {
        title: "Worked examples",
        sources: { docs: ["https://classics.mit.edu/Aristotle/athenian_const.3.3.html"] },
      });
      await call("upsert_topics", { topics: [{ slug: "examples", title: "Worked examples" }] });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["examples"] });

      async function createLesson(language: string, runnable: boolean) {
        return call("create_lesson", {
          topic: "examples",
          title: runnable ? "Running a timer" : "Reading a museum label",
          blocks: [
            {
              id: "directions",
              type: "theory",
              title: "Worked example",
              markdown: "Copy this example into a notebook.",
            },
            ...(runnable
              ? [
                  {
                    id: "sample",
                    type: "code",
                    title: "Output",
                    language: "js",
                    code: "console.log(1)",
                    runnable: true,
                    runtime: "node-26",
                  },
                ]
              : []),
            {
              id: "compare",
              type: "comparison",
              title: "Before and after",
              labels: "before-after",
              language,
              before: runnable ? "console.log(0)" : "An official governs.",
              after: runnable ? "console.log(1)" : "The archon governs.",
              explanation: runnable ? "Check the output." : "The second label names the official.",
            },
            {
              id: "quiz",
              type: "quiz",
              questions: [
                {
                  prompt: runnable
                    ? "Which value does this example print?"
                    : "Who governs in this example?",
                  options: runnable
                    ? [{ text: "0" }, { text: "1" }]
                    : [{ text: "Archon" }, { text: "Citizen" }],
                  correctIndex: runnable ? 1 : 0,
                },
              ],
            },
          ],
        });
      }
      const prose = await createLesson("text", false);
      const coverage = (issues: { code: string }[]) =>
        issues
          .map(({ code }) => code)
          .filter((code) => ["track_without_links", "topic_without_diagram"].includes(code));
      expect(coverage((await call("check_track", { trackId: track.id })).issues)).toEqual([]);
      const code = await createLesson("js", true);
      const { issues } = await call("check_track", { trackId: track.id });
      const codeHints = issues.filter((issue: { code: string }) =>
        ["quiz_question_needs_code", "run_instruction_in_prose"].includes(issue.code),
      );
      expect(coverage(issues)).toEqual(["track_without_links"]);
      expect(prose.id).not.toBe(code.id);
      expect(codeHints).toHaveLength(2);
      expect(codeHints).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            lessonId: code.id,
            blockId: "directions",
            code: "run_instruction_in_prose",
            patchPath: "markdown",
          }),
          expect.objectContaining({
            lessonId: code.id,
            blockId: "quiz",
            code: "quiz_question_needs_code",
            patchPath: "questions[0].code",
          }),
        ]),
      );
    });

    test("check_track reports structure and add_edges rejects a cycle without writing it", async () => {
      const { call, client } = await connect();
      const description = (await client.listTools()).tools.find(
        (tool) => tool.name === "check_track",
      )?.description;
      expect(description).toMatch(/cannot judge meaning, only structure/);
      expect(description).toMatch(/topic_lesson_count/);
      expect(description).not.toMatch(
        /theory_too_short|code_explanation_too_short|lesson_too_short|topic_without_diagram|lesson_without_quiz/,
      );
      expect(description).toContain("lessonStructure");
      for (const code of [
        "code_without_trace",
        "code_line_too_long",
        "code_retold_in_following_theory",
        "code_not_runnable_when_runtime_available",
        "run_instruction_in_prose",
        "prediction_in_prose",
        "predict_output_without_prediction",
        "prediction_mode_conflict",
        "block_too_many_new_terms",
        "teaching_forward_reference",
        "topic_without_quiz",
        "track_without_links",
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
      const { call, client } = await connect();
      const tool = (await client.listTools()).tools.find((item) => item.name === "check_track");
      expect(tool?.inputSchema.properties?.checkWriteExercise).toMatchObject({ type: "boolean" });
      expect(tool?.description).toContain("topic_without_write_exercise");
      const track = await call("create_track", { title: "CSV export", slug: "csv-export" });
      const slugs = ["endpoint", "format", "rows", "intro"];
      const ids = await call("upsert_topics", {
        topics: slugs.map((slug) => ({ slug, title: slug })),
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs });
      for (const topic of slugs) {
        const { id } = await call("create_lesson", {
          topic,
          title: topic,
          blocks: [{ type: "theory", markdown: "Plan." }],
        });
        const { id: _id, steps, ...shared } = exerciseV2;
        const body = { ...shared, steps: steps.map((s) => ({ ...s, kind: "write" })) };
        if (topic !== "intro")
          await call("create_track_exercise", {
            trackId: track.id,
            unlockedBy: [id],
            body: topic === "endpoint" ? explanation : body,
          });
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
      expect(blocked.error).not.toContain("planning range");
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

    test.each(["delete_lesson", "delete_topic"])("%s protects learner progress", async (tool) => {
      const { call, user } = await connect();
      const learner = await connect();
      const { db } = environment();
      const owner = forUser(db, user.id);
      const reader = forUser(db, learner.user.id);
      const track = await call("create_track", {
        title: "Output",
        slug: fixtureIdentity("output"),
      });
      const { output } = await call("upsert_topics", {
        topics: [{ slug: "output", title: "Output", language: "en" }],
      });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["output"] });
      const lesson = await call("create_lesson", {
        topic: output,
        title: "Observe",
        blocks: [
          {
            id: "q",
            type: "quiz",
            questions: [
              { prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
            ],
          },
        ],
      });
      const next = await call("create_lesson", {
        topic: output,
        title: "More",
        blocks: [{ type: "theory", markdown: "More." }],
      });
      await call("update_lesson", { id: lesson.id, title: "Read" });
      await call("update_topic", { id: output, title: "Reading" });
      await call("update_lesson", { id: lesson.id, title: "Пример", language: "ru" });
      await call("update_topic", { id: output, title: "Чтение", language: "ru" });
      await owner.setTrackVisibility(track.id, "public", true);
      await reader.enrollTrack((await owner.getPublicHandle())!, track.slug);
      await reader.markLessonRead(lesson.id);
      const attempt = await reader.recordQuizAttempt(lesson.id, "q", [1], "ui", [
        { questionIndex: 0, variant: null, response: { choice: 0 } },
      ]);
      await reader.markLessonRead(next.id);
      await pastAttempt(db, reader, lesson.id, "old", "Answer");
      await reader.submitFlag(
        { scope: "workspace", track: track.id, lessonId: lesson.id },
        { kind: "unclear" },
      );
      await owner.recordQuizAttempt(lesson.id, "q", [0], "mcp");
      await owner.setMastery(output, 2);
      await owner.recordReviewResult(output, "partial");
      await owner.openTopic(output);
      const grill = (await owner.startGrill({ title: "Recall" }))!;
      await owner.addGrillQuestion(grill.id, { topicId: output, prompt: "What did you read?" });

      const isLesson = tool === "delete_lesson";
      const topic = (await call("get_track_content", { trackId: track.id })).topics[0];
      const { id, revision } = isLesson ? topic.lessons[0] : topic;
      expect(revision).toBe(2);
      const confirmed = { id, expectedRevision: revision, confirmDeleteProgress: true };
      const rows = async (table: string, key: string, value: string) =>
        (await db.$client.query(`select * from ${table} where ${key} = $1 order by 1`, [value]))
          .rows;
      const snapshot = async () => ({
        topic: await rows("topics", "id", output),
        lessons: await rows("lessons", "topic_id", output),
        lesson: await Promise.all(
          [
            "lesson_translations",
            "lesson_progress",
            "quiz_attempts",
            "exercise_attempts",
            "lesson_flags",
          ].map((table) => rows(table, "lesson_id", lesson.id)),
        ),
        reasks: await rows("quiz_reasks", "attempt_id", attempt!.id),
        other: await rows("lesson_progress", "lesson_id", next.id),
        topicData: await Promise.all(
          [
            "topic_translations",
            "topic_mastery",
            "review_items",
            "review_results",
            "topic_opens",
            "grill_questions",
          ].map((table) => rows(table, "topic_id", output)),
        ),
      });
      const before = await snapshot();
      expect(before.lesson.map((r) => r.length)).toEqual([1, 1, 2, 1, 1]);
      expect(before.topicData.map((r) => r.length)).toEqual([1, 1, 1, 1, 1, 1]);
      expect(before.reasks).toHaveLength(1);
      expect(before.other).toHaveLength(1);
      for (const other of [learner, await connect()])
        expect(await other.call(tool, confirmed, true)).toEqual({ error: "Not found" });
      const { error } = await call(tool, { id }, true);
      const entity = isLesson ? "Lesson" : "Topic";
      expect(error).toContain(`${entity} ${id} has data for 2 learners`);
      expect(error).toContain(`Lesson Progress: ${isLesson ? 1 : 2}`);
      for (const count of [
        "Quiz Attempts: 2",
        "Quiz Re-asks: 1",
        "Exercise Attempts: 1",
        "Flags: 1",
      ])
        expect(error).toContain(count);
      for (const kind of [
        "Topic Mastery",
        "ReviewItems",
        "Review Results",
        "soft-lock opens",
        "Grill Questions",
      ])
        expect(error.includes(kind + ": 1")).toBe(!isLesson);
      expect(error).toContain("move_lesson");
      expect(error).toContain("confirmDeleteProgress: true");
      expect(error).toContain("expectedRevision");
      expect(error).toContain(isLesson ? "get_track_content" : "get_topic");
      expect(await call(tool, { id, confirmDeleteProgress: true }, true)).toEqual({ error });
      expect(await call(tool, { ...confirmed, confirmDeleteProgress: false }, true)).toEqual({
        error,
      });
      for (const confirmDeleteProgress of [false, true])
        expect(await call(tool, { id, expectedRevision: 1, confirmDeleteProgress }, true)).toEqual({
          error: `${entity} ${id} is at revision 2, expected 1`,
        });
      expect(await snapshot()).toEqual(before);
      expect(await call(tool, confirmed)).toMatchObject(
        isLesson ? { id, revision, topicSlug: "output" } : { id },
      );
      const after = await snapshot();
      expect(after.lesson.flat()).toEqual([]);
      expect(after.reasks).toEqual([]);
      expect(after.other).toEqual(isLesson ? before.other : []);
      expect(after.lessons.map((row) => row.id)).toEqual(isLesson ? [next.id] : []);
      expect(after.topic).toEqual(isLesson ? before.topic : []);
      expect(after.topicData.flat()).toEqual(isLesson ? before.topicData.flat() : []);
    });

    test("empty Lessons and Topics still check supplied revisions and need no confirmation", async () => {
      const { call } = await connect();
      const { empty } = await call("upsert_topics", {
        topics: [{ slug: "empty", title: "Empty" }],
      });
      const lesson = await call("create_lesson", { topic: empty, title: "Empty", blocks: [] });
      for (const [tool, ref, entity, id] of [
        ["delete_lesson", { lessonId: lesson.id }, "Lesson", lesson.id],
        ["delete_topic", { slug: "empty" }, "Topic", empty],
      ] as const) {
        expect(await call(tool, { ...ref, expectedRevision: 2 }, true)).toEqual({
          error: `${entity} ${id} is at revision 1, expected 2`,
        });
        expect(await call(tool, ref)).toMatchObject({ id });
      }
    });

    test("delete_topic reports a busy member Track before learner counts", async () => {
      const { call, user } = await connect();
      const owner = forUser(environment().db, user.id);
      const track = await owner.createTrack("Queues");
      const topic = await owner.upsertTopic({ slug: "events", title: "Events" });
      await owner.attachTopics(track.id, [topic.slug]);
      await owner.openTopic(topic.id);
      const gate = await environment().db.$client.connect();
      try {
        await gate.query("begin");
        await gate.query("select id from tracks where id=$1 for update", [track.id]);
        expect(await call("delete_topic", { id: topic.id }, true)).toEqual({
          error: "The Topic or a member Track is busy. Retry delete_topic.",
        });
      } finally {
        await gate.query("rollback");
        gate.release();
      }
      expect((await call("delete_topic", { id: topic.id }, true)).error).toContain(
        "soft-lock opens: 1",
      );
    }, 10000);

    test("delete_topic refuses Track Exercise links and succeeds after relinking", async () => {
      const { call, ref, id, topicId } = await runnerFixture();
      const { id: _blockId, ...body } = exerciseV2;
      const exercise = await call("create_track_exercise", {
        ...ref,
        body,
        unlockedBy: [id],
        relatedLessons: [],
      });
      const { error } = await call("delete_topic", { slug: "output" }, true);
      expect(error).not.toContain("Tool operation failed");
      expect(error).toContain("Topic output");
      expect(error).toContain(`${exercise.id} (Track ${ref.trackId}: unlockedBy)`);
      expect(error).toContain("update_track_exercise");
      expect(error).toContain("delete_track_exercise");
      expect(error).toContain("at least one Lesson");
      expect(error).toContain("retry delete_topic");

      await call("upsert_topics", { topics: [{ slug: "stay", title: "Stay" }] });
      await call("attach_topics_to_track", { ...ref, slugs: ["output", "stay"] });
      const next = await call("create_lesson", { topic: "stay", title: "Next", blocks: [] });
      await call("update_track_exercise", { exerciseId: exercise.id, unlockedBy: [next.id] });
      expect(await call("delete_topic", { id: topicId })).toEqual({ id: topicId });
      expect(await call("get_lesson", { lessonId: id }, true)).toEqual({ error: "Not found" });
      expect(await call("list_track_exercises", ref)).toMatchObject([
        { id: exercise.id, unlockedBy: [next.id], relatedLessons: [] },
      ]);
    }, 15000);

    test("delete_topic reports links on every Track only to the Owner and preserves learner state", async () => {
      const { author, reader, learner, call, id, topicId, ref, block, target, fake } =
        await learnerExercise();
      await author.seedBlocks(id, [
        {
          id: "q",
          type: "quiz",
          questions: [
            { prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
          ],
        },
      ]);
      await call("update_lesson", { id, language: "ru", title: "Пример" });
      const second = await call("create_lesson", { topic: topicId, title: "More", blocks: [] });
      await call("update_track_exercise", { ...block, relatedLessons: [id, second.id] });
      await call("upsert_topics", { topics: [{ slug: "stay", title: "Stay" }] });
      const other = await call("create_track", { title: "Other", slug: fixtureIdentity("other") });
      const otherRef = { trackId: other.id };
      for (const track of [ref, otherRef])
        await call("attach_topics_to_track", { ...track, slugs: ["output", "stay"] });
      await call("add_edges", { edges: [{ from: "output", to: "stay" }] });
      const next = await call("create_lesson", { topic: "stay", title: "Next", blocks: [] });
      const { id: _blockId, ...body } = exerciseV2;
      const related = await call("create_track_exercise", {
        ...otherRef,
        body,
        unlockedBy: [next.id],
        relatedLessons: [second.id],
      });
      await reader.markLessonRead(id);
      await reader.recordQuizAttempt(id, "q", [0], "ui");
      await reader.recordReviewResult(topicId, "partial");
      fake.replies.push(incrementReport(true));
      const attempt = await learner.call("submit_exercise_attempt", {
        ...target,
        files: { "inc.js": "export const inc = n => n+1" },
      });
      const snapshot = async () => ({
        topic: await call("get_topic", { id: topicId }),
        translation: await call("get_lesson", { lessonId: id, language: "ru" }),
        graphs: await Promise.all([ref, otherRef].map((track) => call("get_track_graph", track))),
        exercises: await Promise.all(
          [ref, otherRef].map((track) => call("list_track_exercises", track)),
        ),
        readAt: (await reader.getLessonDetails(id))?.readAt,
        quizzes: await reader.latestQuizAttempts(id),
        mastery: await reader.getMastery(topicId),
        attempts: await learner.call("list_exercise_attempts", block),
        outcome: (await learner.call("read_track_exercise", block)).outcome,
      });
      const before = await snapshot();
      expect(before.topic.lessons).toHaveLength(2);
      expect(before.translation.title).toBe("Пример");
      expect(before.graphs[0].edges).toHaveLength(1);
      expect(before.readAt).toBeInstanceOf(Date);
      expect(before.quizzes).toHaveLength(1);
      expect(before.mastery!.level).toBeGreaterThan(0);
      expect(before.attempts).toEqual([attempt]);
      expect(before.outcome).toBe("solved");

      const topic = { id: topicId };
      for (const user of [learner, await connect()])
        expect(await user.call("delete_topic", topic, true)).toEqual({ error: "Not found" });
      const { error } = await call("delete_topic", topic, true);
      expect(error).not.toContain("confirmDeleteProgress");
      expect(
        await call(
          "delete_topic",
          { ...topic, expectedRevision: 999, confirmDeleteProgress: true },
          true,
        ),
      ).toEqual({ error });
      const both = `${block.exerciseId} (Track ${ref.trackId}: unlockedBy and relatedLessons)`;
      const onlyRelated = `${related.id} (Track ${other.id}: relatedLessons)`;
      expect(error).toContain(`${both}; ${onlyRelated}`);
      expect(error.split(block.exerciseId)).toHaveLength(2);
      expect(await snapshot()).toEqual(before);
      await expect(
        environment().db.$client.query("delete from topics where user_id=$1 and id=$2", [
          author.user.id,
          topicId,
        ]),
      ).rejects.toMatchObject({ code: "23503", constraint: "track_exercise_lessons_lesson_fk" });

      await call("update_track_exercise", { ...block, unlockedBy: [next.id], relatedLessons: [] });
      const crossTrack = await call("delete_topic", topic, true);
      expect(crossTrack.error).toContain(onlyRelated);
      expect(crossTrack.error).not.toContain(block.exerciseId);
      await call("delete_track_exercise", { exerciseId: related.id });
      expect((await call("delete_topic", topic, true)).error).toContain("confirmDeleteProgress");
      expect(
        await call("delete_topic", {
          ...topic,
          expectedRevision: before.topic.topic.revision,
          confirmDeleteProgress: true,
        }),
      ).toEqual(topic);
      expect(await call("list_track_exercises", ref)).toMatchObject([
        { id: block.exerciseId, unlockedBy: [next.id], relatedLessons: [] },
      ]);
    }, 15000);

    test("detach_topic_from_track refuses only this Track's links and succeeds after relinking", async () => {
      const { call, ref, id, topicId } = await runnerFixture();
      const { id: _blockId, ...body } = exerciseV2;
      const exercise = await call("create_track_exercise", {
        ...ref,
        body,
        unlockedBy: [id],
        relatedLessons: [],
      });
      const other = await call("create_track", { title: "Other", slug: fixtureIdentity("other") });
      await call("attach_topics_to_track", { trackId: other.id, slugs: ["output"] });
      const membership = { ...ref, slug: "output" };
      expect(
        await call("detach_topic_from_track", { ...membership, trackId: other.id }),
      ).toMatchObject({
        trackId: other.id,
        topicId,
        position: 0,
      });
      const { error } = await call("detach_topic_from_track", membership, true);
      expect(error).not.toContain("Tool operation failed");
      expect(error).toContain("Topic output");
      expect(error).toContain(`Track ${ref.trackId}`);
      expect(error).toContain(`${exercise.id} (unlockedBy)`);
      expect(error).toContain("update_track_exercise");
      expect(error).toContain("delete_track_exercise");
      expect(error).toContain("at least one Lesson");
      expect(error).toContain("retry detach_topic_from_track");

      await call("upsert_topics", { topics: [{ slug: "stay", title: "Stay" }] });
      await call("attach_topics_to_track", { ...ref, slugs: ["stay", "output"] });
      const next = await call("create_lesson", { topic: "stay", title: "Next", blocks: [] });
      await call("update_track_exercise", { exerciseId: exercise.id, unlockedBy: [next.id] });
      expect(await call("detach_topic_from_track", membership)).toMatchObject({
        ...ref,
        topicId,
        position: 1,
      });
      expect((await call("get_track_graph", ref)).topics).toMatchObject([{ slug: "stay" }]);
      expect(await call("get_topic", { slug: "output" })).toMatchObject({
        topic: { id: topicId },
        lessons: [{ id }],
      });
      expect(await call("get_lesson", { lessonId: id })).toMatchObject({ id });
      expect(await call("list_track_exercises", ref)).toMatchObject([
        { id: exercise.id, unlockedBy: [next.id], relatedLessons: [] },
      ]);
    }, 15000);

    test("detach_topic_from_track groups link kinds only for the Owner and preserves learner state", async () => {
      const { reader, learner, call, id, topicId, ref, block, target, fake } =
        await learnerExercise();
      const second = await call("create_lesson", { topic: topicId, title: "More", blocks: [] });
      await call("upsert_topics", { topics: [{ slug: "stay", title: "Stay" }] });
      await call("attach_topics_to_track", { ...ref, slugs: ["output", "stay"] });
      const next = await call("create_lesson", { topic: "stay", title: "Next", blocks: [] });
      await call("update_track_exercise", { ...block, relatedLessons: [id, second.id] });
      const { id: _blockId, ...body } = exerciseV2;
      const related = await call("create_track_exercise", {
        ...ref,
        body,
        unlockedBy: [next.id],
        relatedLessons: [second.id],
      });
      await reader.markLessonRead(id);
      fake.replies.push(incrementReport(true));
      const attempt = await learner.call("submit_exercise_attempt", {
        ...target,
        files: { "inc.js": "export const inc = n => n+1" },
      });
      const snapshot = async () => ({
        graph: await call("get_track_graph", ref),
        lessons: await call("list_lessons", { topic: topicId, includeBlocks: true }),
        exercises: await call("list_track_exercises", ref),
        readAt: (await reader.getLessonDetails(id))?.readAt,
        attempts: await learner.call("list_exercise_attempts", block),
        outcome: (await learner.call("read_track_exercise", block)).outcome,
      });
      const before = await snapshot();
      expect(before.readAt).toBeInstanceOf(Date);
      expect(before.attempts).toEqual([attempt]);
      expect(before.outcome).toBe("solved");

      const membership = { ...ref, slug: "output" };
      const other = await connect();
      await other.call("upsert_topics", { topics: [{ slug: "output", title: "Mine" }] });
      for (const user of [learner, other, await connect()]) {
        expect(await user.call("detach_topic_from_track", membership, true)).toEqual({
          error: "Not found",
        });
      }
      const { error } = await call("detach_topic_from_track", membership, true);
      expect(error).toContain(`${block.exerciseId} (unlockedBy and relatedLessons)`);
      expect(error.split(block.exerciseId)).toHaveLength(2);
      expect(error).toContain(`${related.id} (relatedLessons)`);
      expect(await snapshot()).toEqual(before);

      await call("update_track_exercise", { ...block, unlockedBy: [next.id], relatedLessons: [] });
      const onlyRelated = await call("detach_topic_from_track", membership, true);
      expect(onlyRelated.error).toContain(`${related.id} (relatedLessons)`);
      expect(onlyRelated.error).not.toContain(block.exerciseId);
    }, 15000);

    test("move_lesson refuses only Track Exercise links that would leave their Track", async () => {
      const { call, user } = await connect();
      const { id: trackId } = await call("create_track", { title: "Queues", slug: "queues" });
      const { id: second } = await call("create_track", { title: "Second", slug: "second" });
      const { id: shared } = await call("create_track", { title: "Shared", slug: "shared" });
      const { outside } = await call("upsert_topics", {
        topics: ["start", "end", "outside"].map((slug) => ({ slug, title: slug, language: "en" })),
      });
      await call("attach_topics_to_track", { trackId, slugs: ["start", "end"] });
      await call("attach_topics_to_track", { trackId: second, slugs: ["start"] });
      await call("attach_topics_to_track", { trackId: shared, slugs: ["start", "outside"] });
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
      };
      const { id: lessonId } = await call("create_lesson", {
        topic: "start",
        title: "First",
        blocks: [quiz],
      });
      const { id: replacement } = await call("create_lesson", {
        topic: "start",
        title: "Second",
        blocks: [{ type: "theory", markdown: "Observe the queue." }],
      });
      await call("create_lesson", {
        topic: "outside",
        title: "Last",
        blocks: [{ type: "theory", markdown: "Observe the queue." }],
      });
      const exercise = (trackId: string, unlockedBy: string[], relatedLessons: string[]) =>
        call("create_track_exercise", { trackId, body: explanation, unlockedBy, relatedLessons });
      const firstLink = await exercise(trackId, [lessonId], [lessonId]);
      const secondLink = await exercise(second, [replacement], [lessonId]);
      const safeLink = await exercise(shared, [lessonId], []);
      const move = { lessonId, topicSlug: "outside" };
      const owner = forUser(environment().db, user.id);
      const learner = await connect();
      const reader = forUser(environment().db, learner.user.id);
      await owner.setTrackVisibility(shared, "public", true);
      await reader.enrollTrack((await owner.getPublicHandle())!, "shared");
      await reader.markLessonRead(lessonId);
      await reader.recordQuizAttempt(lessonId, "q", [0], "ui");
      const progress = async () => ({
        readAt: (await reader.getLessonDetails(lessonId))?.readAt,
        quizzes: await reader.latestQuizAttempts(lessonId),
      });
      const links = () =>
        environment()
          .db.$client.query(
            "select exercise_id, track_id, topic_id, lesson_id, kind from track_exercise_lessons where user_id=$1 order by track_id,exercise_id,lesson_id,kind",
            [user.id],
          )
          .then(({ rows }) => rows);
      const snapshot = async () => ({
        lesson: await call("get_lesson", { lessonId }),
        source: await call("list_lessons", { topic: "start" }),
        destination: await call("list_lessons", { topic: "outside" }),
        exercises: await Promise.all(
          [trackId, second, shared].map((id) => call("list_track_exercises", { trackId: id })),
        ),
        links: await links(),
        progress: await progress(),
      });
      expect(await call("move_lesson", { lessonId, afterLessonId: replacement })).toMatchObject({
        topicSlug: "start",
        position: 1,
      });
      const before = await snapshot();
      expect(before.progress.readAt).toBeInstanceOf(Date);
      expect(before.progress.quizzes).toHaveLength(1);
      const { error } = await call("move_lesson", move, true);
      expect(error).toContain(`Cannot move Lesson ${lessonId} to Topic outside`);
      const blockers = [
        [trackId, `${firstLink.id} (Track ${trackId}: unlockedBy and relatedLessons)`],
        [second, `${secondLink.id} (Track ${second}: relatedLessons)`],
      ]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, item]) => item);
      expect(error).toContain(
        `Linked Track Exercises: ${blockers.join("; ")}. Use update_track_exercise`,
      );
      expect(error).toContain("at least one Lesson");
      expect(error).toContain("delete_track_exercise");
      expect(error).toContain("retry move_lesson");
      expect(error).not.toContain(safeLink.id);
      expect(await call("move_lesson", { ...move, dryRun: true }, true)).toEqual({ error });
      expect(await call("move_lesson", { ...move, expectedRevision: 999 }, true)).toEqual({
        error: `Lesson ${lessonId} is at revision 1, expected 999`,
      });
      expect(await learner.call("move_lesson", { lessonId, topicId: outside }, true)).toEqual({
        error: "Not found",
      });
      const { foreign } = await learner.call("upsert_topics", {
        topics: [{ slug: "foreign", title: "Foreign" }],
      });
      expect(await call("move_lesson", { lessonId, topicId: foreign }, true)).toEqual({
        error: "Not found",
      });
      expect(await snapshot()).toEqual(before);
      await call("update_track_exercise", {
        exerciseId: firstLink.id,
        unlockedBy: [replacement],
        relatedLessons: [],
      });
      await call("update_track_exercise", { exerciseId: secondLink.id, relatedLessons: [] });
      expect(await call("move_lesson", move)).toMatchObject({
        id: lessonId,
        topicSlug: "outside",
        position: 0,
      });
      expect((await links()).filter((row) => row.lesson_id === lessonId)).toEqual([
        {
          exercise_id: safeLink.id,
          track_id: shared,
          topic_id: outside,
          lesson_id: lessonId,
          kind: "unlockedBy",
        },
      ]);
      expect(await progress()).toEqual(before.progress);
      const unlinked = await call("create_lesson", {
        topic: "end",
        title: "Free",
        blocks: [{ type: "theory", markdown: "Observe the queue." }],
      });
      expect(
        await call("move_lesson", { lessonId: unlinked.id, topicSlug: "outside" }),
      ).toMatchObject({ id: unlinked.id, topicSlug: "outside" });
    }, 15000);

    test("delete_lesson refuses Track Exercise links and succeeds after relinking", async () => {
      const { call, ref, id, topicId } = await runnerFixture();
      const { id: _blockId, ...body } = exerciseV2;
      const exercise = await call("create_track_exercise", {
        ...ref,
        body,
        unlockedBy: [id],
        relatedLessons: [],
      });
      const replacement = await call("create_lesson", {
        topic: topicId,
        title: "Next",
        blocks: [],
      });
      const lesson = { lessonId: id };
      const { error } = await call("delete_lesson", lesson, true);
      expect(error).not.toContain("confirmDeleteProgress");
      expect(
        await call(
          "delete_lesson",
          { ...lesson, expectedRevision: 999, confirmDeleteProgress: true },
          true,
        ),
      ).toEqual({ error });
      expect(error).toContain(`Lesson ${id}`);
      expect(error).toContain(`${exercise.id} (Track ${ref.trackId}: unlockedBy)`);
      expect(error).toContain("update_track_exercise");
      expect(error).toContain("delete_track_exercise");
      expect(error).toContain("at least one Lesson");
      expect(error).toContain("retry delete_lesson");
      expect(error).not.toContain("Tool operation failed");

      await call("update_track_exercise", {
        exerciseId: exercise.id,
        unlockedBy: [replacement.id],
      });
      expect(await call("delete_lesson", lesson)).toMatchObject({
        id,
        title: "Observe",
        topicSlug: "output",
        position: 0,
        blockCount: 1,
      });
      expect(await call("get_lesson", lesson, true)).toEqual({ error: "Not found" });
      expect(await call("list_lessons", { topic: topicId })).toMatchObject([
        { id: replacement.id, position: 0 },
      ]);
      expect(await call("list_track_exercises", ref)).toMatchObject([
        { id: exercise.id, unlockedBy: [replacement.id], relatedLessons: [] },
      ]);
    }, 15000);

    test("delete_lesson reports both link kinds across Tracks only to the Owner and preserves learner state", async () => {
      const { author, reader, learner, call, id, topicId, ref, block, target, fake } =
        await learnerExercise();
      const lesson = { lessonId: id };
      const quiz = {
        id: "q",
        type: "quiz",
        questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
      };
      await author.seedBlocks(id, [quiz]);
      await call("update_lesson", { ...lesson, language: "ru", title: "Пример" });
      const next = await call("create_lesson", { topic: topicId, title: "Next", blocks: [] });
      const other = await call("create_track", { title: "Other", slug: fixtureIdentity("other") });
      const second = { trackId: other.id };
      await call("attach_topics_to_track", { ...second, slugs: ["output"] });
      const { id: _blockId, ...body } = exerciseV2;
      const related = await call("create_track_exercise", {
        ...second,
        body,
        unlockedBy: [next.id],
        relatedLessons: [id],
      });
      await reader.markLessonRead(id);
      await reader.recordQuizAttempt(id, "q", [0], "ui");
      fake.replies.push(incrementReport(true));
      const attempt = await learner.call("submit_exercise_attempt", {
        ...target,
        files: { "inc.js": "export const inc = n => n+1" },
      });
      const snapshot = async () => ({
        lesson: await call("get_lesson", lesson),
        translation: await call("get_lesson", { ...lesson, language: "ru" }),
        positions: await call("list_lessons", { topic: topicId }),
        exercises: await call("list_track_exercises", ref),
        otherExercises: await call("list_track_exercises", second),
        readAt: (await reader.getLessonDetails(id))?.readAt,
        quizzes: await reader.latestQuizAttempts(id),
      });
      const before = await snapshot();
      expect(before.translation.title).toBe("Пример");
      expect(before.readAt).toBeInstanceOf(Date);
      expect(before.quizzes).toHaveLength(1);
      for (const user of [learner, await connect()]) {
        expect(await user.call("delete_lesson", lesson, true)).toEqual({ error: "Not found" });
      }
      const { error } = await call("delete_lesson", lesson, true);
      expect(error).not.toContain("confirmDeleteProgress");
      expect(
        await call(
          "delete_lesson",
          { ...lesson, expectedRevision: 999, confirmDeleteProgress: true },
          true,
        ),
      ).toEqual({ error });
      const relatedLink = `${related.id} (Track ${other.id}: relatedLessons)`;
      expect(error).toContain(
        `${block.exerciseId} (Track ${ref.trackId}: unlockedBy and relatedLessons)`,
      );
      expect(error).toContain(relatedLink);
      expect(await snapshot()).toEqual(before);
      expect(await learner.call("list_exercise_attempts", block)).toEqual([attempt]);
      expect((await learner.call("read_track_exercise", block)).outcome).toBe("solved");

      await call("update_track_exercise", { ...block, unlockedBy: [next.id], relatedLessons: [] });
      const onlyRelated = await call("delete_lesson", lesson, true);
      expect(onlyRelated.error).toContain(relatedLink);
      expect(onlyRelated.error).not.toContain(block.exerciseId);
    }, 15000);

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
      const sample = {
        id: "try",
        type: "code",
        language: "js",
        explanation: "Change the score.",

        code: "let score = 2",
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
      await seedBlocks(lesson.id, [sample, quiz]);
      const before = await call("get_lesson", { id: lesson.id });
      const nextCode = "let score = 20";
      const code = { id: "c1", type: "code", language: "js", code: "const a = 1" };
      const sampleCodeChars = sample.code.length;
      const prospective = [code, { ...sample, code: nextCode }, quiz];
      const counts = lessonCharCounts(prospective);
      const preview = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        dryRun: true,
        ops: [
          { op: "update", blockId: "try", block: { ...sample, code: nextCode } },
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
        textCharsBefore: lessonCharCounts([sample, quiz]).textChars,
        textCharsAfter: counts.textChars,
        codeCharsBefore: sampleCodeChars,
        codeCharsAfter: counts.codeChars,
        codeBlockCount: 2,
        blockIds: ["c1", "try", "q"],
        revision: before.revision,
        results: [
          {
            index: 0,
            op: "update",
            blockId: "try",
            ...lessonCharChange(
              lessonCharCounts([sample]),
              lessonCharCounts([{ ...sample, code: nextCode }]),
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
      expect(preview.codeChars).toBe(nextCode.length + code.code.length);
      expect(preview.charCount).toBe(preview.textChars);
      expect(preview).not.toHaveProperty("blocks");
      expect(preview).not.toHaveProperty("warnings");
      const compact = JSON.stringify(preview);
      expect(compact).not.toContain("let score");
      expect(compact).not.toContain("correctIndex");
      const shown = await call("edit_lesson_blocks", {
        lessonId: lesson.id,
        dryRun: true,
        includeBlocks: true,
        ops: [
          { op: "update", blockId: "try", block: { ...sample, code: nextCode } },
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
              { op: "update", blockId: "try", block: { ...sample, code: nextCode } },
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
        blocks: [{ ...sample, explanation: "Измените счёт." }, quiz],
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
        ops: [
          { op: "update", blockId: "try", block: { ...sample, explanation: "Changed prompt." } },
        ],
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
        block: { ...sample, explanation: previewPrompt },
      });
      expect(translatedPreview).toMatchObject({
        dryRun: true,
        translation: "up_to_date",
        charCount: lessonTextLength([{ ...sample, explanation: previewPrompt }, quiz]),
        textChars: lessonTextLength([{ ...sample, explanation: previewPrompt }, quiz]),
        codeChars: sampleCodeChars,
        codeBlockCount: 1,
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
      expect(
        (await call("get_lesson", { id: lesson.id, language: "ru" })).blocks[0].explanation,
      ).toBe("Измените счёт.");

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
      const codes = Array.from({ length: MAX_LESSON_CODE_BLOCKS }, (_, index) => ({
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
        block: { ...sample, explanation: huge },
      });
      expect(textPreview.charCount).toBeGreaterThan(MAX_LESSON_TEXT_LENGTH);
      expect(textPreview.textChars).toBe(textPreview.charCount);
      expect(textPreview.codeChars).toBe(sampleCodeChars);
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
            block: { ...sample, explanation: huge },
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
      expect(codePreview.codeChars).toBe(sampleCodeChars + commented.length);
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
          code: "x".repeat(MAX_LESSON_CODE_LENGTH - sampleCodeChars),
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
        block: { ...sample, explanation: "Use <App> here." },
      });
      expect(tagged.blocks[0].explanation).toBe("Use <App> here.");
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

    test.each(["2025-11-25", "2026-07-28"] as const)(
      "Lesson previews compare literal Term findings in one guarded call on MCP %s",
      async (protocol) => {
        const { call, client } = await connect(undefined, undefined, protocol);
        expect(client.getNegotiatedProtocolVersion()).toBe(protocol);
        await call("upsert_topics", {
          topics: [{ slug: "timers", title: "Таймеры", language: "ru" }],
        });
        const stack = { id: "stack", term: "стек вызовов", definition: "Текущая цепочка вызовов." };
        const lag = { id: "lag", term: "задержка event loop", definition: "Опоздание цикла." };
        const clone = {
          id: "clone",
          term: "структурное клонирование",
          definition: "Способ копирования.",
        };
        const terms = [stack, lag, clone];
        const prose = (opening: string) => [
          {
            id: "idea",
            type: "theory",
            markdown:
              opening +
              " Поговорим о задержке event loop и о затратах, связанных со структурным клонированием.",
          },
        ];
        const blocks = prose("Стек вызовов занят.");
        const { id, revision } = await call("create_lesson", {
          topic: "timers",
          title: "Цикл",
          blocks,
          terms,
        });
        const before = await call("get_lesson", { id });
        // Stack takes the old slot of another unused Term. Lag moves, while
        // the alias makes the third Term clickable in exactly the same prose.
        const patch = {
          terms: [lag, stack, { ...clone, aliases: ["структурным клонированием"] }],
          blocks: prose("Что происходит со стеком вызовов?"),
        };
        const preview = vi.fn((change: object) =>
          call("update_lesson", { id, dryRun: true, ...change }),
        );
        const saved = await preview({ blocks, terms });
        const proposed = await preview(patch);
        expect(preview).toHaveBeenCalledTimes(2);
        expect(saved).not.toHaveProperty("diagnosticComparison");
        expect(proposed).not.toHaveProperty("changedQuestions");
        preview.mockClear();
        const result = await preview({ expectedRevision: revision, ...patch });
        expect(preview).toHaveBeenCalledTimes(1);
        const { diagnosticComparison, changedQuestions, ...legacy } = result;
        expect(legacy).toEqual(proposed);
        expect(changedQuestions).toEqual([]);
        const warning = (termId: string, index: number) => ({
          code: "lesson_term_unused",
          severity: "warning",
          termId,
          patchPath: "terms[" + index + "]",
        });
        expect(diagnosticComparison.revision).toBe(revision);
        expect(diagnosticComparison.termRule).toContain("word boundaries");
        expect(diagnosticComparison.tracks).toEqual([
          {
            trackId: null,
            preexisting: [warning("lag", 0)],
            introduced: [warning("stack", 1)],
            resolved: [warning("clone", 2)],
            blocking: [],
          },
        ]);
        const unused = (term: string) => ({ term, aliases: [], match: null });
        expect(diagnosticComparison.termEvidence).toEqual([
          { termId: "lag", before: unused(lag.term), after: unused(lag.term) },
          {
            termId: "stack",
            before: { ...unused(stack.term), match: { blockId: "idea", spelling: "Стек вызовов" } },
            after: unused(stack.term),
          },
          {
            termId: "clone",
            before: unused(clone.term),
            after: {
              term: clone.term,
              aliases: ["структурным клонированием"],
              match: { blockId: "idea", spelling: "структурным клонированием" },
            },
          },
        ]);
        for (const same of [blocks, prose("**Стек вызовов** занят.")]) {
          const noChange = await preview({ blocks: same, terms, expectedRevision: revision });
          expect(noChange.diagnostics).toEqual(saved.diagnostics);
          expect(noChange.diagnosticComparison.tracks).toEqual([
            {
              trackId: null,
              preexisting: [warning("lag", 1), warning("clone", 2)],
              introduced: [],
              resolved: [],
              blocking: [],
            },
          ]);
        }
        expect(
          await call(
            "update_lesson",
            { id, dryRun: true, ...patch, expectedRevision: revision + 1 },
            true,
          ),
        ).toEqual({ error: `Lesson ${id} is at revision ${revision}, expected ${revision + 1}` });
        expect(await call("get_lesson", { id })).toEqual(before);
      },
    );

    test("Lesson previews require ownership even with an active Enrollment", async () => {
      const { db } = environment();
      const author = await connect();
      const reader = await connect();
      const source = await createFlagSource(db, author.user.id);
      const { lessonId } = await startFlagTrack(
        forUser(db, reader.user.id),
        forUser(db, author.user.id),
        source,
      );
      const { revision } = await reader.call("get_lesson", { lessonId });
      expect(
        await reader.call(
          "update_lesson",
          {
            lessonId,
            expectedRevision: revision,
            dryRun: true,
            title: "Edit",
          },
          true,
        ),
      ).toEqual({ error: "Not found" });
    });

    test("Lesson previews diagnose the final Blocks in each Track before saving", async () => {
      const { call } = await connect();
      const other = await connect();
      const slugs = ["bytes", "chunks", "output"];
      const topics = await call("upsert_topics", {
        topics: slugs.map((slug) => ({ slug, title: slug, language: "en" })),
      });
      await call("add_edges", {
        edges: [
          { from: "bytes", to: "chunks" },
          { from: "chunks", to: "output" },
        ],
      });
      const full = await call("create_track", { title: "With prerequisites", language: "en" });
      const short = await call("create_track", { title: "Without the bridge", language: "en" });
      await call("attach_topics_to_track", { trackId: full.id, slugs });
      await call("attach_topics_to_track", { trackId: short.id, slugs: ["bytes", "output"] });
      const theory = (markdown: string) => ({ id: "idea", type: "theory", markdown });
      for (const [topic, title] of [
        ["bytes", "ByteView"],
        ["chunks", "ChunkView"],
        ["output", "EarlierView"],
      ] as const)
        await call("create_lesson", { topic, title, blocks: [theory(title)] });
      const options = [{ text: "One" }, { text: "Two", feedback: "Count the calls." }];
      const quiz = (prompt: string) => ({
        id: "quiz",
        type: "quiz",
        questions: [{ prompt, options, correctIndex: 0 }],
      });
      const { id, revision } = await call("create_lesson", {
        topic: "output",
        title: "Output",
        blocks: [theory("Start here."), quiz("Which result?")],
      });
      await call("create_lesson", {
        topic: "output",
        title: "Later",
        blocks: [theory("LaterView")],
      });
      await call("mark_lesson_read", { lessonId: id });
      await call("record_quiz_result", {
        lessonId: id,
        blockId: "quiz",
        answers: [0],
        submissionId: randomUUID(),
      });
      const { id: runId } = await call("start_audit_run", { trackId: full.id });
      const { topics: content } = await call("get_track_content", { trackId: full.id });
      const idea = content[2].lessons[1].blocks[0];
      await call("record_block_audits", {
        runId,
        audits: [{ lessonId: id, blockId: idea.id, hash: idea.hash, level: "green" }],
      });
      const state = () =>
        Promise.all([
          call("get_lesson", { id }),
          call("get_progress"),
          call("get_track_audit", { trackId: full.id }),
        ]);
      const before = await state();
      const blocks = [
        theory("Apply `oneOp`, `twoOp` and `threeOp`."),
        { id: "sample", type: "code", language: "js", code: "console.log(1)" },
        quiz(
          'In this code, do ByteView, ChunkView, EarlierView and LaterView use `newApi("ABC")`?',
        ),
      ] as const;
      const guard = { id, expectedRevision: revision };
      const update = { ...guard, blocks };
      const batch = {
        ...guard,
        ops: [
          { op: "patch", blockId: "idea", set: { markdown: blocks[0].markdown } },
          { op: "insert", afterBlockId: "idea", block: blocks[1] },
          { op: "update", blockId: "quiz", block: blocks[2] },
        ],
      };
      for (const [tool, args] of [
        ["update_lesson", update],
        ["edit_lesson_blocks", batch],
      ] as const)
        expect(await other.call(tool, { ...args, dryRun: true }, true)).toEqual({
          error: "Not found",
        });
      const [preview, edited] = await Promise.all([
        call("update_lesson", { ...update, dryRun: true }),
        call("edit_lesson_blocks", { ...batch, dryRun: true }),
      ]);
      expect(await state()).toEqual(before);
      expect(preview.diagnosticComparison).toEqual(edited.diagnosticComparison);
      expect(preview.changedQuestions).toEqual(edited.changedQuestions);
      expect(preview.changedQuestions).toMatchObject([
        {
          blockId: "quiz",
          questionIndex: 0,
          affectedAnswers: 1,
          beforeHash: quizQuestionHash(before[0].blocks[1].questions[0]),
          afterHash: expect.stringMatching(/^[0-9a-f]{64}$/),
        },
      ]);
      const saved = await call("edit_lesson_blocks", batch);
      expect(saved).not.toHaveProperty("diagnostics");
      expect(saved).not.toHaveProperty("diagnosticComparison");
      expect(saved).not.toHaveProperty("changedQuestions");
      const expected = [];
      const tracks: string[] = [full.id, short.id];
      for (const trackId of tracks.sort((a, b) => a.localeCompare(b))) {
        const { issues } = await call("check_track", { trackId });
        const local = issues.filter((issue: { lessonId?: string }) => issue.lessonId === id);
        const terms =
          trackId === full.id
            ? ["LaterView", "newApi"]
            : ["ByteView", "ChunkView", "LaterView", "newApi"];
        expect(local).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              code: "block_too_many_new_terms",
              blockId: "idea",
              patchPath: "markdown",
              message: expect.stringContaining("threeOp"),
            }),
            expect.objectContaining({
              code: "quiz_question_needs_code",
              blockId: "quiz",
              questionIndex: 0,
              patchPath: "questions[0].code",
            }),
            expect.objectContaining({
              code: "quiz_term_not_taught",
              severity: "warning",
              topicId: topics.output,
              blockId: "quiz",
              questionIndex: 0,
              patchPath: "questions[0].prompt",
              untaughtTerms: terms.map((term) => ({ term })),
            }),
          ]),
        );
        expected.push({ trackId, issues: local });
      }
      expect(preview.diagnostics).toEqual(expected);
      expect(edited.diagnostics).toEqual(expected);
    });

    test("Lesson previews outside a Track use proposed Terms and report structural errors", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "draft", title: "Draft" }] });
      const { id } = await call("create_lesson", { topic: "draft", title: "Draft", blocks: [] });
      const { diagnostics, diagnosticComparison } = await call("update_lesson", {
        id,
        title: "Empty",
        expectedRevision: 1,
        dryRun: true,
      });
      const error = { code: "lesson_without_blocks", severity: "error" };
      expect(diagnosticComparison.tracks).toEqual([
        {
          trackId: null,
          preexisting: [error],
          introduced: [],
          resolved: [],
          blocking: [error],
        },
      ]);
      expect(diagnostics).toMatchObject([
        {
          trackId: null,
          issues: [{ code: "lesson_without_blocks", severity: "error", lessonId: id }],
        },
      ]);
      const draft = await call("update_lesson", {
        id,
        dryRun: true,
        terms: [{ term: "ByteView", aliases: ["Uint8Array"], definition: "A view over bytes." }],
        blocks: [
          { type: "theory", markdown: "Use a ByteView." },
          {
            type: "quiz",
            questions: [{ prompt: "Use Uint8Array?", options: ["Yes", "No"], correctIndex: 0 }],
          },
        ],
      });
      expect(draft.diagnostics).toMatchObject([
        {
          trackId: null,
          issues: [{ code: "quiz_option_missing_feedback" }, { code: "quiz_missing_variant" }],
        },
      ]);
      expect((await call("get_lesson", { id })).blocks).toEqual([]);
    });

    test("Lesson previews distinguish Translation warnings from original Quiz terminology", async () => {
      const { call } = await connect();
      const { id: trackId } = await call("create_track", { title: "Signals", language: "en" });
      await call("update_track", { id: trackId, availableLanguages: ["en", "ru"] });
      await call("upsert_topics", {
        topics: [{ slug: "signals", title: "Signals", language: "en" }],
      });
      await call("attach_topics_to_track", { trackId, slugs: ["signals"] });
      const block = {
        type: "quiz",
        id: "q",
        questions: [{ prompt: "Which signal?", options: ["One", "Two"], correctIndex: 0 }],
      };
      const { id, revision } = await call("create_lesson", {
        topic: "signals",
        title: "Signal",
        blocks: [block],
      });
      const ref = { id, language: "ru", expectedRevision: revision };
      const check = async () =>
        (await call("check_track", { trackId })).issues.filter(
          (issue: { lessonId?: string }) => issue.lessonId === id,
        );
      const original = await check();
      const prompt = "Выберите вариант 2 для NewAPI.";
      const ops = [{ op: "patch", blockId: "q", set: { "questions[0].prompt": prompt } }];
      const translation = { ...ref, ops };
      const preview = await call("edit_lesson_blocks", { ...translation, dryRun: true });
      expect(preview.changedQuestions).toEqual([]);
      const delta = preview.diagnosticComparison.tracks[0];
      expect(delta.introduced).toContainEqual(
        expect.objectContaining({
          code: "quiz_option_position_reference",
          language: "ru",
          blockId: "q",
        }),
      );
      expect(delta.resolved).toContainEqual({
        code: "translation_missing",
        severity: "warning",
        language: "ru",
      });
      expect(await check()).toEqual(original);
      await call("edit_lesson_blocks", translation);
      const issues = await check();
      expect(issues).toContainEqual(
        expect.objectContaining({
          code: "quiz_option_position_reference",
          language: "ru",
          patchPath: "questions[0].prompt",
        }),
      );
      expect(issues).not.toContainEqual(expect.objectContaining({ code: "quiz_term_not_taught" }));
      expect(preview.diagnostics).toEqual([{ trackId, issues }]);
      const repeat = await call("edit_lesson_blocks", { ...translation, dryRun: true });
      expect(repeat.diagnosticComparison.tracks[0]).toMatchObject({ introduced: [], resolved: [] });
      const edit = { id, expectedRevision: revision, title: "Revised" };
      const revised = await call("update_lesson", { ...edit, dryRun: true });
      expect(await check()).toEqual(issues);
      await call("update_lesson", edit);
      const stale = await check();
      expect(stale).toContainEqual(
        expect.objectContaining({ code: "translation_stale", language: "ru" }),
      );
      expect(revised.diagnostics).toEqual([{ trackId, issues: stale }]);
    });

    test("Lesson previews can inspect Expected Output Blocks without contacting Runner", async () => {
      const { fake, call, id, ref } = await runnerFixture();
      const block = { ...example, code: 'console.log("New")' };
      const preview = await call("update_lesson", { id, blocks: [block], dryRun: true });
      const batch = await call("edit_lesson_blocks", {
        id,
        dryRun: true,
        checkOutput: false,
        ops: [{ op: "update", blockId: block.id, block }],
      });
      expect(fake.requests).toEqual([]);
      expect(preview.diagnostics).toMatchObject([
        {
          ...ref,
          issues: expect.arrayContaining([expect.objectContaining({ code: "code_without_trace" })]),
        },
      ]);
      expect(batch.diagnostics).toEqual(preview.diagnostics);
      expect(batch.results[0]).not.toHaveProperty("outputCheck");
      expect(JSON.stringify(batch)).not.toContain("console.log");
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
          code: "quiz_option_missing_feedback",
          severity: "warning",
          lessonId: lesson.id,
          blockId: "q",
          questionIndex: 0,
          optionIndex: 0,
          patchPath: "questions[0].options[0].feedback",
        }),
        expect.objectContaining({
          code: "quiz_option_missing_feedback",
          severity: "warning",
          lessonId: lesson.id,
          blockId: "q",
          questionIndex: 1,
          optionIndex: 1,
          patchPath: "questions[1].options[1].feedback",
        }),
        expect.objectContaining({
          code: "quiz_missing_variant",
          severity: "warning",
          lessonId: lesson.id,
          blockId: "q",
          questionIndex: 0,
          patchPath: "questions[0].variants",
        }),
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
      ]);
      expect(
        report.issues.find((issue: { code: string }) => issue.code === "topic_lesson_count")
          ?.message,
      ).toMatch(/2–6/);
      expect(
        await call("set_track_visibility", { trackId: track.id, visibility: "public" }),
      ).toMatchObject({ visibility: "public" });
    });

    test("create_lesson and update_lesson warn when a Lesson exceeds the recommended size", async () => {
      const { call } = await connect();
      await call("upsert_topics", { topics: [{ slug: "pace", title: "Pace" }] });
      const track = await call("create_track", { title: "Pace" });
      await call("attach_topics_to_track", { trackId: track.id, slugs: ["pace"] });
      const score = () => call("get_track_scorecard", { trackId: track.id });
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
      const compact = await score();
      const verbose = [
        { type: "theory", id: "long", markdown: "The next arrival waits. ".repeat(600) },
      ];
      expect((await call("update_lesson", { id: created.id, blocks: verbose })).warnings).toEqual([
        expect.stringContaining(`${verbose[0]!.markdown.length} characters`),
      ]);
      const extended = await score();
      expect(extended.overallScore).toBe(compact.overallScore);
      expect(extended.tier).toBe(compact.tier);
      const measured = extended.dimensions.find((d: { key: string }) => d.key === "pedagogy");
      expect(measured.metrics.lessonsWithinTimeLimitPct).toBe(0);
      expect(extended.nextActions).not.toContainEqual(
        expect.objectContaining({ code: "lesson_text_too_long" }),
      );
      expect((await call("check_track", { trackId: track.id })).issues).toContainEqual(
        expect.objectContaining({ code: "lesson_text_too_long", lessonId: created.id }),
      );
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
      const { id: exerciseId } = await b.call("create_track_exercise", {
        trackId: track.id,
        unlockedBy: [lesson.id],
        body: explanation,
      });
      const exercise = { exerciseId, answer: "My prediction" };
      const attempt = await b.call("submit_exercise_attempt", exercise);
      expect(attempt).not.toHaveProperty("userId");
      expect((await b.call("get_progress")).recentExerciseAttempts).toMatchObject([
        { id: attempt.id },
      ]);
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
          ["get_lesson_review_view", { trackId, lessonId, blockId: "quiz", side: "after" }],
          ["check_teaching_plan", { trackId, priors: [], steps: [{ key: "case", needs: [] }] }],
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
          ["submit_exercise_attempt", exercise],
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
      const ref = { slug: "shared" };
      const { topic } = await a.call("get_topic", ref);
      expect((await a.call("delete_topic", ref, true)).error).toContain("1 learner (");
      expect(
        await a.call("delete_topic", {
          ...ref,
          expectedRevision: topic.revision,
          confirmDeleteProgress: true,
        }),
      ).toEqual({ id: shared });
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
        ["delete_topic", { id, confirmDeleteProgress: "true" }],
        ["delete_topic", { id, expectedRevision: 0 }],
        ["delete_topic", { id, ownerId: id }],
        ["update_topic", { title: "X" }],
        ["get_lesson", {}],
        ["get_lesson_review_view", { trackId: id, lessonId: id, blockId: "x" }],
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
        ["delete_lesson", { id, confirmDeleteProgress: "true" }],
        ["delete_lesson", { id, expectedRevision: 0 }],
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

    test("Subject Audits name a nonmember target and hide another Owner's Audit Run", async () => {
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
          const label =
            "lessonId" in target
              ? `lessonId ${target.lessonId}`
              : "topicId" in target
                ? `topicId ${target.topicId}`
                : `trackId ${target.trackId}`;
          expect(
            await owner.call(
              "record_subject_audits",
              { runId, audits: [{ ...target, ...green }] },
              true,
            ),
          ).toEqual({
            error: `audits[0] (${target.kind}) ${label} was not found on this Track.`,
          });
        }
      }
      const trackId = randomUUID();
      const audits = [{ kind: "track_text", trackId, ...green }];
      expect(await owner.call("record_subject_audits", { runId, audits }, true)).toEqual({
        error: `audits[0] (track_text) trackId ${trackId} was not found on this Track.`,
      });
      expect(await foreign.call("record_subject_audits", { runId, audits }, true)).toEqual({
        error: "Not found",
      });
    });

    test("update_lesson names omitted link.url and callout.variant and does not write", async () => {
      const { call, client } = await connect();
      const db = environment().db;
      await call("upsert_topics", {
        topics: [{ slug: "boundaries", title: "Boundaries", language: "en" }],
      });
      const link = {
        id: "docs",
        type: "link",
        url: "https://example.com/docs",
        title: "Documentation",
      };
      const callout = {
        id: "careful",
        type: "callout",
        variant: "tip",
        markdown: "Check the boundary first.",
      };
      const blocks = [
        ...Array.from({ length: 9 }, (_, index) => ({
          id: "t" + index,
          type: "theory",
          markdown: "Idea " + index + ".",
        })),
        link,
        callout,
      ];
      const { id } = await call("create_lesson", {
        topic: "boundaries",
        title: "Edges",
        language: "en",
        blocks,
      });
      const original = await call("get_lesson", { id });
      const lessonRow = async () =>
        (await db.$client.query("select revision, updated_at from lessons where id = $1", [id]))
          .rows[0];
      const translationCount = async () =>
        (
          await db.$client.query(
            "select count(*)::int as count from lesson_translations where lesson_id = $1",
            [id],
          )
        ).rows[0].count;
      const before = await lessonRow();
      expect(await translationCount()).toBe(0);
      expect((await call("get_lesson", { id, language: "ru" })).translation).toBe("missing");
      const translated = [
        ...blocks.slice(0, 9).map((block) => ({ ...block, markdown: "Идея." })),
        { ...link, title: "Документация" },
        { ...callout, markdown: "Проверьте край." },
      ];
      const without = (source: Record<string, unknown>[], index: number, field: string) =>
        source.map((block, i) => {
          if (i !== index) return block;
          const copy = { ...block };
          delete copy[field];
          return copy;
        });
      async function rejected(payload: unknown[]) {
        const result = CallToolResultSchema.parse(
          await client.callTool({
            name: "update_lesson",
            arguments: { id, language: "ru", dryRun: true, blocks: payload },
          }),
        );
        expect(result.isError).toBe(true);
        const content = result.content[0];
        if (content?.type !== "text") throw new Error("Expected validation text");
        expect(await call("get_lesson", { id })).toEqual(original);
        expect(await translationCount()).toBe(0);
        expect(await lessonRow()).toEqual(before);
        return content.text;
      }
      const missingUrl = await rejected(without(translated, 9, "url"));
      expect(missingUrl).toContain("blocks.9.url");
      expect(missingUrl).not.toContain("blocks.10.variant");
      const missingVariant = await rejected(without(translated, 10, "variant"));
      expect(missingVariant).toContain("blocks.10.variant");
      expect(missingVariant).not.toContain("blocks.9.url");
      const missingBoth = await rejected(without(without(translated, 9, "url"), 10, "variant"));
      expect(missingBoth).toContain("blocks.9.url");
      expect(missingBoth).toContain("blocks.10.variant");
      const preview = await call("update_lesson", {
        id,
        language: "ru",
        dryRun: true,
        blocks: translated,
      });
      expect(preview).toMatchObject({ dryRun: true, id, revision: original.revision });
      expect(await call("get_lesson", { id })).toEqual(original);
      expect((await call("get_lesson", { id, language: "ru" })).translation).toBe("missing");
      expect(await translationCount()).toBe(0);
      expect(await lessonRow()).toEqual(before);
      const saved = await call("update_lesson", { id, language: "ru", blocks: translated });
      expect(saved.blocks[9]).toMatchObject({
        id: "docs",
        type: "link",
        url: link.url,
        title: "Документация",
      });
      expect(saved.blocks[10]).toMatchObject({
        id: "careful",
        type: "callout",
        variant: "tip",
        markdown: "Проверьте край.",
      });
      expect(await call("get_lesson", { id })).toEqual(original);
      expect(await lessonRow()).toEqual(before);
      expect(await translationCount()).toBe(1);
      const reading = await call("get_lesson", { id, language: "ru" });
      expect(reading).toMatchObject({
        translation: "up_to_date",
        blocks: [
          expect.objectContaining({ id: "t0", markdown: "Идея." }),
          ...Array.from({ length: 8 }, () => expect.anything()),
          expect.objectContaining({ url: link.url, title: "Документация" }),
          expect.objectContaining({ variant: "tip", markdown: "Проверьте край." }),
        ],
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

    test("the Owner prepares hidden Exercise drafts on a public Track without publishing them", async () => {
      const { call, user, client } = await connect();
      const { db, origin } = environment();
      const owner = forUser(db, user.id);
      const track = await call("create_track", {
        title: "Карта",
        slug: fixtureIdentity("map"),
        language: "ru",
      });
      const ref = { trackId: track.id };
      const { atlas } = await call("upsert_topics", {
        topics: [{ slug: "atlas", title: "Атлас", language: "ru" }],
      });
      await call("attach_topics_to_track", { ...ref, slugs: ["atlas"] });
      const lesson = await call("create_lesson", {
        topic: atlas,
        title: "Столицы",
        language: "ru",
        blocks: [{ type: "theory", markdown: "Афины в Греции." }],
      });
      const input = { ...ref, unlockedBy: [lesson.id] };
      const answer = {
        kind: "answer",
        mode: "text",
        acceptedAnswers: ["Афины"],
        hints: [],
        explanation: "См. карту.",
      };
      const base = {
        type: "exercise",
        title: "Город",
        difficulty: "easy",
        capstone: false,
        introduction: "Откройте карту.",
        statement: {
          goal: "Назовите город.",
          requirements: [],
          constraints: [],
          estimatedMinutes: 2,
          examples: [],
        },
      };
      const step = (id: string) => ({ ...answer, id, instructions: id });
      const mixed = await call("create_track_exercise", {
        ...input,
        body: { ...base, steps: [step("one"), step("two")] },
      });
      await owner.setTrackVisibility(track.id, "public", true);
      const other = await connect();
      expect(await other.call("get_translation_status", { ...ref, language: "en" }, true)).toEqual({
        error: "Not found",
      });
      const reader = forUser(db, other.user.id);
      await reader.enrollTrack((await owner.getPublicHandle())!, track.slug);
      await reader.markLessonRead(lesson.id);
      const hidden = { ...ref, language: "en" };
      const coverage = () => call("get_translation_status", hidden);
      const snapshot = (status: string) => ({ languages: [{ language: "en", status }] });
      const missing = snapshot("missing");
      expect(await coverage()).toMatchObject({
        availableLanguages: ["ru"],
        visibleLanguages: ["ru"],
        track: missing,
        topics: [missing],
        lessons: [missing],
        exercises: [missing],
      });
      const translation = {
        language: "en",
        exercise: { title: "Draft capital", acceptedAnswers: ["English private single"] },
      };
      const single = await call("create_track_exercise", {
        ...input,
        body: { ...base, ...answer },
        translation,
      });
      await call("update_track", {
        id: track.id,
        translation: { language: "en", title: "Draft atlas", description: "Draft map notes." },
      });
      await call("update_topic", { id: atlas, language: "en", title: "Draft map topic" });
      await call("update_lesson", { id: lesson.id, language: "en", title: "Draft map lesson" });
      const target = { exerciseId: mixed.id };
      const read = () => other.call("read_track_exercise", { ...target, language: "en" });
      await other.call("submit_exercise_attempt", { ...target, stepId: "two", answer: "Рим" });
      const before = await read();
      const translated = {
        language: "en",
        exercise: {
          title: "Draft pair",
          steps: [
            { id: "one", instructions: "Draft first", acceptedAnswers: ["English private first"] },
            {
              id: "two",
              instructions: "Draft second",
              acceptedAnswers: ["English private second"],
            },
          ],
        },
      };
      const invalid = await call(
        "update_track_exercise",
        {
          ...target,
          expectedRevision: mixed.revision,
          translation: {
            ...translated,
            exercise: { ...translated.exercise, steps: [...translated.exercise.steps].reverse() },
          },
        },
        true,
      );
      expect(invalid.error).toMatch(/Step.*order/);
      const saved = await call("update_track_exercise", {
        ...target,
        expectedRevision: mixed.revision,
        translation: translated,
      });
      const authorView = await call("get_track_exercise", target);
      expect(JSON.stringify(authorView.translations)).not.toContain("English private");
      expect(authorView.translations[0].exercise.steps).toEqual(
        expect.arrayContaining([
          { id: "one", instructions: "Draft first" },
          { id: "two", instructions: "Draft second" },
        ]),
      );
      const failed = await call(
        "update_track_exercise",
        {
          ...target,
          expectedRevision: mixed.revision,
          translation: { ...translated, exercise: { ...translated.exercise, title: "Stale edit" } },
        },
        true,
      );
      expect(failed.error).toMatch(/revision/i);
      const restored = await call("get_track_exercise", target);
      expect(restored).toMatchObject({
        revision: saved.revision,
        translations: authorView.translations,
      });
      for (const language of ["ru", "de"]) {
        const result = await client.callTool({
          name: "create_track_exercise",
          arguments: {
            ...input,
            body: { ...base, ...answer },
            translation: { ...translation, language },
          },
        });
        expect(result.isError).toBe(true);
      }
      const up = snapshot("up_to_date");
      expect(await coverage()).toMatchObject({
        availableLanguages: ["ru"],
        visibleLanguages: ["ru"],
        track: up,
        topics: [up],
        lessons: [up],
        exercises: [up, up],
      });
      expect((await call("get_translation_status", ref)).track.languages).toEqual([
        { language: "ru", status: "original" },
      ]);
      const draftFields = [
        { patchPath: "introduction" },
        { patchPath: "statement.goal" },
        { stepId: "one", patchPath: "steps[0].explanation" },
        { stepId: "two", patchPath: "steps[1].explanation" },
      ];
      expect((await coverage()).exercises[0].languages).toEqual([
        { language: "en", status: "up_to_date", missingFields: draftFields },
      ]);
      expect(JSON.stringify(await coverage())).not.toMatch(/English private|acceptedAnswers/);
      const learnerStatus = await other.call("get_translation_status", ref);
      expect(learnerStatus).not.toHaveProperty("exercises");
      expect(learnerStatus.availableLanguages).toEqual(["ru"]);
      expect((await other.call("get_translation_status", hidden, true)).error).toMatch(
        /Available Language/,
      );
      expect((await other.call("get_track_exercise", target, true)).error).toBe("Not found");
      const during = await read();
      expect(during.hash).toBe(before.hash);
      expect(during.steps[1].latest.versionStatus).toBe("current");
      expect((await other.call("get_progress")).recentExerciseAttempts[0].versionStatus).toBe(
        "current",
      );
      expect(JSON.stringify([during, learnerStatus])).not.toMatch(/Draft|English private/);
      const grade = (answer: string) =>
        other.call("submit_exercise_attempt", { ...target, stepId: "one", language: "en", answer });
      expect((await grade("English private first")).assessment).toBe("not-yet");
      expect((await grade("Афины")).assessment).toBe("got-it");
      const catalog = "/api/public/catalog/tracks/" + track.slug;
      for (const [path, original] of [
        [catalog, "Карта"],
        [catalog + "/lessons/" + lesson.id, "Столицы"],
      ] as const) {
        const response = await fetch(origin + path + "?locale=en");
        expect(response.status).toBe(200);
        const text = await response.text();
        expect(text).toContain(original);
        expect(text).not.toMatch(/Draft atlas|Draft map|Draft pair|English private|Draft capital/);
      }
      await call("update_track_exercise", {
        exerciseId: single.id,
        expectedRevision: single.revision,
        body: { ...base, ...answer, title: "Другая столица" },
      });
      await call("update_track", { id: track.id, title: "Новая карта" });
      await call("update_topic", { id: atlas, title: "Новый атлас" });
      await call("update_lesson", { id: lesson.id, title: "Новые столицы" });
      const stale = snapshot("stale");
      expect(await coverage()).toMatchObject({
        availableLanguages: ["ru"],
        visibleLanguages: ["ru"],
        track: stale,
        topics: [stale],
        lessons: [stale],
        exercises: [up, stale],
      });
      expect((await call("check_track", ref)).issues).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ language: "en" })]),
      );
      await call("update_track", { id: track.id, availableLanguages: ["ru", "en"] });
      expect((await read()).body.steps).toMatchObject([
        { id: "one", instructions: "Draft first" },
        { id: "two", instructions: "Draft second" },
      ]);
      const enabled = await call("check_track", ref);
      expect(enabled.issues).toContainEqual(
        expect.objectContaining({
          code: "translation_missing",
          exerciseId: mixed.id,
          language: "en",
          stepId: "two",
          patchPath: "steps[1].explanation",
        }),
      );
      expect((await coverage()).exercises[0].languages[0].missingFields).toEqual(draftFields);
      expect((await grade("English private first")).assessment).toBe("got-it");
    }, 30000);

    test("the Owner sees Track Exercise Translation status, including stale rows hidden from learners", async () => {
      const { call, user } = await connect();
      const { db } = environment();
      const track = await call("create_track", {
        title: "Signals",
        slug: fixtureIdentity("signals"),
        language: "en",
      });
      const ref = { trackId: track.id };
      await call("update_track", { id: track.id, availableLanguages: ["en", "ru"] });
      await call("upsert_topics", { topics: [{ slug: "events", title: "Events" }] });
      await call("attach_topics_to_track", { ...ref, slugs: ["events"] });
      const lesson = await call("create_lesson", {
        topic: "events",
        title: "Order",
        blocks: [{ type: "theory", markdown: "An event is sent before it is received." }],
      });
      const input = { ...ref, unlockedBy: [lesson.id], body: explanation };
      const translation = {
        language: "ru",
        exercise: {
          title: "События",
          introduction: "Объясните порядок.",
          statement: { goal: "Опишите события." },
          explanation: "Отправка, затем получение.",
          rubric: ["Названы оба события."],
        },
      };
      const stale = await call("create_track_exercise", { ...input, translation });
      await call("update_track_exercise", {
        exerciseId: stale.id,
        body: { ...explanation, title: "New order" },
      });
      const current = await call("create_track_exercise", { ...input, translation });
      const missing = await call("create_track_exercise", input);
      // Legacy is a migration-only state, not writable through MCP.
      const legacy = await call("create_track_exercise", { ...input, position: 0 });
      const legacyBody = referenceBody({
        kind: "explain",
        prompt: "Describe the events.",
        solution: "Send then receive.",
      });
      await db.$client.query(
        "update track_exercises set migration='legacy', body=$1 where user_id=$2 and id=$3",
        [JSON.stringify(legacyBody), user.id, legacy.id],
      );
      const rows = [
        { exerciseId: legacy.id, position: 0, migration: "legacy", status: "missing" },
        { exerciseId: stale.id, position: 1, status: "stale" },
        { exerciseId: current.id, position: 2, status: "up_to_date" },
        { exerciseId: missing.id, position: 3, status: "missing" },
      ];
      const report = await call("get_translation_status", ref);
      const full = rows.map(({ status, ...entry }) => ({
        ...entry,
        languages: [
          { language: "en", status: "original" },
          { language: "ru", status },
        ],
      }));
      expect(report.exercises).toEqual(full);
      const empty = await call("create_track", { title: "Empty", slug: "empty" });
      expect((await call("get_translation_status", { trackId: empty.id })).exercises).toEqual([]);
      const filtered = await call("get_translation_status", { ...ref, language: "ru" });
      expect(filtered.exercises).toEqual(
        rows.map(({ status, ...entry }) => ({
          ...entry,
          languages: [{ language: "ru", status }],
        })),
      );

      const learner = await connect();
      expect(await learner.call("get_translation_status", ref, true)).toEqual({
        error: "Not found",
      });
      const owner = forUser(db, user.id);
      await owner.setTrackVisibility(track.id, "public", true);
      const reader = forUser(db, learner.user.id);
      await reader.enrollTrack((await owner.getPublicHandle())!, track.slug);
      await reader.markLessonRead(lesson.id);
      const { exercises: _exercises, ...unchanged } = await call("get_translation_status", ref);
      expect(await learner.call("get_translation_status", ref)).toEqual(unchanged);
      const target = { exerciseId: stale.id };
      const read = () => learner.call("read_track_exercise", { ...target, language: "ru" });
      expect((await read()).body.title).toBe("New order");
      const { revision } = await call("get_track_exercise", target);
      await call("update_track_exercise", { ...target, expectedRevision: revision, translation });
      expect(
        (await call("get_translation_status", { ...ref, language: "ru" })).exercises[1],
      ).toEqual({
        ...target,
        position: 1,
        languages: [{ language: "ru", status: "up_to_date" }],
      });
      expect((await read()).body.title).toBe("События");
    }, 15000);

    test("Translation gaps name learner fields on a non-code Track and clear after repair", async () => {
      const { call } = await connect();
      const { id: trackId } = await call("create_track", {
        title: "Routes",
        language: "en",
        description: "Choose a route by reading the contour lines on a map.",
      });
      const ref = { trackId };
      const { paths } = await call("upsert_topics", {
        topics: [
          {
            slug: "paths",
            title: "Paths",
            summary: "Choose a path.",
            objectives: ["Find a pass", "Read contours", "Compare slopes"],
          },
        ],
      });
      await call("attach_topics_to_track", { ...ref, slugs: ["paths"] });
      await call("update_track", {
        id: trackId,
        availableLanguages: ["en", "ru"],
        translation: {
          language: "ru",
          title: "Маршруты",
          description: "Выберите маршрут с помощью горизонталей.",
        },
      });
      const topic = { id: paths, language: "ru" };
      await call("update_topic", { ...topic, summary: "Выберите путь." });
      const resource = { id: "atlas", type: "link", url: "https://example.com/maps" };
      const { id } = await call("create_lesson", {
        topic: paths,
        title: "Maps",
        summary: "Open a map.",
        blocks: [{ ...resource, title: "Map", note: "Read the scale." }],
      });
      const lesson = { id, language: "ru" };
      await call("update_lesson", { ...lesson, blocks: [{ ...resource, title: "Карта" }] });
      const body = {
        type: "exercise",
        kind: "answer",
        mode: "number",
        value: 4,
        tolerance: 0,
        difficulty: "easy",
        capstone: false,
        introduction: "Read the map.",
        instructions: "Count contour lines.",
        statement: {
          goal: "How many?",
          requirements: ["Use the marked route."],
          constraints: ["Skip the lake."],
          examples: [{ input: "", output: "Two crossings" }],
          estimatedMinutes: 2,
        },
        hints: [],
        explanation: "There are four crossings.",
      };
      const exercise = {
        introduction: "Изучите карту.",
        statement: { goal: "Сколько?" },
        explanation: "Четыре пересечения.",
      };
      const { id: exerciseId, revision } = await call("create_track_exercise", {
        ...ref,
        unlockedBy: [id],
        body,
        translation: { language: "ru", exercise },
      });
      const coverage = () => call("get_translation_status", { ...ref, language: "ru" });
      const result = await coverage();
      expect(result.visibleLanguages).toEqual(["en"]);
      const up = { language: "ru", status: "up_to_date" };
      expect(result.topics[0].languages).toEqual([
        { ...up, missingFields: [{ patchPath: "title" }, { patchPath: "objectives" }] },
      ]);
      expect(result.lessons[0].languages).toEqual([
        {
          ...up,
          untranslatedBlockIds: [],
          missingFields: [
            { patchPath: "title" },
            { patchPath: "summary" },
            { blockId: "atlas", patchPath: "note" },
          ],
        },
      ]);
      expect(result.exercises[0].languages).toEqual([
        {
          ...up,
          missingFields: [
            "statement.requirements[0]",
            "statement.constraints[0]",
            "statement.examples[0].output",
            "instructions",
          ].map((patchPath) => ({ patchPath })),
        },
      ]);
      expect((await call("get_lesson", lesson)).blocks[0]).toMatchObject({
        title: "Карта",
        note: "Read the scale.",
      });
      expect((await call("check_track", ref)).issues).toContainEqual(
        expect.objectContaining({
          code: "translation_missing",
          topicId: paths,
          lessonId: id,
          blockId: "atlas",
          patchPath: "note",
          language: "ru",
        }),
      );
      await call("update_topic", {
        ...topic,
        title: "Пути",
        objectives: ["Найти перевал", "Прочитать горизонтали", "Сравнить уклоны"],
      });
      await call("update_lesson", {
        ...lesson,
        title: "Карты",
        summary: "Откройте карту.",
        blocks: [{ ...resource, title: "Карта", note: "Изучите масштаб." }],
      });
      await call("update_track_exercise", {
        exerciseId,
        expectedRevision: revision,
        translation: {
          language: "ru",
          exercise: {
            ...exercise,
            instructions: "Сосчитайте горизонтали.",
            statement: {
              ...exercise.statement,
              requirements: ["Следуйте маршруту."],
              constraints: ["Обойдите озеро."],
              examples: [{ input: "", output: "Два пересечения" }],
            },
          },
        },
      });
      const fixed = await coverage();
      expect(fixed.visibleLanguages).toEqual(["en", "ru"]);
      expect(JSON.stringify(fixed)).not.toContain("missingFields");
      expect((await call("get_track_scorecard", ref)).dimensions).toContainEqual(
        expect.objectContaining({
          key: "multilingual",
          score: 100,
          metrics: expect.objectContaining({ missing: 0, stale: 0 }),
        }),
      );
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
      const quizFields = [0, 1].flatMap((i) =>
        ["prompt", "options[0].text", "options[1].text"].map((path) => ({
          blockId: "check",
          patchPath: `questions[${i}].${path}`,
        })),
      );
      const titled = await call("get_translation_status", {
        trackId: track.id,
        language: "en",
      });
      expect(
        titled.lessons.find((row: { id: string }) => row.id === stopping.id).languages,
      ).toEqual([
        {
          language: "en",
          status: "up_to_date",
          untranslatedBlockIds: ["idea", "check"],
          missingFields: [{ blockId: "idea", patchPath: "markdown" }, ...quizFields],
        },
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
      ).toEqual([
        {
          language: "en",
          status: "up_to_date",
          untranslatedBlockIds: ["check"],
          missingFields: quizFields,
        },
      ]);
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
      ).toEqual([
        {
          language: "en",
          status: "stale",
          untranslatedBlockIds: ["check"],
          missingFields: quizFields,
        },
      ]);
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
      expect((await call("search_track_content", translated)).matches).toMatchObject([
        { patchPath: "questions[0].prompt" },
      ]);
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
      const { call, client } = await connect();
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
        blocks: [theory, quiz, code],
      });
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
      const orderCounts = {
        ...lessonCharCounts([theory, quiz, code]),
        blockCount: 3,
        codeBlockCount: 1,
      };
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
                rubricHash: unchecked.hash,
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
                rubricHash: unchecked.hash,
                title: "Order",
                position: 0,
                summary: "Timer versus the current task.",
                ...uncheckedSummary,
                ...orderCounts,
                terms: [],
                blocks: [theory, quiz, code].map((block) => ({ ...block, ...unchecked })),
              },
              {
                id: second.id,
                revision: second.revision,
                updatedAt: second.updatedAt,
                ...uncheckedFlow,
                rubricHash: unchecked.hash,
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
                rubricHash: unchecked.hash,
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
        blockTypes: ["code", "quiz"],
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
          rubricHash: full.topics[1].lessons[0].rubricHash,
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
      expect(middle.topics[0].lessons[0].rubricHash).toBe(full.topics[1].lessons[0].rubricHash);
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
      expect(dependent.topics[0].lessons[0].rubricHash).not.toBe(
        full.topics[0].lessons[0].rubricHash,
      );
      expect(dependent).not.toHaveProperty("nextCursor");
    });
  });
}
