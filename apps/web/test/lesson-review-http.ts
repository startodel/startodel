import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { CallToolResultSchema } from "@modelcontextprotocol/core";
import { forUser, type Database } from "@startodel/db";
import { expect, onTestFinished, test } from "vite-plus/test";
import { chromePath, chromium } from "./browser";
import { startBuiltServer } from "./built-server";
import { fakeRunner } from "./fake-runner";

const name = "get_lesson_review_view";
const theory = (markdown: string) => ({ id: "same", type: "theory", markdown });
const quiz = {
  id: "question",
  type: "quiz",
  title: "HiddenQuizTitle",
  questions: [
    {
      prompt: "FirstPrompt?",
      code: { language: "js", source: "show(Snippet)\r\n" },
      options: [
        { text: "HiddenChoice", feedback: "HiddenFeedback" },
        { text: "HiddenAlternative" },
      ],
      correctIndex: 1,
      explanation: "HiddenReason",
      variants: [{ prompt: "HiddenReask?", code: { language: "js", source: "HiddenVariant" } }],
    },
    { prompt: "HiddenSecond?", options: [{ text: "Left" }, { text: "Right" }], correctIndex: 0 },
  ],
};
const program = {
  type: "code",
  language: "js",
  runnable: true,
  runtime: "node-26",
  expectedOutput: "HiddenOutput",
};
const blocks = [
  {
    ...theory("Ordinary **rule**: [derive it](https://example.org/HiddenDestination)."),
    title: "HiddenOutline",
  },
  {
    ...program,
    id: "predict",
    code: "show(PredictionCode)",
    prediction: "VisiblePrediction?",
    explanation: "HiddenReveal",
    notes: [{ line: 1, text: "HiddenNote" }],
  },
  {
    ...program,
    id: "group",
    mode: "run-only",
    title: "GroupTitle",
    entry: "main.js",
    explanation: "VisibleLead",
    files: [
      { path: "worker.js", code: "OtherFile", notes: [{ line: 1, text: "FileNote" }] },
      { path: "main.js", code: "show(EntryCode)", notes: [{ line: 1, text: "EntryNote" }] },
    ],
  },
  {
    id: "pair",
    type: "comparison",
    title: "HiddenExpand",
    language: "text",
    beforeTitle: "OldSide",
    afterTitle: "NewSide",
    before: "Earlier",
    after: "Later",
    labels: "bad-good",
    explanation: "VisibleComparison",
  },
  {
    id: "flow",
    type: "diagram",
    title: "VisibleGraph",
    caption: "VisibleCaption",
    source: "flowchart LR\n%% HiddenComment\nHiddenNode[Start] --> B[Finish]",
  },
  { id: "notice", type: "callout", title: "HiddenCallout", variant: "tip", markdown: "VisibleTip" },
  {
    id: "link",
    type: "link",
    title: "VisibleResource",
    url: "https://www.example.org/HiddenPath",
    note: "VisibleLinkNote",
  },
  {
    id: "video",
    type: "video",
    title: "VisibleVideo",
    url: "https://youtu.be/HiddenVideo",
    note: "VisibleVideoNote",
  },
  quiz,
  { id: "answer", type: "theory", markdown: "HiddenFutureAnswer" },
];

export function lessonReviewHttpTests(
  env: () => { db: Database; origin: string; sessionSecret: string },
  request: (path: string, cookie?: string) => Promise<Response>,
  signIn: (name: string) => Promise<string>,
) {
  async function connect(login: string, origin = env().origin, language = "en") {
    const cookie = await signIn(login);
    const { user, handle } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    await data.updateProfile({ onboardedAt: new Date() });
    const { token } = await data.mcpTokens.create("Lesson review");
    const client = new Client({ name: "review-test", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/mcp", origin), {
        requestInit: { headers: { authorization: "Bearer " + token } },
      }),
    );
    onTestFinished(() => client.close());
    async function call(tool: string, args: Record<string, unknown>, error = false) {
      const result = CallToolResultSchema.parse(
        await client.callTool({ name: tool, arguments: args }),
      );
      const content = result.content[0];
      if (content?.type !== "text") throw new Error("Missing MCP JSON");
      expect(result.isError ?? false, content.text).toBe(error);
      const value = JSON.parse(content.text);
      expect(result.structuredContent).toEqual(value);
      return value;
    }
    const track = await data.createTrack({
      title: "Feed " + login,
      language,
      audience: language === "ru" ? "Основы JavaScript" : "Basic JavaScript",
    });
    const topic = await data.upsertTopic({ slug: "feed", title: "Feed", language });
    await data.attachTopics(track.id, [topic.slug]);
    return { cookie, userId: user.id, track, topic, data, call, client, handle };
  }

  test("teaching plan follows author MCP from proposed steps to current visible citations", async () => {
    const { call, track, topic, data, handle, client } = await connect("plan-owner");
    const other = await connect("plan-reader");
    const tool = "check_teaching_plan";
    const trackId = track.id;
    await call("update_track", { id: trackId, audience: "Readers who count groups of eight" });
    const guide = () => call("get_guide", { mode: "author", track: trackId });
    expect((await guide()).nextSteps[0].tools).toContain(tool);
    expect((await client.listTools()).tools.find((t) => t.name === tool)).toMatchObject({
      annotations: { readOnlyHint: true },
      inputSchema: {
        additionalProperties: false,
        properties: {
          reading: { properties: { earlierLessonIds: { type: "array", maxItems: 6 } } },
        },
      },
      outputSchema: { additionalProperties: false },
    });
    const { body } = await call("read_guide", { name: "teaching-plan" });
    const sample = JSON.parse(/^```json\n([\s\S]*?)\n```$/m.exec(body)![1]!);
    const plan = { ...sample, trackId };
    expect(await call(tool, plan)).toMatchObject({
      basis: "plan",
      findings: [{ code: "same_prediction", key: "load" }],
    });
    const [left, load] = plan.steps;
    const question = { ...load, contrast: { expected: "2", shortcut: "3" } };
    const draft = { ...plan, steps: [left, question] };
    expect((await call(tool, draft)).findings).toEqual([]);
    expect((await call(tool, { ...draft, steps: [question, left] })).findings).toEqual([
      { code: "use_before_teaching", key: "load", needs: "left" },
    ]);
    expect((await call(tool, { ...draft, steps: [question] })).findings).toEqual([
      { code: "missing_premise", key: "load", needs: "left" },
    ]);
    expect(
      (
        await call(tool, {
          ...plan,
          priors: [{ key: "groups", audienceQuote: "division" }],
          steps: [left],
        })
      ).findings,
    ).toEqual([
      { code: "prior_not_quoted", key: "groups" },
      { code: "missing_premise", key: "left", needs: "groups" },
    ]);
    expect((await call(tool, { ...draft, steps: [left, left] }, true)).error).toContain(
      "distinct key",
    );
    expect(await other.call(tool, draft, true)).toEqual({ error: "Not found" });

    const reason = "Eight labels cover the first eight parcels. Eight more cover the rest.";
    const ask = "How many sheets for sixteen parcels?";
    const saved = await call("create_lesson", {
      topic: topic.id,
      title: "Packing orders",
      blocks: [
        {
          ...program,
          id: "demo",
          code: "console.log(2)",
          mode: "predict-output",
          prediction: "What will the program print?",
          expectedOutput: "2\n",
          notes: [{ line: 1, text: reason }],
        },
        theory(ask),
        { ...theory(reason), id: "later" },
      ],
    });
    expect((await guide()).nextSteps[0].tools).toContain(tool);
    const selector = { lessonId: saved.id, blockId: "same", side: "after" };
    const read = () => call(name, { trackId, ...selector });
    const before = await read();
    const [code, prose] = before.learner.lessons[0].blocks;
    expect(code.fields).toHaveProperty("prediction");
    expect(code.fields["notes[0].text"]).toBeUndefined();
    const cite = (text: string, start = 0) => ({ ref: prose.ref, field: "markdown", text, start });
    const inspect = (snapshot: string, at: object, start = 0) => ({
      ...plan,
      reading: { ...selector, snapshot },
      steps: [
        { ...left, at },
        { ...question, at: cite(ask, start) },
      ],
    });
    const hidden = inspect(before.admin.snapshot, {
      ...cite(reason),
      ref: code.ref,
      field: "notes[0].text",
    });
    const result = await call(tool, hidden);
    expect(result).toMatchObject({
      basis: "reading",
      exposureIssues: [],
      findings: [
        { code: "unlocated", key: "left" },
        { code: "missing_premise", key: "load", needs: "left" },
      ],
    });
    expect(JSON.stringify(result)).not.toContain(reason);
    expect(await read()).toEqual(before);
    await data.setTrackVisibility(track.id, "public", true);
    expect(await other.data.enrollTrack(handle, track.slug)).toBeTruthy();
    for (const args of [draft, hidden, { ...hidden, trackId: other.track.id }])
      expect(await other.call(tool, args, true)).toEqual({ error: "Not found" });

    const revise = async (markdown: string) => {
      await call("update_lesson", { lessonId: saved.id, blocks: [theory(markdown)] });
      return (await read()).admin.snapshot;
    };
    const late = await revise(ask + " " + reason);
    expect((await call(tool, hidden, true)).error).toContain("Reading changed");
    expect((await call(tool, inspect(late, cite(reason, ask.length + 1)))).findings).toEqual([
      { code: "use_before_teaching", key: "load", needs: "left" },
    ]);
    const first = "📦 " + reason;
    const current = await revise(first + " " + ask);
    const repaired = inspect(current, cite(reason, 3), first.length + 1);
    expect(await call(tool, repaired)).toMatchObject({
      basis: "reading",
      findings: [],
      exposureIssues: [],
    });
    expect(
      (await call(tool, inspect(current, cite(reason, 2), first.length + 1))).findings[0].code,
    ).toBe("unlocated");
    expect(
      (await call(tool, inspect(current, cite(first + " " + ask), first.length + 1))).findings,
    ).toEqual([{ code: "order_unclear", key: "load", needs: "left" }]);

    // A clean citation report still exposes the worked answer in this very Block.
    const answer = "Load two sheets. No parcel is left.";
    const worked = [first, ask, answer].join(" ");
    const snapshot = await revise(worked);
    const cited = inspect(snapshot, cite(reason, 3), first.length + 1);
    expect((await call(tool, cited)).findings).toEqual([]);
    expect((await read()).learner.lessons[0].blocks[0].fields.markdown).toBe(worked);
    const prior = await call(name, { trackId, ...selector, side: "before" });
    expect(prior.learner.lessons[0].blocks).toEqual([]);
    expect(prior.admin.snapshot).not.toBe(snapshot);
  });

  test("probe validity through author MCP keeps a matched Quiz boundary blind and suspends old packets", async () => {
    const { userId, track, topic, data, call, client, handle } = await connect("probe-owner");
    const other = await connect("probe-reader");
    const trackId = track.id;
    const prompt = "Can a TCP socket receive a receipt independent of the bytes it sent? Explain.";
    const bridge = { ...theory("A TCP socket is one kind of network socket."), id: "bridge" };
    const passage = theory("A network socket can receive a reply independently of what it sends.");
    const q = { ...quiz, questions: [{ ...quiz.questions[0], prompt }] };
    const example = {
      ...program,
      id: "sample",
      code: "send(row)",
      notes: [{ line: 1, text: "Send the row." }],
    };
    const order = (early: boolean) => [
      passage,
      example,
      ...(early ? [bridge, q] : [q, bridge]),
      { ...theory("HiddenFuture"), id: "future" },
    ];
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Receipts",
      summary: "HiddenSummary",
      blocks: order(false),
      terms: [{ id: "tcp", term: "TCP socket", definition: "HiddenDefinition" }],
    }))!;
    await data.setTrackVisibility(track.id, "public", true);
    expect(await other.data.enrollTrack(handle, track.slug)).toBeTruthy();

    const guide = await call("get_guide", { mode: "author", track: trackId });
    expect(guide.contractVersion).toMatch(/^[a-f0-9]{12}$/);
    const write = "record_probe_validity",
      resume = "get_probe_validity",
      send = "get_probe_packet";
    const tools = (await client.listTools()).tools;
    const indexName = "list_track_probes";
    for (const tool of [write, resume, send, indexName]) {
      expect(tools.find((t) => t.name === tool)).toMatchObject({
        annotations: { readOnlyHint: tool !== write },
        inputSchema: { type: "object", additionalProperties: false },
        outputSchema: { type: "object", additionalProperties: false },
      });
    }
    const selector = { lessonId: lesson.id, blockId: "question", side: "after" };
    const view = () => call(name, { trackId, ...selector });
    const late = await view();
    const target = {
      kind: "claim",
      ref: late.learner.lessons[0].blocks[0].ref,
      field: "markdown",
      start: 2,
      text: "network socket",
    };
    const core = {
      partId: "PrivateMapping",
      scope: "core",
      target,
      aim: "Classify the two directions",
      stem: prompt,
      problemFacts: "One named socket",
      principle: "PrivateBridge and direction independence",
      acceptance: "PrivateCriteria: accept a justified affirmative answer.",
    };
    const extension = {
      ...core,
      partId: "extra",
      scope: "extension",
      stem: "How fast will it arrive?",
    };
    const proposal = {
      ...selector,
      snapshot: late.admin.snapshot,
      allowedPriors: ["Basic JavaScript"],
      parts: [core, extension],
    };
    const propose = (retryKey: string, entry: object) => ({
      trackId,
      retryKey,
      batch: { operation: "propose", entries: [entry] },
    });
    const attempt = {
      partId: core.partId,
      decision: "valid",
      assumptions: "The receipt is distinct.",
      principle: "A subtype inherits the property.",
      alternative: "PrivateAlternative: a derived reply is possible but not required.",
      reasoning: "The two directions may carry independent data.",
      premiseComparison: "The type relationship is needed.",
    };
    const review = (
      retryKey: string,
      receipt: { versionId: string; commitment: string },
      parts: object[],
      isolation = "reported_fresh",
    ) => ({
      trackId,
      retryKey,
      batch: {
        operation: "challenge",
        entries: [
          { versionId: receipt.versionId, commitment: receipt.commitment, isolation, parts },
        ],
      },
    });
    const state = async () =>
      (
        await env().db.$client.query(
          `select
      (select count(*) from lesson_progress where user_id=$1) progress,
      (select count(*) from quiz_attempts where user_id=$1) attempts,
      (select count(*) from audit_runs where owner_id=$1) audits,
      (select count(*) from lesson_rubrics where owner_id=$1) grades,
      (select count(*) from runner_verifications where owner_id=$1) checks,
      (select xmin::text from tracks where user_id=$1 and id=$2) track`,
          [userId, trackId],
        )
      ).rows;
    const before = await state();
    const lint = async () =>
      (await call("check_track", { trackId })).issues.filter((i: { code: string }) =>
        i.code.startsWith("lesson_term_"),
      );
    const lateLint = await lint();
    for (const bad of [
      { ...target, start: 1 },
      { ...target, field: "__proto__" },
      { ...target, text: "HiddenFuture" },
    ]) {
      const failure = await call(
        write,
        propose("bad", { ...proposal, parts: [{ ...core, target: bad }] }),
        true,
      );
      expect(failure.error).toMatch(/visible claim/);
      expect(JSON.stringify(failure)).not.toMatch(/Hidden|Private/);
    }
    const {
      receipts: [both],
    } = await call(write, propose("both", proposal));
    expect((await call(write, review("missing", both, [attempt]), true)).error).toMatch(
      /every part/,
    );
    const extra = {
      ...attempt,
      partId: "extra",
      decision: "uncertain",
      reasoning: "No delivery model specified.",
    };
    const {
      receipts: [blocked],
    } = await call(write, review("dispute", both, [attempt, extra]));
    expect(blocked.eligible).toBe(false);
    const old = { trackId, versionId: both.versionId };
    expect((await call(send, { ...old, challengeId: blocked.challengeId }, true)).error).toMatch(
      /unavailable/,
    );
    const split = propose("core", { ...proposal, predecessorId: both.versionId, parts: [core] });
    const {
      receipts: [only],
    } = await call(write, split);
    expect(await call(resume, old)).toMatchObject({ disputed: true, superseded: true });
    const lookup = { trackId, versionId: only.versionId };
    for (const isolation of ["unknown", "self_review", "contaminated"]) {
      const recorded = await call(write, review(isolation, only, [attempt], isolation));
      expect(recorded.receipts[0].eligible).toBe(false);
    }
    const valid = review("fresh", only, [attempt]);
    const decision = await call(write, valid);
    expect(decision.receipts[0].eligible).toBe(true);
    const dispatch = { ...lookup, challengeId: decision.receipts[0].challengeId };
    const index = await call(indexName, { trackId });
    expect(index.rows).toHaveLength(5);
    expect(index.rows.filter((row: { step: string }) => row.step === "limited")).toHaveLength(3);
    expect(index.rows).toContainEqual(
      expect.objectContaining({
        versionId: old.versionId,
        step: "history",
        disputed: true,
        superseded: true,
      }),
    );
    expect(index.rows).toContainEqual(
      expect.objectContaining({ challengeId: dispatch.challengeId, step: "unfrozen" }),
    );
    expect(JSON.stringify(index)).not.toMatch(
      /Hidden|PrivateCriteria|PrivateAlternative|PrivateBridge/,
    );
    const blind = await call(send, dispatch);
    expect(await call(send, dispatch)).toEqual(blind);
    expect(blind).toEqual({
      caseId: expect.any(String),
      instructions: expect.any(String),
      learner: late.learner,
      allowedPriors: proposal.allowedPriors,
      parts: [{ number: 1, stem: prompt }],
    });
    expect(blind.learner.lessons[0].blocks[1].fields.code).toBe("send(row)");
    expect(JSON.stringify(blind)).not.toMatch(
      /Hidden|Private|admin|snapshot|versionId|commitment|rubric|audit|blockId|lessonId|criteria|How fast|one kind of/,
    );
    expect(await call(resume, lookup)).toMatchObject({
      partial: false,
      disputed: false,
      proposal: { parts: [core] },
    });
    for (const [tool, args] of [
      [indexName, { trackId }],
      [write, split],
      [write, valid],
      [resume, lookup],
      [send, dispatch],
    ] as const) {
      expect(await other.call(tool, args, true)).toEqual({ error: "Not found" });
      expect(await call(tool, { ...args, trackId: crypto.randomUUID() }, true)).toEqual({
        error: "Not found",
      });
      expect(
        (await client.callTool({ name: tool, arguments: { ...args, ownerId: userId } })).isError,
      ).toBe(true);
    }
    for (const args of [
      { ...dispatch, stem: "Changed" },
      { ...dispatch, private: true },
      { ...dispatch, reveal: true },
    ]) {
      const rejection = await client.callTool({ name: send, arguments: args });
      expect(rejection.isError).toBe(true);
      expect(JSON.stringify(rejection)).not.toMatch(/Private|Hidden/);
    }
    // The question refers to TCP. The subtype bridge is still beyond the cutoff.
    const record = "record_probe_evidence",
      history = "get_probe_evidence";
    const retract = "retract_probe_isolation";
    for (const tool of [record, history, retract]) {
      expect(tools.find((t) => t.name === tool)).toMatchObject({
        annotations: { readOnlyHint: tool === history },
        inputSchema: { type: "object", additionalProperties: false },
        outputSchema: { type: "object", additionalProperties: false },
      });
    }
    const original = (await call(write, propose("gap", { ...proposal, parts: [core] })))
      .receipts[0];
    const dispatchCase = async (key: string, version: typeof original) => {
      const { challengeId } = (await call(write, review(key, version, [attempt]))).receipts[0];
      const ids = { versionId: version.versionId, challengeId };
      const packet = await call(send, { trackId, ...ids });
      expect(JSON.stringify(packet)).not.toMatch(
        /Hidden|Private|missingLink|failedCondition|judgment/,
      );
      return { ...ids, caseId: packet.caseId, lesson: packet.learner.lessons[0] };
    };
    const cold = await dispatchCase("case", original);
    const lookupCase = { trackId, caseId: cold.caseId };
    const citation = {
      lessonRef: cold.lesson.ref,
      ref: cold.lesson.blocks[0].ref,
      field: "markdown",
      start: 2,
      text: "network socket",
    };
    const response = "  Only if TCP is a network socket.\r\n";
    const freeze = {
      operation: "freeze",
      versionId: cold.versionId,
      challengeId: cold.challengeId,
      snapshot: late.admin.snapshot,
      response,
      isolation: "reported_fresh",
      parts: [
        { number: 1, finding: "unsupported", citations: [citation], missingLink: "TCP subtype" },
      ],
    };
    const seen = [
      "Сколько направлений у TCP-соединения?",
      "İpek opens a TCP connection. Can a message arrive before she sends a request?",
    ];
    for (const [i, stem] of seen.entries()) {
      const prior = propose("prior-" + i, { ...proposal, parts: [{ ...core, stem }] });
      const { versionId, challengeId, caseId } = await dispatchCase(
        "check-prior-" + i,
        (await call(write, prior)).receipts[0],
      );
      await call(record, {
        trackId,
        caseId,
        retryKey: "answered-" + i,
        entry: { ...freeze, versionId, challengeId },
      });
    }
    const firstArgs = { ...lookupCase, retryKey: "freeze", entry: freeze };
    const bad = await call(
      record,
      {
        ...firstArgs,
        entry: {
          ...freeze,
          parts: [{ ...freeze.parts[0], citations: [{ ...citation, text: "HiddenFuture" }] }],
        },
      },
      true,
    );
    expect(bad.error).toMatch(/visible span/);
    expect(JSON.stringify(bad)).not.toMatch(/Hidden|Private/);
    const first = await call(record, firstArgs);
    expect(await call(record, firstArgs)).toEqual(first);
    expect((await call(record, { ...firstArgs, retryKey: "replace" }, true)).error).toMatch(
      /frozen/,
    );
    const adjudicate = {
      operation: "adjudicate",
      first: first.ordinal,
      partId: core.partId,
      judgment: {
        kind: "teaching_gap",
        failedCondition: "Apply the independent directions rule to TCP.",
        target: { lessonId: lesson.id, blockId: "question", at: "before" },
      },
      reasoning: "The rule is present but its applicability is missing.",
      counterargument: "A network programmer may already know the subtype.",
    };
    const gap = await call(record, { ...lookupCase, retryKey: "judge", entry: adjudicate });
    expect((await call(history, lookupCase)).events).toMatchObject([
      { ordinal: first.ordinal, entry: { response }, eligible: true },
      { ordinal: gap.ordinal, issue: { status: "open" } },
    ]);
    for (const [tool, args] of [
      [record, firstArgs],
      [history, lookupCase],
    ] as const) {
      expect(await other.call(tool, args, true)).toEqual({ error: "Not found" });
      expect(await call(tool, { ...args, trackId: other.track.id }, true)).toEqual({
        error: "Not found",
      });
      expect((await client.callTool({ name: tool, arguments: { ...args, userId } })).isError).toBe(
        true,
      );
    }
    await call(write, review("later", only, [{ ...attempt, decision: "defect" }]));
    expect(await call(write, valid)).toEqual(decision);
    expect((await call(send, dispatch, true)).error).toMatch(/unavailable/);
    expect(await state()).toEqual(before);

    // Keep the entire Lesson vocabulary and question fixed. Only the bridge moves.
    await data.updateLesson(lesson.id, { blocks: order(true) });
    const early = await view();
    expect(early.admin.partial).toBe(false);
    expect(early.admin.snapshot).not.toBe(late.admin.snapshot);
    expect(await lint()).toEqual(lateLint);
    const revised = propose("early", {
      ...proposal,
      snapshot: early.admin.snapshot,
      parts: [core],
    });
    const {
      receipts: [earlyVersion],
    } = await call(write, revised);
    const {
      receipts: [earlyCheck],
    } = await call(write, review("again", earlyVersion, [attempt]));
    const control = await call(send, {
      trackId,
      versionId: earlyVersion.versionId,
      challengeId: earlyCheck.challengeId,
    });
    expect(control.parts).toEqual(blind.parts);
    expect(control.learner).toEqual(early.learner);
    expect(JSON.stringify(control.learner)).toContain("one kind of network socket");
    expect((await call(resume, lookup)).stale).toBe("snapshot_changed");
    const afterEdit = await state();
    const repairArgs = {
      ...lookupCase,
      retryKey: "repair",
      entry: {
        operation: "repair",
        issue: gap.ordinal,
        snapshot: early.admin.snapshot,
        change: "Move the subtype bridge before the question.",
        variant: {
          stem: "Can a TCP socket receive an independent notification before sending its next request?",
          problemFacts: "One open connection.",
          acceptance: "Accept independent inbound data.",
        },
      },
    };
    for (const stem of seen) {
      const entry = { ...repairArgs.entry, variant: { ...repairArgs.entry.variant, stem } };
      expect((await call(record, { ...repairArgs, entry }, true)).error).toMatch(/held out/);
    }
    const repair = await call(record, repairArgs);
    expect(repair.ordinal).toBe(gap.ordinal + 1);
    expect(repair.probes).toHaveLength(2);
    const tests = [];
    for (const [index, probe] of repair.probes.entries()) {
      const testCase = await dispatchCase("challenge-" + index, probe);
      const ref = { trackId, caseId: testCase.caseId };
      const again = await call(record, {
        ...ref,
        retryKey: "freeze-" + index,
        entry: {
          ...freeze,
          snapshot: early.admin.snapshot,
          versionId: testCase.versionId,
          challengeId: testCase.challengeId,
          response: "Yes. TCP is a network socket and the directions are independent.",
          parts: [
            {
              number: 1,
              finding: "supported",
              citations: [
                citation,
                {
                  ...citation,
                  ref: testCase.lesson.blocks[2].ref,
                  start: 0,
                  text: "A TCP socket is one kind of network socket.",
                },
              ],
            },
          ],
        },
      });
      await call(record, {
        ...ref,
        retryKey: "judge-" + index,
        entry: {
          ...adjudicate,
          first: again.ordinal,
          judgment: { kind: "supported" },
          reasoning: "Both inferences are now grounded.",
        },
      });
      tests.push({ ...testCase, first: again });
      const issues = await call(history, { trackId, issuesOnly: true });
      expect(issues.events).toMatchObject([
        { ordinal: gap.ordinal, eligible: false, issue: { status: index ? "rechecked" : "open" } },
      ]);
    }
    const testCase = tests[1]!;
    const ids = { trackId, versionId: testCase.versionId, challengeId: testCase.challengeId };
    const args = {
      ...ids,
      retryKey: "withdraw",
      target: { kind: "freeze", caseId: testCase.caseId, first: testCase.first.ordinal },
      commitment: testCase.first.commitment,
      isolation: "contaminated",
      reason: "The dispatch included a hint.",
      evidence: "A private receipt example appeared in the invocation log.",
    };
    expect(await other.call(retract, args, true)).toEqual({ error: "Not found" });
    expect(await other.call(retract, { ...args, trackId: other.track.id }, true)).toEqual({
      error: "Not found",
    });
    expect(await call(retract, { ...args, challengeId: crypto.randomUUID() }, true)).toEqual({
      error: "Not found",
    });
    for (const invalid of [
      { userId },
      { isolation: "verified" },
      { isolation: "reported_fresh" },
      { evidence: " " },
      { reason: "" },
      { target: { ...args.target, kind: "challenge" } },
    ]) {
      expect(
        (await client.callTool({ name: retract, arguments: { ...args, ...invalid } })).isError,
      ).toBe(true);
    }
    const card = async () => (await call("get_track_scorecard", { trackId })).teaching;
    expect(await card()).toMatchObject({
      retractions: 0,
      core: { rechecked: 1, currentSupport: 2 },
    });
    const scan = await call(indexName, { trackId });
    expect(scan.nextCursor).toBeDefined();
    const receipt = await call(retract, args);
    expect(await call(retract, args)).toEqual(receipt);
    expect((await call(retract, { ...args, reason: "Different" }, true)).error).toMatch(/Retry/);
    expect((await call(indexName, { trackId, cursor: scan.nextCursor }, true)).error).toMatch(
      /Restart/,
    );
    expect((await call(send, ids, true)).error).toMatch(/unavailable/);
    const isolation = {
      challenge: "reported_fresh",
      response: "contaminated",
      assurance: "diagnostic",
      retractions: [{ ...receipt, correction: { evidence: args.evidence, target: args.target } }],
    };
    expect(
      (await call(resume, { trackId, versionId: testCase.versionId })).challenges[0],
    ).toMatchObject({ eligible: false, isolation });
    expect((await call(history, { trackId, caseId: testCase.caseId })).events).toMatchObject([
      {
        eligible: false,
        isolation,
        entry: { isolation: "reported_fresh" },
        commitment: args.commitment,
      },
      { eligible: false, isolation, entry: { judgment: { kind: "supported" } } },
    ]);
    const issue = (await call(history, { ...lookupCase, issuesOnly: true })).events[0].issue;
    expect(issue).toMatchObject({
      status: "open",
      checks: [{ status: "supported" }, { status: "invalid", retractions: [receipt.ordinal] }],
    });
    expect(await card()).toMatchObject({
      flagshipHeld: true,
      core: {
        currentSupport: 1,
        retractedSupport: 1,
        rechecked: 0,
        recheckRequired: 1,
        preview: [issue],
      },
    });
    // A superseded disputed challenge with no packet still has its own attestation.
    const [oldCheck] = (await call(resume, old)).challenges;
    const correction = await call(retract, {
      ...args,
      retryKey: "old",
      versionId: old.versionId,
      challengeId: oldCheck.challengeId,
      commitment: oldCheck.commitment,
      target: { kind: "challenge" },
      isolation: "unknown",
    });
    expect((await call(resume, old)).challenges[0]).toMatchObject({
      challenge: { isolation: "reported_fresh" },
      isolation: { challenge: "unknown", retractions: [correction] },
      eligible: false,
    });
    expect(await call(retract, args)).toEqual(receipt);
    expect(await call(record, firstArgs)).toEqual(first);
    expect((await call(history, lookupCase)).events[0].entry.response).toBe(response);
    expect(await state()).toEqual(afterEdit);
  }, 30000);

  async function reader(cookie: string, slug: string, origin = env().origin) {
    const browser = await chromium.launch({ executablePath: chromePath() });
    onTestFinished(() => browser.close());
    const page = await browser.newPage();
    const [key, value] = cookie.split("=");
    await page.context().addCookies([{ name: key!, value: value!, url: origin }]);
    async function visit(id: string, language = "en") {
      await page.goto(
        origin + (language === "ru" ? "/ru" : "") + "/lessons/" + id + "?track=" + slug,
      );
      await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
    }
    return { page, visit };
  }

  test.runIf(!!chromePath())(
    "Lesson review matches authenticated Worker tabs before prediction and stays cold after Run",
    async () => {
      const runner = await fakeRunner();
      onTestFinished(() => runner.close());
      const app = await startBuiltServer({
        DATABASE_URL: process.env.DATABASE_URL_TEST,
        NUXT_APP_SECRET: env().sessionSecret,
        ...runner.env,
      });
      onTestFinished(() => app.close());
      const { track, topic, data, cookie, call } = await connect("review-tabs", app.origin);
      const files = [
        {
          path: "main.mjs",
          code: [
            'import { Worker } from "node:worker_threads";',
            'const worker = new Worker("./calc-worker.mjs", { workerData: 21 });',
            'worker.on("message", console.log);',
          ].join("\n"),
        },
        {
          path: "calc-worker.mjs",
          code: [
            'import { parentPort, workerData } from "node:worker_threads";',
            "parentPort.postMessage(workerData * 2);",
          ].join("\n"),
        },
      ];
      const edit = { ...program, id: "edit", mode: "edit-code", entry: "main.mjs", files };
      const predict = {
        ...edit,
        id: "predict",
        mode: "predict-output",
        prediction: "Which number does the parent print?",
        explanation: "WorkedAnswer: the parent prints the message once.",
        files: [
          files[0],
          { ...files[1], notes: [{ line: 2, text: "SecretNote: the product is 42." }] },
        ],
      };
      const lesson = (await data.createLesson({
        topicId: topic.id,
        title: "Messages",
        blocks: [edit, predict, { ...blocks[1], id: "single" }, theory("HiddenFuture")],
      }))!;
      const args = { trackId: track.id, lessonId: lesson.id, blockId: "single", side: "after" };
      const view = await call(name, args);
      const { page, visit } = await reader(cookie, track.slug, app.origin);
      await visit(lesson.id);
      const dialog = page.getByRole("dialog");
      const hidden = /Hidden|WorkedAnswer|SecretNote|Worker ready|YourGuess/;
      expect(view.admin.partial).toBe(false);
      expect(JSON.stringify(view)).not.toMatch(hidden);
      for (const [index, block] of [edit, predict].entries()) {
        const fields = view.learner.lessons[0].blocks[index].fields;
        await page.locator("#lesson-block-" + block.id + " .s-program__intro button").click();
        const tabs = dialog.getByRole("tab");
        await tabs.first().waitFor();
        expect(await tabs.allTextContents()).toEqual(["main.mjs (entry)", "calc-worker.mjs"]);
        expect(await tabs.first().getAttribute("aria-selected")).toBe("true");
        for (const [i, file] of files.entries()) {
          await tabs.nth(i).click();
          const source = dialog.locator(
            block === edit ? ".cm-line" : ".s-code__source, .s-code__line",
          );
          await source.first().waitFor();
          const code = (await source.allTextContents())
            .map((line) => line.replace(/\n$/, ""))
            .join("\n");
          expect(code).toBe(file.code);
          expect(await dialog.innerText()).not.toMatch(hidden);
          expect.soft(fields[`files[${i}].path`]).toBe(file.path);
          expect.soft(fields[`files[${i}].label`]).toBe(await tabs.nth(i).textContent());
          expect.soft(fields[`files[${i}].code`]).toBe(code);
        }
        if (block === predict) {
          expect(await dialog.innerText()).toContain(fields.prediction);
          expect(runner.requests).toEqual([]);
          await dialog.locator(".s-program__forecast textarea").fill("YourGuess");
          await dialog.locator(".s-program__run").click();
          await dialog.locator(".s-code__notes").waitFor();
          for (const shown of ["WorkedAnswer", "SecretNote", "Worker ready", "YourGuess"])
            expect(await dialog.innerText()).toContain(shown);
          expect(await call(name, args)).toEqual(view);
        }
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
      }
      await page.locator("#lesson-block-single .s-program__intro button").click();
      expect(await dialog.innerText()).not.toMatch(hidden);
      await dialog.locator(".s-program__run").click();
      await dialog.locator(".s-program__trace").waitFor();
      expect(await dialog.innerText()).toContain("HiddenReveal");
      expect(await dialog.locator(".s-code__notes").count()).toBe(0);
      await dialog.getByRole("button", { name: "Walkthrough" }).click();
      expect(await dialog.locator(".s-code__notes").innerText()).toContain("HiddenNote");
      expect(await call(name, args)).toEqual(view);
    },
    45000,
  );

  test("Lesson review pages transitive and same-Topic history without enlarging the boundary", async () => {
    const { data, track, topic, cookie, call } = await connect("review-history");
    const addTopic = (slug: string) => data.upsertTopic({ slug, title: slug, language: "en" });
    const first = await addTopic("origins");
    const mid = await addTopic("middle");
    const sibling = await addTopic("independent");
    await data.attachTopics(track.id, [sibling.slug, mid.slug, first.slug]);
    await data.addEdge(first.id, mid.id);
    await data.addEdge(mid.id, topic.id);
    const add = async (topicId: string, title: string) =>
      (await data.createLesson({ topicId, title, blocks: [theory("Explain " + title), quiz] }))!;
    const prior = [];
    for (let i = 0; i < 14; i++)
      prior.push(await add(i < 4 ? first.id : i < 7 ? mid.id : topic.id, "Stage " + i));
    const lesson = await add(topic.id, "Decision");
    const future = await add(topic.id, "HiddenFuture");
    const independent = await add(sibling.id, "HiddenSibling");
    const args = { trackId: track.id, lessonId: lesson.id, blockId: "question", side: "before" };
    const recent = await call(name, args);
    const cursor = recent.admin.nextCursor;
    const middle = await call(name, { ...args, cursor });
    const oldest = await call(name, { ...args, cursor: middle.admin.nextCursor });
    expect(await call(name, { ...args, cursor })).toEqual(middle);
    expect(oldest.admin.nextCursor).toBeUndefined();
    const pages = [oldest, middle, recent];
    expect(pages.map((p) => p.learner.lessons.length)).toEqual([2, 6, 7]);
    expect(pages.map((p) => p.admin.historyOnly)).toEqual([true, true, false]);
    expect(new Set(pages.map((p) => p.admin.snapshot)).size).toBe(3);
    for (const page of pages) {
      expect(page.admin).toMatchObject({
        partial: true,
        earlierLessonCount: 14,
        scan: recent.admin.scan,
        oversizedLessonIds: [],
      });
      expect(JSON.stringify(page)).not.toMatch(/Hidden|correctIndex|feedback/);
    }
    const order = [...prior, lesson];
    const sources = pages.flatMap((page) => page.admin.lessons);
    const shown = pages.flatMap((page) => page.learner.lessons);
    expect(sources.map((s) => s.lessonId)).toEqual(order.map((s) => s.id));
    expect(shown.at(-1).blocks).toHaveLength(1);
    if (chromePath()) {
      const { page, visit } = await reader(cookie, track.slug);
      await data.openTopic(mid.id);
      await data.openTopic(topic.id);
      // Read both sides of each page break, the two Topic joins and the cutoff.
      for (const i of [0, 1, 2, 3, 4, 6, 7, 8, 14]) {
        await visit(order[i]!.id);
        expect(await page.locator("#lesson-block-same .s-prose").innerText()).toBe(
          shown[i].blocks[0].fields.markdown,
        );
      }
    }
    const earliest = order[0]!.id;
    const selected = await call(name, { ...args, earlierLessonIds: [earliest] });
    expect(selected.learner.lessons).toEqual([shown[0], shown.at(-1)]);
    expect(selected.admin).toMatchObject({
      partial: true,
      issues: ["history_selection"],
      omittedEarlierLessons: 13,
    });
    expect(selected.admin.nextCursor).toBeUndefined();
    // Replay exactly the selected distant premise and the target, never the scan or a joined page.
    const plan = {
      trackId: track.id,
      priors: [],
      steps: [
        {
          key: "origin",
          needs: [],
          at: {
            ref: shown[0].blocks[0].ref,
            field: "markdown",
            start: 0,
            text: "Explain Stage 0",
          },
        },
        {
          key: "use",
          needs: ["origin"],
          at: {
            ref: shown.at(-1).blocks[0].ref,
            field: "markdown",
            start: 0,
            text: "Explain Decision",
          },
        },
      ],
    };
    const check = (snapshot: string, earlierLessonIds?: string[], error = false) =>
      call(
        "check_teaching_plan",
        {
          ...plan,
          reading: {
            lessonId: lesson.id,
            blockId: args.blockId,
            side: args.side,
            snapshot,
            earlierLessonIds,
          },
        },
        error,
      );
    expect(await check(selected.admin.snapshot, [earliest])).toMatchObject({
      basis: "reading",
      findings: [],
      exposureIssues: ["history_selection"],
    });
    expect(await check(recent.admin.snapshot)).toMatchObject({
      exposureIssues: ["history_limit"],
      findings: [
        { code: "unlocated", key: "origin" },
        { code: "missing_premise", key: "use", needs: "origin" },
      ],
    });
    expect((await check(selected.admin.snapshot, undefined, true)).error).toMatch(
      /Reading changed/,
    );
    expect((await check(selected.admin.snapshot, [order[1]!.id], true)).error).toMatch(
      /Reading changed/,
    );
    expect((await check(selected.admin.snapshot, [independent.id], true)).error).toMatch(
      /earlier required/,
    );
    for (const change of [
      { cursor, side: "after" },
      { cursor, language: "ru" },
      { cursor: { ...cursor, offset: cursor.offset + 1 } },
      { cursor, earlierLessonIds: [earliest] },
      ...[
        [earliest, earliest],
        [lesson.id],
        [future.id],
        [independent.id],
        [order[1]!.id, earliest],
      ].map((earlierLessonIds) => ({ earlierLessonIds })),
    ])
      expect(await call(name, { ...args, ...change }, true)).toHaveProperty("error");
    await data.updateLesson(future.id, { title: "HiddenLater" });
    expect(await call(name, { ...args, cursor })).toEqual(middle);
    await data.updateLesson(earliest, { title: "Edited" });
    expect((await check(selected.admin.snapshot, [earliest], true)).error).toMatch(
      /Reading changed/,
    );
    expect((await call(name, { ...args, cursor }, true)).error).toMatch(/Restart/);
    expect((await call(name, args)).admin.snapshot).not.toBe(recent.admin.snapshot);

    // A prior Lesson larger than a page must not hide an older explanation.
    const large = prior.at(-1)!.id;
    const blocks = ["one", "two", "three"].map((id) => ({ ...theory("ж".repeat(20000)), id }));
    await data.updateLesson(large, { blocks });
    const short = await call(name, args);
    expect(short.learner.lessons).toHaveLength(1);
    const rest = await call(name, { ...args, cursor: short.admin.nextCursor });
    expect(rest.admin).toMatchObject({ partial: true, oversizedLessonIds: [large] });
    expect(rest.learner.lessons.at(-1)).toEqual(shown.at(-3));
    expect(
      (await call(name, { ...args, lessonId: large, blockId: "three", side: "after" }, true)).error,
    ).toMatch(/96 KiB/);
  }, 45000);

  test.runIf(!!chromePath())(
    "Lesson review distinguishes drawn decisions and messages from a caption-only projection",
    async () => {
      const { track, topic, data, cookie, call } = await connect("review-diagrams");
      const diagram = (id: string, source: string) => ({
        id,
        type: "diagram",
        title: id,
        caption: "Follow the arrows.",
        source,
      });
      const lesson = (await data.createLesson({
        topicId: topic.id,
        title: "Handoff",
        blocks: [
          diagram("branch", "flowchart LR\nHiddenNode[Start] --> B{Ready?}\nB -->|yes| C(Send)"),
          diagram(
            "exchange",
            "sequenceDiagram\nparticipant HiddenA as Parent\nparticipant HiddenB as Worker\nHiddenA->>HiddenB: multiply 21\nHiddenB-->>HiddenA: send 42",
          ),
          diagram("other", "sequenceDiagram\nNote over A: Visible note"),
        ],
      }))!;
      const args = { trackId: track.id, lessonId: lesson.id, blockId: "other" };
      const before = await call(name, { ...args, side: "before" });
      const after = await call(name, { ...args, side: "after" });
      expect(before.admin.partial).toBe(false);
      expect(after.admin).toMatchObject({ partial: true, issues: ["unsupported_diagram"] });
      const [branch, exchange, other] = after.learner.lessons[0].blocks;
      expect(branch.fields.source).toBe("Start → {Ready?}\n{Ready?} → yes → ⟮Send⟯");
      expect(exchange.fields.participants).toBe("Parent\nWorker");
      expect(exchange.fields.source).toBe("Parent → Worker: multiply 21\nWorker ⇢ Parent: send 42");
      expect(other.fields).toEqual({ title: "other", caption: "Follow the arrows." });
      expect(after.admin.lessons[0].unsupportedDiagrams).toEqual([other.ref]);
      expect(JSON.stringify(after)).not.toMatch(/Hidden|flowchart|sequenceDiagram|Visible note/);
      const { page, visit } = await reader(cookie, track.slug);
      await visit(lesson.id);
      for (const [id, labels] of [
        ["branch", ["Start", "Ready?", "yes", "Send"]],
        ["exchange", ["Parent", "Worker", "multiply 21", "send 42"]],
        ["other", ["Visible note"]],
      ] as const) {
        const chart = page.locator("#lesson-block-" + id);
        await chart.scrollIntoViewIfNeeded();
        await chart.getByRole("img", { name: id, exact: true }).waitFor();
        expect(await chart.locator(".s-diagram__caption").innerText()).toBe(other.fields.caption);
        const drawn = await chart
          .locator(".s-mermaid__image")
          .evaluate(async (image: HTMLImageElement) => {
            await image.decode();
            const doc = new DOMParser().parseFromString(
              await (await fetch(image.src)).text(),
              "image/svg+xml",
            );
            return [...doc.querySelectorAll("text")].map((t) => t.textContent);
          });
        expect(drawn).toEqual(expect.arrayContaining([...labels]));
      }
    },
    45000,
  );

  test.runIf(!!chromePath())(
    "Lesson review drops a diagram claim when the translated Mermaid drawing fails",
    async () => {
      const { track, topic, data, cookie, call } = await connect(
        "review-negative",
        env().origin,
        "ru",
      );
      const trackId = track.id;
      await data.updateTrack(trackId, {
        availableLanguages: ["ru", "en"],
        translation: { language: "en", title: "Values", description: "Flow", audience: "Basic JS" },
      });
      await data.updateTopic(topic.id, { language: "en", title: "Values" });
      const diagram = (label: string) => ({
        id: "flow",
        type: "diagram",
        title: "Sign",
        caption: "Follow the value.",
        source: "flowchart LR\nA[Input] --> B(" + label + ")",
      });
      const lesson = (await data.createLesson({
        topicId: topic.id,
        title: "Значение",
        blocks: [{ ...diagram('"-2"'), title: "Знак", caption: "Проследите за значением." }],
      }))!;
      const selector = { lessonId: lesson.id, blockId: "flow", side: "after", language: "en" };
      const { page, visit } = await reader(cookie, track.slug);
      await data.setReadingLanguage(trackId, "en");
      async function inspect(label: string, drawn: boolean) {
        await data.updateLesson(lesson.id, { title: "Value", blocks: [diagram(label)] }, "en");
        await visit(lesson.id);
        const chart = page.locator("#lesson-block-flow");
        await chart.scrollIntoViewIfNeeded();
        await chart.locator(".s-diagram__notice, .s-mermaid__image").waitFor();
        expect(await chart.locator(".s-diagram__notice").count()).toBe(drawn ? 0 : 1);
        expect(await chart.locator(".s-mermaid__image").count()).toBe(drawn ? 1 : 0);
        expect(await chart.locator(".s-diagram__caption").innerText()).toBe(diagram(label).caption);
        if (drawn) {
          const labels = await chart
            .locator(".s-mermaid__image")
            .evaluate(async (image: HTMLImageElement) => {
              await image.decode();
              const svg = await (await fetch(image.src)).text();
              const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
              return [...doc.querySelectorAll("text")].map((t) => t.textContent);
            });
          expect(labels).toContain("-2");
        }
        return call(name, { trackId, ...selector });
      }
      const visible = await inspect('"-2"', true);
      const block = visible.learner.lessons[0].blocks[0];
      expect(visible.admin.partial).toBe(false);
      expect(block.fields.source).toBe("Input → ⟮-2⟯");
      const claim = { kind: "claim", ref: block.ref, field: "source", start: 9, text: "-2" };
      const propose = (snapshot: string, error = false) =>
        call(
          "record_probe_validity",
          {
            trackId,
            retryKey: crypto.randomUUID(),
            batch: {
              operation: "propose",
              entries: [
                {
                  ...selector,
                  snapshot,
                  allowedPriors: [],
                  parts: [
                    {
                      partId: "sign",
                      scope: "core",
                      aim: "Identify the sign.",
                      target: claim,
                      stem: "What sign has the value after the arrow?",
                      problemFacts: "One edge.",
                      principle: "The number is negative.",
                      acceptance: "Identify the sign and cite the value.",
                    },
                  ],
                },
              ],
            },
          },
          error,
        );
      const { versionId } = (await propose(visible.admin.snapshot)).receipts[0];
      const failed = await inspect("-2", false);
      expect.soft(failed.admin.partial).toBe(true);
      expect.soft(failed.admin.snapshot).not.toBe(visible.admin.snapshot);
      expect.soft(failed.admin.issues).toEqual(["unsupported_diagram"]);
      expect.soft(failed.admin.lessons[0].unsupportedDiagrams).toEqual([block.ref]);
      expect.soft(failed.learner.lessons[0].blocks[0].fields).toEqual({
        title: "Sign",
        caption: "Follow the value.",
      });
      expect((await propose(failed.admin.snapshot, true)).error).toMatch(/visible claim/);
      expect((await call("get_probe_validity", { trackId, versionId })).stale).toBe(
        "snapshot_changed",
      );
    },
    45000,
  );

  test.runIf(!!chromePath())(
    "Lesson review matches translated file notes and tabs, rejects a stale English history cursor",
    async () => {
      const { track, topic, data, cookie, call } = await connect(
        "review-bilingual",
        env().origin,
        "ru",
      );
      await data.updateTrack(track.id, {
        availableLanguages: ["ru", "en"],
        translation: {
          language: "en",
          title: "Runtime",
          description: "Messages",
          audience: "Basic JavaScript",
        },
      });
      await data.updateTopic(topic.id, { language: "en", title: "Messages" });
      const example = (ru: boolean, text = "Send the result.") => ({
        title: ru ? "Передача" : "Delivery",
        blocks: [
          {
            type: "code",
            language: "js",
            runtime: "node-26",
            runnable: true,
            id: "group",
            entry: "main.js",
            mode: "run-only",
            explanation: ru ? "Найдите ответ." : "Trace the reply.",
            files: [
              {
                path: "worker.js",
                code: "const n = 21;\npostMessage(n * 2);",
                notes: [{ from: 1, to: 2, text: ru ? "Отправьте результат." : text }],
              },
              { path: "main.js", code: 'new Worker("./worker.js")' },
            ],
          },
        ],
      });
      const lesson = (await data.createLesson({ topicId: topic.id, ...example(true) }))!;
      const translate = (text?: string) => data.updateLesson(lesson.id, example(false, text), "en");
      await translate();
      const { page, visit } = await reader(cookie, track.slug);
      const args = { trackId: track.id, lessonId: lesson.id, blockId: "group", side: "after" };
      for (const language of ["ru", "en"]) {
        await data.setReadingLanguage(track.id, language);
        const view = await call(name, { ...args, language });
        expect(view.admin).toMatchObject({ partial: false, readingLanguage: language });
        const fields = view.learner.lessons[0].blocks[0].fields;
        await visit(lesson.id, language);
        await page.locator("#lesson-block-group .s-program__intro button").click();
        const dialog = page.getByRole("dialog");
        const tabs = dialog.getByRole("tab");
        await tabs.first().waitFor();
        expect(await tabs.allTextContents()).toEqual([
          fields["files[0].label"],
          fields["files[1].label"],
        ]);
        expect(await tabs.nth(1).getAttribute("aria-selected")).toBe("true");
        await tabs.first().click();
        expect(await dialog.locator(".s-code__notes .s-prose").innerText()).toBe(
          fields["files[0].notes[0].text"],
        );
        expect(fields).toMatchObject({
          explanation: language === "ru" ? "Найдите ответ." : "Trace the reply.",
          "files[0].notes[0].from": "1",
          "files[0].notes[0].to": "2",
          "files[0].notes[0].text": language === "ru" ? "Отправьте результат." : "Send the result.",
        });
      }
      let last = lesson;
      for (let i = 0; i < 7; i++) {
        last = (await data.createLesson({
          topicId: topic.id,
          title: "Этап " + i,
          blocks: [theory("Дальше")],
        }))!;
        await data.updateLesson(last.id, { title: "Stage " + i, blocks: [theory("Next")] }, "en");
      }
      const end = { ...args, lessonId: last.id, blockId: "same" };
      const en = await call(name, { ...end, language: "en" });
      const ru = await call(name, end);
      const older = { ...end, language: "en", cursor: en.admin.nextCursor };
      const page1 = await call(name, older);
      expect(page1.admin).toMatchObject({
        historyOnly: true,
        partial: true,
        omittedEarlierLessons: 6,
      });
      expect(page1.learner.lessons[0].blocks[0].fields["files[0].notes[0].text"]).toBe(
        "Send the result.",
      );
      await translate("Reply.");
      await translate();
      expect((await call(name, older, true)).error).toMatch(/Restart/);
      expect(await call(name, end)).toEqual(ru);
      expect((await call(name, { ...end, language: "en" })).admin.scan).not.toBe(en.admin.scan);
    },
    45000,
  );

  test("Lesson review through Streamable HTTP masks answers at the chosen reader boundary", async () => {
    const runner = await fakeRunner();
    onTestFinished(() => runner.close());
    const app = await startBuiltServer({
      DATABASE_URL: process.env.DATABASE_URL_TEST,
      NUXT_APP_SECRET: env().sessionSecret,
      ...runner.env,
    });
    onTestFinished(() => app.close());
    const { db } = env();
    const { track, topic, data, cookie, userId, call, client, handle } = await connect(
      "review-owner",
      app.origin,
    );
    const other = await connect("review-other");
    const tool = (await client.listTools()).tools.find((t) => t.name === name);
    expect(tool?.annotations?.readOnlyHint).toBe(true);
    const prior = (await data.createLesson({
      topicId: topic.id,
      title: "Prior",
      blocks: [
        theory("Earlier rule"),
        quiz,
        { type: "theory", id: "worked", markdown: "Earlier worked answer" },
      ],
      terms: [
        {
          id: "term",
          term: "EarlierTerm",
          definition: "EarlierDefinition",
          aliases: ["HiddenAlias"],
        },
      ],
    }))!;
    const current = (await data.createLesson({
      topicId: topic.id,
      title: "Target",
      summary: "HiddenSummary",
      blocks,
      terms: [{ id: "term", term: "TargetTerm", definition: "HiddenDefinition" }],
    }))!;
    await data.createLesson({
      topicId: topic.id,
      title: "HiddenLater",
      blocks: [theory("HiddenLaterBody")],
    });
    const args = { trackId: track.id, lessonId: current.id, blockId: "question", side: "after" };
    const state = async () =>
      (
        await db.$client.query(
          `select
      (select count(*) from lesson_progress where user_id=$1) progress,
      (select count(*) from quiz_attempts where user_id=$1) attempts,
      (select count(*) from audit_runs where owner_id=$1) audits,
      (select count(*) from runner_verifications where owner_id=$1) checks,
      (select count(*) from lesson_translations where user_id=$1) translations,
      (select array_agg(xmin::text order by id) from lessons where user_id=$1) versions`,
          [userId],
        )
      ).rows;
    const start = await state();
    const original = await call("get_track_content", { trackId: track.id, exclude: ["solutions"] });
    const authorRead = JSON.stringify(original);
    for (const secret of [
      "HiddenNote",
      "HiddenChoice",
      "HiddenVariant",
      "OtherFile",
      "HiddenFutureAnswer",
      "HiddenSummary",
      "rubricHash",
      "unchecked",
    ])
      expect(authorRead).toContain(secret);
    expect(authorRead).not.toMatch(/HiddenOutput|HiddenFeedback|HiddenReason/);
    const view = await call(name, args);
    expect(await call(name, args)).toEqual(view);
    expect(view.admin).toMatchObject({
      ...args,
      version: 2,
      profile: "cold-narrow",
      partial: false,
      issues: [],
      readingLanguage: "en",
    });
    expect(JSON.stringify(view)).not.toMatch(
      /Hidden|correctIndex|feedback|expectedOutput|audit|unchecked|rubric|verification|userId/,
    );
    expect(JSON.stringify(view.learner)).not.toMatch(
      /revision|snapshot|blockId|lessonId|translation|question"|"same"/,
    );
    expect(view.learner.audience).toBe("Basic JavaScript");
    const [earlier, lesson] = view.learner.lessons;
    expect(earlier).toMatchObject({
      title: "Prior",
      terms: [{ term: "EarlierTerm", definition: "EarlierDefinition" }],
    });
    expect(earlier.blocks[1].fields).toEqual({
      "questions[0].prompt": "FirstPrompt?",
      "questions[0].code.language": "js",
      "questions[0].code.source": "show(Snippet)",
    });
    expect(earlier.blocks[2].fields.markdown).toBe("Earlier worked answer");
    expect(lesson.terms).toEqual([]);
    expect(lesson.blocks[0].ref).not.toBe(earlier.blocks[0].ref);
    expect(view.admin.lessons[0].lessonId).toBe(prior.id);
    expect(view.admin.lessons[1].blockIds[lesson.blocks[0].ref]).toBe("same");
    expect(lesson.blocks.map((b: { fields: unknown }) => b.fields)).toEqual([
      { markdown: "Ordinary rule: derive it." },
      {
        prediction: "VisiblePrediction?",
        language: "js",
        mode: "predict-output",
        code: "show(PredictionCode)",
      },
      {
        title: "GroupTitle",
        entry: "main.js",
        language: "js",
        explanation: "VisibleLead",
        mode: "run-only",
        "files[0].path": "worker.js",
        "files[0].label": "worker.js",
        "files[0].code": "OtherFile",
        "files[0].notes[0].line": "1",
        "files[0].notes[0].text": "FileNote",
        "files[1].path": "main.js",
        "files[1].label": "main.js (entry)",
        "files[1].code": "show(EntryCode)",
        "files[1].notes[0].line": "1",
        "files[1].notes[0].text": "EntryNote",
      },
      {
        beforeTitle: "OldSide",
        afterTitle: "NewSide",
        before: "Earlier",
        after: "Later",
        labels: "bad-good",
        explanation: "VisibleComparison",
      },
      {
        title: "VisibleGraph",
        caption: "VisibleCaption",
        direction: "LR",
        source: "Start → Finish",
      },
      { variant: "tip", markdown: "VisibleTip" },
      { title: "VisibleResource", host: "example.org", note: "VisibleLinkNote" },
      { title: "VisibleVideo", note: "VisibleVideoNote" },
      earlier.blocks[1].fields,
    ]);
    const cite = (key: string, field: string, text: string) => ({
      key,
      needs: [],
      at: { ref: lesson.blocks[2].ref, field, text, start: 0 },
    });
    const tabCheck = await call("check_teaching_plan", {
      trackId: track.id,
      priors: [],
      reading: {
        lessonId: current.id,
        blockId: args.blockId,
        side: args.side,
        snapshot: view.admin.snapshot,
      },
      steps: [
        cite("source", "files[0].code", "OtherFile"),
        cite("note", "files[0].notes[0].text", "FileNote"),
        cite("old-preview", "code", "show(EntryCode)"),
      ],
    });
    expect(tabCheck.findings).toEqual([{ code: "unlocated", key: "old-preview" }]);
    const before = await call(name, { ...args, side: "before" });
    expect(before.learner.lessons[1].blocks).toEqual(lesson.blocks.slice(0, -1));
    expect(before.admin.snapshot).not.toBe(view.admin.snapshot);
    const samePrefix = await call(name, { ...args, blockId: "video" });
    expect(samePrefix.learner).toEqual(before.learner);
    expect(samePrefix.admin.snapshot).not.toBe(before.admin.snapshot);
    expect(
      (await call(name, { ...args, blockId: "same", side: "before" })).learner.lessons[1].blocks,
    ).toEqual([]);
    expect(await call(name, { ...args, blockId: "absent" }, true)).toHaveProperty("error");
    expect((await client.callTool({ name, arguments: { ...args, userId } })).isError).toBe(true);
    expect(await other.call(name, args, true)).toEqual({ error: "Not found" });
    expect(await other.call(name, { ...args, trackId: other.track.id }, true)).toEqual({
      error: "Not found",
    });
    expect(await state()).toEqual(start);
    expect(runner.requests).toEqual([]);

    const api = await (await request("/api/lessons/" + current.id, cookie)).json();
    expect(JSON.stringify(api.lesson)).toMatch(/HiddenChoice/);
    expect(JSON.stringify(api.lesson)).not.toMatch(/correctIndex|HiddenOutput|HiddenFeedback/);
    expect(api.lesson.blocks[8].questions[0].prompt).toBe(
      lesson.blocks[8].fields["questions[0].prompt"],
    );
    if (chromePath()) {
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        const [key, value] = cookie.split("=");
        await page.context().addCookies([{ name: key!, value: value!, url: env().origin }]);
        await page.goto(env().origin + "/lessons/" + current.id + "?track=" + track.slug);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const feed = await page.locator(".lesson__blocks").innerText();
        for (const text of [
          "VisiblePrediction?",
          "EntryCode",
          "VisibleLead",
          "VisibleLinkNote",
          "VisibleVideoNote",
          "VisibleCaption",
          "FirstPrompt?",
          "Snippet",
          "HiddenChoice",
          "HiddenFutureAnswer",
          "HiddenDefinition",
        ])
          expect(feed).toContain(text);
        expect(feed).not.toMatch(
          /HiddenNote|HiddenReveal|OtherFile|HiddenSecond|HiddenFeedback|HiddenOutline|HiddenReask/,
        );
      } finally {
        await browser.close();
      }
    }
    await data.setTrackVisibility(track.id, "public", true);
    await other.data.enrollTrack(handle, track.slug);
    expect(await other.call("get_lesson", { id: current.id })).toHaveProperty("blocks");
    expect(await other.call(name, args, true)).toEqual({ error: "Not found" });
  }, 45000);

  test("Lesson review language follows visibility, current overlays and explicit fallbacks", async () => {
    const { data, track, topic, call } = await connect("review-language");
    const add = async (title: string) =>
      (await data.createLesson({ topicId: topic.id, title, blocks: [theory(title)] }))!;
    const first = await add("Earlier");
    const last = await add("Target");
    const args = { trackId: track.id, lessonId: last.id, blockId: "same", side: "after" };
    const read = () => call(name, { ...args, language: "ru" });
    const translate = (id: string, title: string) =>
      data.updateLesson(id, { title, blocks: [theory(title)] }, "ru");
    await translate(first.id, "Начало");
    expect((await read()).admin).toMatchObject({
      partial: true,
      available: false,
      visible: false,
      readingLanguage: "en",
      issues: ["language_unavailable"],
    });
    await data.updateTrack(track.id, {
      availableLanguages: ["en", "ru"],
      translation: {
        language: "ru",
        title: "Трек",
        description: "Задача",
        audience: "Основы языка",
      },
    });
    const hidden = await read();
    expect(hidden.admin).toMatchObject({
      partial: true,
      available: true,
      visible: false,
      issues: ["language_hidden"],
    });
    expect(JSON.stringify(hidden)).not.toContain("Начало");
    await data.updateTopic(topic.id, { language: "ru", title: "Тема" });
    const missing = await read();
    expect(missing.admin).toMatchObject({
      partial: true,
      visible: true,
      readingLanguage: "ru",
      issues: ["language_fallback"],
    });
    expect(missing.admin.lessons[1].translation).toBe("missing");
    expect(missing.learner.lessons[1].title).toBe("Target");
    await data.updateLesson(last.id, { title: "Цель" }, "ru");
    expect((await read()).admin.lessons[1].fallbacks[0]).toMatch(/\.markdown$/);
    await translate(last.id, "Цель");
    const fresh = await read();
    expect(fresh.admin.partial).toBe(false);
    expect(fresh.learner.audience).toBe("Основы языка");
    expect(fresh.admin.audienceLanguage).toBe("ru");
    const check = (audienceQuote: string, saved = false) => {
      const at = {
        ref: fresh.learner.lessons[1].blocks[0].ref,
        field: "markdown",
        start: 0,
        text: "Цель",
      };
      return call("check_teaching_plan", {
        trackId: track.id,
        priors: [{ key: "basics", audienceQuote }],
        steps: [{ key: "goal", needs: ["basics"], ...(saved && { at }) }],
        ...(saved && {
          reading: {
            lessonId: last.id,
            blockId: "same",
            side: "after",
            language: "ru",
            snapshot: fresh.admin.snapshot,
          },
        }),
      });
    };
    expect((await check("Basic JavaScript")).findings).toEqual([]);
    expect((await check("Основы языка")).findings[0].code).toBe("prior_not_quoted");
    expect((await check("Basic JavaScript", true)).findings[0].code).toBe("prior_not_quoted");
    expect((await check("Основы языка", true)).findings).toEqual([]);
    const en = await call(name, args);
    await translate(first.id, "Новое начало");
    const revised = await read();
    expect(revised.admin.snapshot).not.toBe(fresh.admin.snapshot);
    expect(revised.admin.lessons[0].revision).toBe(fresh.admin.lessons[0].revision);
    expect(await call(name, args)).toEqual(en);
    await data.updateLesson(first.id, { title: "Original changed" });
    const stale = await read();
    expect(stale.admin).toMatchObject({ partial: true, issues: ["stale_translation"] });
    expect(stale.admin.lessons[0].translation).toBe("stale");
    expect(stale.learner.lessons[0].title).toBe("Новое начало");
    expect(stale.admin.snapshot).not.toBe(revised.admin.snapshot);
  });

  test.runIf(!!chromePath())(
    "Lesson review matches the reader's rendered diagrams and list counters across Translation edits",
    async () => {
      const { data, track, topic, call, cookie } = await connect("review-rendering");
      await data.updateTrack(track.id, {
        availableLanguages: ["en", "ru"],
        translation: {
          language: "ru",
          title: "Трек",
          description: "Задача",
          audience: "Основы языка",
        },
      });
      await data.updateTopic(topic.id, { language: "ru", title: "Тема" });
      const content = (language: string, start: number, label: string, edges = 1) => {
        const ru = language === "ru";
        return {
          title: ru ? "Шаги" : "Steps",
          blocks: [
            theory(
              ru
                ? `Номера команд\n\n${start}. Открыть\n${start + 1}. Закрыть`
                : `Command numbers\n\n${start}. Open\n${start + 1}. Close`,
            ),
            {
              id: "chart",
              type: "diagram" as const,
              title: ru ? "Схема" : "Flow",
              caption: ru ? "Из очереди" : "From the queue",
              source:
                `flowchart LR\nA[${ru ? "Начало" : "Start"}] --> B[${label}]` +
                "\nA --> B".repeat(edges - 1),
            },
          ],
        };
      };
      const lesson = (await data.createLesson({
        topicId: topic.id,
        ...content("en", 10, "queue.pop()"),
      }))!;
      const translate = (start: number, label: string, edges = 1) =>
        data.updateLesson(lesson.id, content("ru", start, label, edges), "ru");
      const args = { trackId: track.id, lessonId: lesson.id, blockId: "chart", side: "after" };
      const browser = await chromium.launch({ executablePath: chromePath() });
      onTestFinished(() => browser.close());
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const [key, value] = cookie.split("=");
      const { origin } = env();
      await page.context().addCookies([{ name: key!, value: value!, url: origin }]);
      const session = await page.context().newCDPSession(page);
      async function inspect(language: string, start: number, drawn: boolean, edges = 1) {
        await data.setReadingLanguage(track.id, language);
        const view = await call(name, { ...args, language });
        const ru = language === "ru";
        await page.goto(
          origin + (ru ? "/ru" : "") + "/lessons/" + lesson.id + "?track=" + track.slug,
        );
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const chart = page.locator("#lesson-block-chart");
        await chart.scrollIntoViewIfNeeded();
        await chart.locator(".s-diagram__notice, .s-mermaid__image").waitFor();
        expect(await chart.locator(".s-diagram__notice").count()).toBe(drawn ? 0 : 1);
        const images = chart.locator(".s-mermaid__image");
        expect(await images.count()).toBe(drawn ? 1 : 0);
        if (drawn) {
          const labels = await images.evaluate(async (image: HTMLImageElement) => {
            await image.decode();
            const svg = await (await fetch(image.src)).text();
            const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
            return [...doc.querySelectorAll("text")].map((item) => item.textContent);
          });
          expect(labels).toEqual(expect.arrayContaining([ru ? "Начало" : "Start", "queue.pop()"]));
        }
        const { nodes } = await session.send("Accessibility.getFullAXTree");
        const markers = nodes
          .filter((n) => n.role?.value === "ListMarker")
          .map((n) => n.name?.value.trim());
        expect(markers).toEqual([start + ".", start + 1 + "."]);
        const [list, diagram] = view.learner.lessons[0].blocks;
        expect
          .soft(list.fields.markdown)
          .toBe(
            ru
              ? `Номера команд\n${start}. Открыть\n${start + 1}. Закрыть`
              : `Command numbers\n${start}. Open\n${start + 1}. Close`,
          );
        expect.soft(diagram.fields).toEqual({
          title: ru ? "Схема" : "Flow",
          caption: ru ? "Из очереди" : "From the queue",
          ...(drawn && {
            direction: "LR",
            source: Array(edges)
              .fill((ru ? "Начало" : "Start") + " → queue.pop()")
              .join("\n"),
          }),
        });
        expect.soft(view.admin.partial).toBe(!drawn);
        expect.soft(view.admin.issues).toEqual(drawn ? [] : ["unsupported_diagram"]);
        return view;
      }
      const en = await inspect("en", 10, false);
      await translate(10, "queue.pop()");
      const failed = await inspect("ru", 10, false);
      await translate(10, '"queue.pop()"');
      const visible = await inspect("ru", 10, true);
      await translate(20, '"queue.pop()"');
      const renumbered = await inspect("ru", 20, true);
      expect.soft(visible.admin.snapshot).not.toBe(failed.admin.snapshot);
      expect.soft(renumbered.admin.snapshot).not.toBe(visible.admin.snapshot);
      expect(renumbered.admin.lessons).toEqual(visible.admin.lessons);
      await translate(20, '"queue.pop()"', 100);
      const limit = await inspect("ru", 20, true, 100);
      await translate(20, '"queue.pop()"', 101);
      const over = await inspect("ru", 20, false);
      expect.soft(over.admin.snapshot).not.toBe(limit.admin.snapshot);
      expect(await call(name, { ...args, language: "en" })).toEqual(en);
    },
    45000,
  );

  test.runIf(!!chromePath())(
    "Lesson review preserves the enrolled reader's inline labels across Translation edits",
    async () => {
      const { data, track, topic, call, handle } = await connect("review-inline");
      await data.updateTrack(track.id, {
        availableLanguages: ["en", "ru"],
        translation: {
          language: "ru",
          title: "Трек",
          description: "Задача",
          audience: "Основы языка",
        },
      });
      await data.updateTopic(topic.id, { language: "ru", title: "Тема" });
      const a = "https://example.org/a";
      const b = "https://example.org/b";
      const lesson = (await data.createLesson({
        topicId: topic.id,
        title: "Labels",
        blocks: [theory(`![10](${a})![](${b})`)],
      }))!;
      await data.setTrackVisibility(track.id, "public", true);
      const cookie = await signIn("review-enrolled");
      const { user } = await (await request("/api/me", cookie)).json();
      const learner = forUser(env().db, user.id);
      await learner.updateProfile({ onboardedAt: new Date() });
      expect(await learner.enrollTrack(handle, track.slug)).toBeTruthy();

      const browser = await chromium.launch({ executablePath: chromePath() });
      onTestFinished(() => browser.close());
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const [key, value] = cookie.split("=");
      const { origin } = env();
      await page.context().addCookies([{ name: key!, value: value!, url: origin }]);
      const path = "/lessons/" + lesson.id + "?track=" + track.slug;
      const args = { trackId: track.id, lessonId: lesson.id, blockId: "same", side: "after" };
      async function read(language: string, expected: string, labels: string[]) {
        const view = await call(name, { ...args, language });
        await page.goto(origin + (language === "ru" ? "/ru" : "") + path);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const prose = page.locator("#lesson-block-same .s-prose");
        const links = await prose.locator("a, code").allTextContents();
        expect(links.map((label) => label.trim())).toEqual(labels);
        // The DOM does not insert whitespace between adjacent styled runs.
        expect((await prose.innerText()).replace(/\s/g, "")).toBe(
          expected.replaceAll("~~", "").replace(/[[\]\s]/g, ""),
        );
        if (expected.includes("~~"))
          expect(await prose.locator("s").allTextContents()).toEqual(["нет"]);
        expect(view.admin.partial).toBe(false);
        expect.soft(view.learner.lessons[0].blocks[0].fields.markdown).toBe(expected);
        expect(JSON.stringify(view)).not.toMatch(/Hidden|example\.org/);
        return view;
      }
      const en = await read("en", "[Image: 10][Image:]", ["Image: 10", "Image:"]);
      await learner.setReadingLanguage(track.id, "ru");
      const corpus: [string, string, string[]][] = [
        [
          `![10](${a})![21](${b})`,
          "[Изображение: 10][Изображение: 21]",
          ["Изображение: 10", "Изображение: 21"],
        ],
        [
          `![102](${a})![1](${b})`,
          "[Изображение: 102][Изображение: 1]",
          ["Изображение: 102", "Изображение: 1"],
        ],
        [
          `A![**10** и \`21\` &amp; *Я*](${a})![](${b})Z`,
          "A[Изображение: 10 и 21 & Я][Изображение:]Z",
          ["Изображение: 10 и 21 & Я", "Изображение:"],
        ],
        [`[\`x\`](${a})! A[](${b})B`, "x! AB", ["x", "x", ""]],
        [`[+](${a})[21](${b})`, "+ 21", ["+", "21"]],
        [`[10](${a})[21](${b})`, "10 21", ["10", "21"]],
        [`[102](${a})[1](${b})`, "102 1", ["102", "1"]],
        [`A\`10\`[**21**](${b})B`, "A 10 21 B", ["10", "21"]],
        [`A\`102\`[**1**](${b})B`, "A 102 1 B", ["102", "1"]],
        [
          "<https://example.com> https://example.com/visible",
          "https://example.com https://example.com/visible",
          ["https://example.com", "https://example.com/visible"],
        ],
        ["*Текст* **и** ~~нет~~ &amp; \\*  \nА\nБ", "Текст и ~~нет~~ & *\nА\nБ", []],
        [
          `![**10**][img] [далее](${b})\n\n[img]: ${a}`,
          "[Изображение: 10] далее",
          ["Изображение: 10", "далее"],
        ],
      ];
      const snapshots = new Set<string>();
      let last;
      for (const [markdown, expected, labels] of corpus) {
        await data.updateLesson(lesson.id, { title: "Подписи", blocks: [theory(markdown)] }, "ru");
        last = await read("ru", expected, labels);
        snapshots.add(last.admin.snapshot);
      }
      expect.soft(snapshots.size).toBe(corpus.length);
      const hidden = `![10][img] [далее](${a} "Hidden title")\n\n[img]: ${b} "Hidden hover"\n[unused]: ${a}/Hidden`;
      await data.updateLesson(lesson.id, { blocks: [theory(hidden)] }, "ru");
      expect(await read("ru", "[Изображение: 10] далее", ["Изображение: 10", "далее"])).toEqual(
        last,
      );
      expect(await call(name, { ...args, language: "en" })).toEqual(en);
    },
    45000,
  );
}
