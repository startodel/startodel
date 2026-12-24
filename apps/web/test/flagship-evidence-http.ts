import { expect } from "vite-plus/test";
import type { ProbeProposal } from "@startodel/core";
import { defaultsLesson, lessons } from "./flagship-fixture";

type Call = (name: string, args: Record<string, unknown>, error?: boolean) => Promise<any>;

// Scripted Russian first readings on a technically green bilingual Track.
// Keep the original and the Quiz constant. Change just the translated rule.
export async function flagshipEvidence(
  call: Call,
  trackId: string,
  lessonId: string,
  regrade: () => Promise<void>,
) {
  const track = { trackId };
  const score = () => call("get_track_scorecard", track);
  const selector = { lessonId, blockId: "check", side: "before", language: "ru" };
  const view = () => call("get_lesson_review_view", { ...track, ...selector });
  const [demo, rule, check] = defaultsLesson(true, true);
  const translate = (markdown: string) =>
    call("update_lesson", {
      id: lessonId,
      language: "ru",
      title: lessons[1]!.translated,
      expectedRevision: 1,
      blocks: [demo, { ...rule, markdown }, check],
    });
  await translate(defaultsLesson(false, true)[1].markdown);
  const baseline = await score();
  expect(baseline).toMatchObject({
    tier: "flagship",
    overallScore: 100,
    nextActions: [],
    teaching: {
      originalReview: "current",
      coreEvidence: "no_history",
      proposals: 0,
      frozenCases: 0,
      coverage: "not_established",
      continuity: { lessons: { green: 4 }, topics: { green: 2 }, track: { green: 1 } },
      exercises: { green: 4 },
      flagshipHeld: false,
    },
  });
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
  const core = {
    scope: "core" as const,
    partId: "fallback",
    target: { kind: "objective" as const, position: 2, text: "Preserve a supplied count" },
    aim: "Distinguish a supplied value from an absent one",
    stem: 'Чему равно "" ?? "Гость" и почему?',
    problemFacts: "The label is an empty string.",
    principle: "Only null or undefined triggers the default.",
    acceptance: "The empty string remains because it is supplied.",
  };
  const extension = {
    ...core,
    scope: "extension" as const,
    partId: "lazy",
    aim: "Trace side effects",
    stem: "Вызовется ли log() в 0 ?? log()? Почему?",
    problemFacts: "The default is a call.",
    principle: "The right side is evaluated only if needed.",
    acceptance: "Zero is already supplied so the call never runs.",
  };
  const variant = {
    stem: "Чему равно null ?? 5 и почему?",
    problemFacts: "A null count.",
    acceptance: "Null selects the fallback, so 5.",
  };
  async function propose(parts: ProbeProposal["parts"], language = "ru") {
    const { admin } = await call("get_lesson_review_view", { ...track, ...selector, language });
    return write("propose", {
      ...selector,
      language,
      snapshot: admin.snapshot,
      allowedPriors: ["Read a literal and a function call."],
      parts,
    });
  }
  async function challenge(versionId: string, decision = "valid") {
    const { commitment, proposal }: { commitment: string; proposal: ProbeProposal } = await call(
      "get_probe_validity",
      { ...track, versionId },
    );
    const receipt = await write("challenge", {
      versionId,
      commitment,
      isolation: "reported_fresh",
      parts: proposal.parts.map((p) => ({
        partId: p.partId,
        assumptions: p.problemFacts,
        principle: p.principle,
        decision,
        reasoning:
          decision === "defect"
            ? "The question supplies the result before asking for it."
            : decision === "uncertain"
              ? "The client label may depend on rendering beyond this expression."
              : p.acceptance,
        premiseComparison:
          decision === "defect"
            ? "Preserving the string is the very inference under test."
            : decision === "uncertain"
              ? "The expression and client behavior are unspecified."
              : "The stem specifies only the operands.",
        alternative:
          p.scope === "extension"
            ? "Eager evaluation could call log and still return zero."
            : decision === "valid"
              ? "A special case for zero could leave the other operands ambiguous."
              : "A renderer might replace empty text even if the expression preserves it.",
      })),
    });
    return { ...receipt, proposal };
  }
  async function read(versionId: string, kind: "teaching_gap" | "insufficient" | "supported") {
    const { challengeId, proposal } = await challenge(versionId);
    const packet = await call("get_probe_packet", { ...track, versionId, challengeId });
    const { caseId } = packet;
    const lesson = packet.learner.lessons.at(-1);
    const block = lesson.blocks.at(-1);
    const supported = kind === "supported";
    const partial = kind === "insufficient";
    const parts: ProbeProposal["parts"] = proposal.parts;
    const { ordinal: first } = await append(caseId, {
      operation: "freeze",
      versionId,
      challengeId,
      snapshot: proposal.snapshot,
      isolation: "reported_fresh",
      response: parts
        .map((p) =>
          partial
            ? "I can see the English fallback but cannot assess the French explanation."
            : supported
              ? p.stem === variant.stem
                ? "5, так как null даёт подстановку."
                : "Пустая строка сохранится. Это не null и не undefined."
              : p.scope === "extension"
                ? "Значение 0 ничего не говорит о вызове."
                : "Пример с нулём не объясняет, что произойдёт со строкой.",
        )
        .join("\n"),
      parts: parts.map((p, i) => ({
        number: i + 1,
        finding: partial ? "uncertain" : supported ? "supported" : "unsupported",
        citations: [
          {
            lessonRef: lesson.ref,
            ref: block.ref,
            field: "markdown",
            start: 0,
            text: block.fields.markdown,
          },
        ],
        ...(kind === "teaching_gap" && { missingLink: p.principle }),
      })),
    });
    const issues = [];
    for (const p of parts) {
      const { ordinal } = await append(caseId, {
        operation: "adjudicate",
        first,
        partId: p.partId,
        reasoning: partial
          ? "The requested language was unavailable."
          : supported
            ? p.acceptance
            : "The zero result alone leaves this premise unresolved. " + p.principle,
        counterargument: partial
          ? "The original explains the rule but cannot establish support in another language."
          : "Special rules for zero could give the same printed output.",
        judgment:
          kind === "teaching_gap"
            ? {
                kind,
                target: { lessonId, blockId: "rule", at: "block" },
                failedCondition: p.principle,
              }
            : { kind },
      });
      issues.push(ordinal);
    }
    return { caseId, issues, first };
  }
  const invalid = await propose([
    { ...core, stem: 'Если "" сохраняется, чему равно "" ?? "Гость"?' },
  ]);
  const uncertain = await propose([{ ...core, stem: "Какую подпись увидит клиент?" }]);
  expect((await challenge(invalid.versionId, "defect")).eligible).toBe(false);
  expect((await challenge(uncertain.versionId, "uncertain")).eligible).toBe(false);
  await read((await propose([core], "fr")).versionId, "insufficient");
  await read((await propose([extension])).versionId, "teaching_gap");
  expect(await score()).toMatchObject({
    tier: "flagship",
    overallScore: 100,
    teaching: {
      invalidChallenges: 1,
      uncertainChallenges: 1,
      core: { limited: 1 },
      extension: { openGaps: 1 },
      flagshipHeld: false,
    },
  });
  const mixed = await propose([core, extension]);
  const { caseId, issues } = await read(mixed.versionId, "teaching_gap");
  const code = "flagship_needs_teaching_recheck";
  const held = {
    tier: "invite_ready",
    overallScore: 94,
    uncappedScore: 100,
    dimensions: baseline.dimensions,
    editorial: { issues: [] },
    blockers: [{ code, cap: 94 }],
    nextActions: [{ code, suggestedTool: "get_probe_evidence", estimatedGain: 6 }],
  };
  expect(await score()).toMatchObject({
    ...held,
    teaching: {
      coreEvidence: "open_gap",
      flagshipHeld: true,
      core: {
        openGaps: 1,
        preview: [{ caseId, partId: core.partId, ordinal: issues[0], language: "ru" }],
      },
      extension: {
        openGaps: 2,
        preview: [{}, { caseId, partId: extension.partId, ordinal: issues[1] }],
      },
    },
  });
  const originalOnly = await call("get_track_scorecard", { ...track, targetLanguages: ["en"] });
  expect(originalOnly.teaching.core.preview[0]).toMatchObject({ caseId, language: "ru" });
  expect(originalOnly.blockers).toContainEqual(expect.objectContaining({ code }));
  await regrade();
  expect(await score()).toMatchObject(held);
  expect((await call("get_track_audit", track)).inviteReady).toBe(true);
  const guide = await call("get_guide", { mode: "author", track: trackId });
  expect(guide.nextSteps[0].why).toContain("teaching.core");
  expect((await call("read_guide", { name: "flagship-standard" })).body).toContain(code);
  await translate(rule.markdown);
  const recheck = { openGaps: 0, recheckRequired: 1, rechecked: 0 };
  expect(await score()).toMatchObject({
    ...held,
    teaching: { coreEvidence: "recheck_required", core: recheck },
  });
  const { probes } = await append(caseId, {
    operation: "repair",
    issue: issues[0],
    change: rule.markdown,
    variant,
    snapshot: (await view()).admin.snapshot,
  });
  const original = async () =>
    (await call("get_probe_evidence", { ...track, caseId, issuesOnly: true })).events[0];
  await read(probes[0].versionId, "supported");
  const pending = await original();
  expect(pending).toMatchObject({
    stale: "snapshot_changed",
    issue: { status: "open", checks: [{ status: "supported" }, { status: "pending" }] },
  });
  expect(await score()).toMatchObject({
    ...held,
    teaching: { core: { ...recheck, preview: [pending.issue] } },
  });
  await read(probes[1].versionId, "supported");
  expect((await original()).issue.status).toBe("rechecked");
  expect(await score()).toMatchObject({
    tier: "flagship",
    overallScore: 100,
    nextActions: [],
    teaching: {
      core: { rechecked: 1, currentSupport: 2 },
      extension: { recheckRequired: 2 },
      flagshipHeld: false,
    },
  });
  // Two cases on one test. Withdrawing the later one must invalidate
  // that test even when the earlier affirmative result sorts first.
  const second = await read(probes[1].versionId, "supported");
  const [freeze] = (await call("get_probe_evidence", { ...track, caseId: second.caseId })).events;
  expect(await score()).toMatchObject({
    tier: "flagship",
    teaching: { core: { rechecked: 1, currentSupport: 3 } },
  });
  const loss = await call("retract_probe_isolation", {
    ...track,
    versionId: freeze.versionId,
    challengeId: freeze.challengeId,
    commitment: freeze.commitment,
    target: { kind: "freeze", caseId: second.caseId, first: second.first },
    isolation: "unknown",
    reason: "The host may have inherited the task.",
    evidence: "Dispatch history shows a shared task and no record of the final input.",
    retryKey: "later-case",
  });
  expect((await original()).issue).toMatchObject({
    status: "open",
    checks: [{ status: "supported" }, { status: "invalid", retractions: [loss.ordinal] }],
  });
  expect(await score()).toMatchObject({
    ...held,
    teaching: { core: { ...recheck, currentSupport: 2, retractedSupport: 1 }, flagshipHeld: true },
  });
  // Restoring the very same words does not restore the checked row versions.
  await translate(rule.markdown + " Пример.");
  await translate(rule.markdown);
  await regrade();
  const reopened = await original();
  expect(reopened.issue.checks.map((c: { status: string }) => c.status)).toEqual([
    "invalid",
    "invalid",
  ]);
  expect(await score()).toMatchObject({
    ...held,
    teaching: {
      core: { ...recheck, currentSupport: 0, staleSupport: 2, preview: [reopened.issue] },
    },
  });
  const confirm = (markdown: string, error = false) =>
    call(
      "record_probe_evidence",
      {
        ...track,
        caseId,
        retryKey: "original-source",
        entry: {
          operation: "confirm_gap",
          issue: reopened.ordinal,
          commitment: reopened.commitment,
          source: { block: { type: "theory", fields: { markdown } }, neighbor: null },
          evidence:
            "The example covers zero but never states the condition for choosing a fallback.",
          counterargument: "The example might rule out a check for truthiness.",
        },
      },
      error,
    );
  expect((await confirm(rule.markdown, true)).error).toContain("original visible");
  const recorded = await confirm(defaultsLesson(false, true)[1].markdown);
  expect((await original()).issue.editorialConfirmation).toBe(recorded.ordinal);
  expect(await score()).toMatchObject(held);
}
