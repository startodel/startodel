import { EvidenceRegister, TrackProbePage, ProbeWrite, type ProbeProposal } from "@startodel/core";
import { expect } from "vite-plus/test";
import { controls, experiment } from "./teaching-controls";

type Call = (name: string, args: Record<string, unknown>, error?: boolean) => Promise<any>;

// The caller compares the structured and text responses on every HTTP call.
// "reported_fresh" here exercises a wire value. All responses are scripted.
export async function runTeachingReview(call: Call) {
  await call("get_guide", { mode: "author" });
  const { id: trackId } = await call("create_track", {
    title: "Where did the time go?",
    language: "en",
    audience: "Basic JavaScript functions, arrays and arithmetic. New to Node.",
    description: "Explain when other requests can run and protect the original data.",
  });
  const track = { trackId };
  const slugs = ["dispatch", "workers"];
  const ids = await call("upsert_topics", {
    topics: slugs.map((slug) => ({
      slug,
      title: slug,
      objectives: controls
        .filter((c) => c.topic === slug)
        .map((c) => c.objective)
        .concat(slug === "workers" ? ["Decide whether a Worker improves responsiveness"] : []),
    })),
  });
  await call("add_edges", { edges: [{ from: slugs[0], to: slugs[1] }] });
  await call("attach_topics_to_track", { ...track, slugs });
  const lessons = [];
  for (const [i, c] of controls.entries()) {
    const example = { id: "example", type: "theory", markdown: c.example };
    const rule = { id: "bridge", type: "theory", markdown: c.weak };
    const blocks =
      i === 4 ? [example, experiment, rule] : i === 1 ? [rule, example] : [example, rule];
    lessons.push(
      await call("create_lesson", {
        topic: c.topic,
        title: c.objective,
        language: "en",
        blocks: [...blocks, { id: "later", type: "theory", markdown: "FutureAnswer" }],
      }),
    );
  }
  const guide = await call("get_guide", { mode: "author", track: trackId });
  expect(guide.nextSteps[0].kind).toBe("teaching_review");
  const { body } = await call("read_guide", { name: "teaching-review" });
  expect(body).toContain("list_track_probes");
  const sample = ProbeWrite.parse(JSON.parse(/^```json\n([\s\S]*?)\n```$/m.exec(body)![1]!));
  if (sample.batch.operation !== "propose") throw new Error("Missing proposal");
  const pool = sample.batch.entries[0]!;
  const graph = await call("get_track_graph", track);
  expect(graph.edges).toContainEqual(
    expect.objectContaining({ fromTopicId: ids.dispatch, toTopicId: ids.workers }),
  );
  const left = await call("get_track_content", { ...track, limit: 1 });
  const right = await call("get_track_content", { ...track, limit: 1, cursor: left.nextCursor });
  expect(left.topics[0].lessons).toHaveLength(3);
  expect(right.topics[0].lessons).toHaveLength(2);
  expect(right.nextCursor).toBeUndefined();

  const task = {
    type: "exercise",
    kind: "explain",
    title: "Archive a sensor sample",
    introduction:
      "The archive needs unchanged bytes for a retry. The redactor edits a received buffer.",
    statement: {
      goal: "Choose how to send this sample and verify the retry is safe.",
      constraints: ["A duplicate is allowed."],
      requirements: ["Explain the effect of a receiver edit."],
      examples: [],
      estimatedMinutes: 5,
    },
    difficulty: "medium",
    capstone: false,
    hints: [
      { tier: "nudge", text: "Which side needs usable storage after delivery?" },
      { tier: "concept", text: "Trace the lifetime of the original bytes." },
      { tier: "near-solution", text: "Inspect one original byte after changing its counterpart." },
    ],
    rubric: ["Requires omitting the transfer list."],
    explanation: "Use a copy so redaction leaves the archive intact.",
  };
  const { id: exerciseId } = await call("create_track_exercise", {
    ...track,
    body: task,
    unlockedBy: [lessons[4].id],
    relatedLessons: [lessons[3].id],
  });
  const exercise = { exerciseId };
  const original = await call("get_track_exercise", exercise);
  expect((await call("validate_exercise", exercise)).findings).toEqual([]);
  const audit = () => call("get_track_audit", track);
  const { id: runId } = await call("start_audit_run", track);
  await call("record_subject_audits", {
    runId,
    audits: [
      {
        kind: "topic_flow",
        topicId: ids.dispatch,
        hash: left.topics[0].flowHash,
        level: "yellow",
        category: "gaps",
        comment:
          "The file read leads to a queue without establishing membership. Specify the resource before bounding waiting.",
      },
      {
        kind: "track_flow",
        ...track,
        hash: (await audit()).subjects.trackFlow.currentHash,
        level: "yellow",
        category: "gaps",
        comment:
          "The timing Topic measures delays. The Worker Topic jumps to completion without showing a main request inside worker execution. Compare timestamps.",
      },
    ],
  });
  await call("record_block_audits", {
    runId,
    audits: [
      {
        exerciseId,
        hash: original.auditHash,
        level: "yellow",
        category: "gaps",
        comment:
          "The rubric rejects transferring a duplicate. Allow either solution and require a byte check.",
      },
    ],
  });
  await call("finish_audit_run", { runId });
  const baseline = await audit();
  expect(baseline.latestRubric).toBeNull();
  expect(baseline.subjects.topicFlows[0].level).toBe("yellow");
  expect(baseline.subjects.trackFlow.level).toBe("yellow");
  expect(baseline.exercises[0].level).toBe("yellow");

  // Extend the matched pilot by one prerequisite so a distant edit can
  // invalidate a Worker check without touching either end of its local join.
  await call("upsert_topics", { topics: [{ slug: "clock", title: "Elapsed time" }] });
  await call("add_edges", { edges: [{ from: "clock", to: "dispatch" }] });
  await call("attach_topics_to_track", { ...track, slugs: ["clock", ...slugs] });
  const clock = await call("create_lesson", {
    topic: "clock",
    title: "One timeline",
    language: "en",
    blocks: [{ id: "elapsed", type: "theory", markdown: "All timestamps use a common clock." }],
  });
  const index = async (cursor?: TrackProbePage["nextCursor"]) =>
    TrackProbePage.parse(await call("list_track_probes", { ...track, cursor }));
  async function rows() {
    const all: TrackProbePage["rows"] = [];
    let cursor;
    do {
      const page = await index(cursor);
      all.push(...page.rows);
      cursor = page.nextCursor;
    } while (cursor);
    return all;
  }
  expect(await rows()).toEqual([]);
  const write = async (operation: string, entry: object) =>
    (
      await call("record_probe_validity", {
        ...track,
        retryKey: crypto.randomUUID(),
        batch: { operation, entries: [entry] },
      })
    ).receipts[0];
  const append = (caseId: string, entry: object) =>
    call("record_probe_evidence", { ...track, caseId, retryKey: crypto.randomUUID(), entry });
  const history = async (caseId: string) =>
    EvidenceRegister.parse(await call("get_probe_evidence", { ...track, caseId })).events;
  const propose = async (proposal: ProbeProposal) => (await write("propose", proposal)).versionId;
  const lookup = (versionId: string) => call("get_probe_validity", { ...track, versionId });

  for (const [i, c] of controls.entries()) {
    const lessonId = lessons[i].id;
    const selector = { lessonId, blockId: "later", side: "before" as const };
    const view = () => call("get_lesson_review_view", { ...track, ...selector });
    const before = await view();
    expect(before.admin.partial).toBe(false);
    expect(before.learner.lessons).toHaveLength(i + 2);
    const target = { kind: "objective" as const, position: i % 3, text: c.objective };
    const part = {
      partId: "decision",
      scope: i === 2 ? ("extension" as const) : ("core" as const),
      target,
      aim: i === 2 ? "Relate activity to CPU time" : c.objective,
      stem: c.stem,
      problemFacts: c.stem,
      acceptance:
        "Justify the decision using this rule and allow equivalent explanations. " + c.strong,
      principle: c.strong,
    };
    const metric = {
      ...part,
      scope: "core" as const,
      partId: "metric",
      aim: c.objective,
      stem: "In equal 2500 ms windows p99 falls from 20 to 12 ms and ELU rises from 0.24 to 0.68. How do the measures change?",
      principle: c.example,
      problemFacts: "Equal windows and sampling intervals.",
      acceptance:
        "Translate both fractions to durations. Avoid attributing an aggregate to a particular job.",
    };
    const proposal: ProbeProposal =
      i === 1
        ? { ...pool, lessonId, snapshot: before.admin.snapshot }
        : {
            ...selector,
            snapshot: before.admin.snapshot,
            allowedPriors: ["Basic JavaScript and arithmetic"],
            parts: i === 2 ? [metric, part] : [part],
          };
    const score = () => call("get_track_scorecard", track);
    const technical = await score();
    const versionId = await propose(proposal);
    const pending = (await rows()).find((r) => r.versionId === versionId)!;
    expect(pending).toMatchObject({ step: "challenge", ordinal: 0 });
    expect(pending.parts.at(-1)).toMatchObject({
      scope: part.scope,
      objectivePosition: target.position,
    });

    async function evaluate(id: string) {
      const { proposal: saved, commitment }: { proposal: ProbeProposal; commitment: string } =
        await lookup(id);
      const { challengeId } = await write("challenge", {
        versionId: id,
        commitment,
        isolation: "reported_fresh",
        parts: saved.parts.map((p) => ({
          partId: p.partId,
          assumptions: p.problemFacts,
          principle: p.principle,
          alternative:
            p.partId === "metric"
              ? "A high active share can coexist with lower p99."
              : c.alternative,
          reasoning: "Grant the principle and check the changed facts. " + p.acceptance,
          premiseComparison: "The deciding premise still needs teaching. " + p.principle,
          decision: "valid",
        })),
      });
      const packet = await call("get_probe_packet", { ...track, versionId: id, challengeId });
      const { caseId } = packet;
      const lesson = packet.learner.lessons.at(-1);
      expect(JSON.stringify(lesson)).not.toContain("FutureAnswer");
      expect(JSON.stringify(packet)).not.toMatch(/redactor|rubric|auditHash|commitment|acceptance/);
      if (i === 4) {
        expect(lesson.blocks[1].fields.code).toContain("new MessageChannel()");
        expect(lesson.blocks[1].fields).not.toHaveProperty("expectedOutput");
      }
      const missing = lesson.blocks.some(
        (b: { fields: { markdown?: string } }) => b.fields.markdown === c.weak,
      );
      const parts = saved.parts.map((p, n) => {
        const gap = missing && p.partId !== "metric";
        const text = p.partId === "metric" ? c.example : missing ? c.weak : c.strong;
        const citations = [text, ...(p.partId !== "metric" ? [c.example] : [])].map((words) => {
          const block = lesson.blocks.find(
            (b: { fields: { markdown?: string } }) => b.fields.markdown === words,
          );
          return {
            lessonRef: lesson.ref,
            ref: block.ref,
            field: "markdown",
            start: 0,
            text: words,
          };
        });
        return {
          number: n + 1,
          finding: gap ? "unsupported" : "supported",
          citations,
          ...(gap ? { missingLink: c.gap } : {}),
        };
      });
      const response = packet.parts
        .map(({ stem }: { stem: string }) => {
          if (stem === metric.stem)
            return "Sampled p99 falls while active time rises from 600 to 1700 ms. No attribution follows.";
          if (missing) return c.gap;
          return stem === c.variant ? c.transfer : c.answer;
        })
        .join("\n");
      const { ordinal: first } = await append(caseId, {
        operation: "freeze",
        versionId: id,
        challengeId,
        isolation: "reported_fresh",
        snapshot: saved.snapshot,
        parts,
        response,
      });
      let issue;
      for (const [n, p] of saved.parts.entries()) {
        const gap = parts[n]!.missingLink;
        const { ordinal } = await append(caseId, {
          operation: "adjudicate",
          first,
          partId: p.partId,
          reasoning: gap ?? p.acceptance,
          counterargument: p.partId === "metric" ? "No attribution to a cause." : c.alternative,
          judgment: gap
            ? {
                kind: "teaching_gap",
                failedCondition: gap,
                target: { lessonId, blockId: "bridge", at: "block" },
              }
            : { kind: "supported" },
        });
        if (gap) issue = ordinal;
        if (n === 0 && saved.parts.length > 1) {
          expect((await rows()).find((r) => r.caseId === caseId)).toMatchObject({
            first,
            step: "adjudicate",
            parts: [
              { scope: "core", hasJudgment: true },
              { scope: "extension", hasJudgment: false },
            ],
          });
        }
      }
      expect((await history(caseId))[0]!.entry).toMatchObject({ response, parts });
      return { caseId, issue };
    }

    const { caseId, issue } = await evaluate(versionId);
    expect((await rows()).find((r) => r.caseId === caseId)?.step).toBe("inspect");
    expect((await history(caseId)).at(-1)?.issue?.status).toBe("open");
    const measured = await score();
    expect(measured.dimensions).toEqual(technical.dimensions);
    expect(measured.teaching).toMatchObject({
      flagshipHeld: i !== 2,
      core: { openGaps: Number(i !== 2) },
      extension: { openGaps: Number(i === 2) },
    });
    expect(measured.teaching[part.scope].preview[0]).toMatchObject({
      caseId,
      ordinal: issue,
      partId: proposal.parts.at(-1)!.partId,
    });
    const checkpoint = await index();
    const change = {
      lessonId,
      expectedRevision: before.admin.lessons.at(-1).revision,
      ops: [{ op: "patch", blockId: "bridge", set: { markdown: c.strong } }],
    };
    await call("edit_lesson_blocks", { ...change, dryRun: true });
    await call("edit_lesson_blocks", change);
    if (checkpoint.nextCursor)
      expect(
        (await call("list_track_probes", { ...track, cursor: checkpoint.nextCursor }, true)).error,
      ).toMatch(/Restart/);
    const after = await view();
    expect(after.learner).toEqual(
      JSON.parse(JSON.stringify(before.learner).replace(c.weak, c.strong)),
    );
    expect((await lookup(versionId)).stale).toBe("snapshot_changed");
    expect((await rows()).find((r) => r.caseId === caseId)?.step).toBe("history");
    const { probes } = await append(caseId, {
      operation: "repair",
      issue,
      snapshot: after.admin.snapshot,
      change: c.strong,
      variant: {
        stem: c.variant,
        problemFacts: c.variant,
        acceptance: "Apply the same distinction to changed circumstances. " + c.strong,
      },
    });
    for (const [n, probe] of probes.entries()) {
      expect((await lookup(probe.versionId)).proposal.parts[0].stem).toBe(
        n ? c.variant : proposal.parts.at(-1)!.stem,
      );
      await evaluate(probe.versionId);
      const derived = (await history(caseId)).find((e) => e.ordinal === issue)!.issue!;
      expect(derived.status).toBe(n ? "rechecked" : "open");
      const { teaching } = await score();
      expect(teaching.flagshipHeld).toBe(!n && i !== 2);
      expect(teaching[part.scope].openGaps).toBe(0);
      if (!n) expect(teaching[part.scope].preview[0]).toMatchObject(derived);
    }
    // A linked repair of an extension cannot refresh a stale core case.
    if (i === 2)
      await evaluate(
        await propose({ ...proposal, snapshot: after.admin.snapshot, parts: [metric] }),
      );
  }
  // Group by case across history pages, not by the most recent receipt.
  const events: EvidenceRegister["events"] = [];
  let after;
  do {
    const page = EvidenceRegister.parse(await call("get_probe_evidence", { ...track, after }));
    events.push(...page.events);
    after = page.nextAfter;
  } while (after);
  expect(events.filter((e) => e.issue?.status === "rechecked")).toHaveLength(5);
  expect(events.filter((e) => e.entry.operation === "freeze")).toHaveLength(16);
  const complete = await rows();
  expect(complete.filter((r) => r.step === "history")).toHaveLength(5);
  expect(complete.filter((r) => r.step === "inspect")).toHaveLength(11);
  const checkpoint = await index();
  expect(checkpoint.nextCursor).toBeDefined();
  const updated = {
    ...task,
    rubric: ["Keeps the original independent and verifies it after redaction."],
    explanation:
      "Send without a list or transfer a duplicate. Compare the original with the edited byte after receipt.",
  };
  await call("update_track_exercise", {
    ...exercise,
    expectedRevision: original.revision,
    body: updated,
  });
  expect((await call("get_track_exercise", exercise)).auditHash).not.toBe(original.auditHash);
  expect((await call("validate_exercise", exercise)).findings).toEqual([]);
  expect(await index()).toEqual(checkpoint);
  const unresolved = await audit();
  expect(unresolved.subjects.trackFlow.checked).toBe(false);
  expect(unresolved.exercises[0].level).toBe("unchecked");
  expect(unresolved.latestRubric).toBeNull();

  // All five local repairs have support. The objective about responsiveness
  // is still uncovered and must survive the technical and task rechecks.
  const reread = await call("get_track_content", track);
  expect(reread.flowHash).toBe(unresolved.subjects.trackFlow.currentHash);
  const { id: next } = await call("start_audit_run", track);
  await call("record_subject_audits", {
    runId: next,
    audits: [
      {
        kind: "track_flow",
        ...track,
        hash: reread.flowHash,
        level: "yellow",
        category: "gaps",
        comment:
          "Timing to Workers still lacks a trace of a main request during Worker computation. A final message cannot demonstrate responsiveness.",
      },
    ],
  });
  await call("record_block_audits", {
    runId: next,
    audits: [
      {
        exerciseId,
        hash: (await call("get_track_exercise", exercise)).auditHash,
        level: "green",
        comment:
          "Both routes preserve the archive. Checking the original byte rejects shared storage.",
      },
    ],
  });
  await call("finish_audit_run", { runId: next });
  const result = await audit();
  expect(result.subjects.trackFlow).toMatchObject({ checked: true, level: "yellow" });
  expect(result.exercises[0].level).toBe("green");
  expect(result.latestRubric).toBeNull();
  const reviewed = await call("get_track_scorecard", track);
  expect(reviewed.teaching).toMatchObject({
    originalReview: "partial",
    frozenCases: 16,
    core: { rechecked: 4, staleSupport: 1 },
    extension: { rechecked: 1 },
    continuity: { track: { yellow: 1 } },
    exercises: { green: 1 },
    coverage: "not_established",
    flagshipHeld: false,
  });
  expect(reviewed.tier).not.toBe("flagship");
  expect(await index()).toEqual(checkpoint);
  expect((await call("get_guide", { track: trackId, mode: "author" })).nextSteps[0].kind).toBe(
    "teaching_review",
  );

  // The final held-out answer cannot be rescued by appending another
  // favorable judgment after a contrary one.
  const last = events.at(-1)!;
  if (last.entry.operation !== "adjudicate") throw new Error("Missing transfer check.");
  for (const kind of ["insufficient", "supported"])
    await append(last.caseId, {
      ...last.entry,
      judgment: { kind },
      reasoning: "Reconsider whether the receiver edit actually distinguishes the alternatives.",
    });
  const contrary = (await call("get_track_scorecard", track)).teaching;
  expect(contrary.core.recheckRequired).toBe(1);
  expect(contrary.core.preview[0].checks[1].status).toBe("contrary");

  await call("edit_lesson_blocks", {
    lessonId: clock.id,
    expectedRevision: clock.revision,
    ops: [
      {
        op: "patch",
        blockId: "elapsed",
        set: { markdown: "Read times in milliseconds since startup." },
      },
    ],
  });
  const changed = await call("get_track_scorecard", track);
  expect(changed.teaching.core).toMatchObject({ openGaps: 0, recheckRequired: 4, rechecked: 0 });
  const worker = changed.teaching.core.preview[2];
  expect(worker.target.lessonId).toBe(lessons[3].id);
  expect(worker.checks.map((c: { status: string }) => c.status)).toEqual(["invalid", "invalid"]);
  expect(worker).toMatchObject(
    (await history(worker.caseId)).find((e) => e.ordinal === worker.ordinal)!.issue!,
  );
}
