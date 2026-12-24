import {
  canonicalHash,
  collectJudgment,
  teachingEvidence,
  EvidenceHistory,
  EvidenceWrite,
  RetractProbeIsolation,
  type EvidenceBinding,
  type EvidenceEntry,
  type EvidenceRegister,
  type ProbeProposal,
  type ProbeReceipts,
} from "@startodel/core";
import { and, desc, eq, gt, inArray, isNull, max, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import { reviewBatch, type ReviewContent } from "./lesson-review-view.ts";
import {
  current,
  intactChallenge,
  proposalHash,
  propose,
  snapshot,
  states,
  verifiedPacket,
  type Reader,
  type Reading,
} from "./probe-validity.ts";
import { isolations, latestRetraction } from "./probe-isolation.ts";
import { eventHash, retract, verify } from "./probe-retractions.ts";
import {
  probeEvidence as events,
  probeChallenges as checks,
  probeVersions,
  probeRetractions as corrections,
} from "./schema.ts";

type Event = typeof events.$inferSelect;
type Freeze = Extract<EvidenceEntry, { operation: "freeze" }>;
type Assessment = Extract<EvidenceEntry, { operation: "adjudicate" }>;
type Gap = Extract<Assessment["judgment"], { kind: "teaching_gap" }>;
type Issue = NonNullable<EvidenceRegister["events"][number]["issue"]>;
const protocol = 1;
const scope = (owner: string, trackId: string) =>
  and(eq(events.userId, owner), eq(events.trackId, trackId));
const judgment = sql<string>`${events.entry}->'judgment'->>'kind'`;

function exposure({ view: { admin }, translations }: Reading) {
  const { snapshot, dependencies, requestedLanguage, readingLanguage, partial } = admin;
  return { snapshot, dependencies, requestedLanguage, readingLanguage, partial, translations };
}

// Resolve the pair of opaque refs in the dispatched projection. A Block ID
// alone is only local to its Lesson. Never search the unprojected source.
function citations(entry: Freeze, { view: { learner, admin } }: Reading, proposal: ProbeProposal) {
  if (
    entry.parts.length !== proposal.parts.length ||
    entry.parts.some((p, i) => p.number !== i + 1)
  )
    throw new RangeError("Address every numbered part once in packet order.");
  const sources = new Map<string, NonNullable<EvidenceBinding["sources"]>[number]>();
  for (const part of entry.parts) {
    for (const { lessonRef, ref, field, start, text } of part.citations) {
      const lesson = learner.lessons.find((l) => l.ref === lessonRef);
      const source = admin.lessons.find((l) => l.ref === lessonRef);
      const block = lesson?.blocks.find((b) => b.ref === ref);
      const term = lesson?.terms.find((t) => t.ref === ref);
      let value: string | undefined;
      if (block && Object.hasOwn(block.fields, field)) value = block.fields[field];
      else if (term && (field === "term" || field === "definition")) value = term[field];
      else if (lesson && ref === lessonRef && field === "title") value = lesson.title;
      if (!source || !value?.startsWith(text, start))
        throw new RangeError(
          "Expected the exact visible span at that Lesson, ref, field and UTF-16 start.",
        );
      sources.set(ref, {
        ref,
        lessonId: source.lessonId,
        blockId: source.blockIds[ref],
        termId: source.termIds[ref],
      });
    }
  }
  return [...sources.values()];
}

// Compare only what is visible at the named Block or transition. Changing a
// revision, hidden answer, sibling Block or unrelated Lesson cannot suffice.
function targetIdentity(
  { view: { learner, admin }, legacyFlowcharts }: Reading,
  { lessonId, blockId, at }: Gap["target"],
  reviewVersion = admin.version,
) {
  if (reviewVersion !== 1 && reviewVersion !== admin.version)
    throw new RangeError("Cannot compare this review profile. The gap remains open.");
  const source = admin.lessons.find((l) => l.lessonId === lessonId);
  const blocks = learner.lessons.flatMap((l) => l.blocks);
  const i = blocks.findIndex((b) => source?.blockIds[b.ref] === blockId);
  if (!source || i < 0) throw new RangeError("Expected a visible repair target in this reading.");
  const fields = (index: number) => {
    const block = blocks[index];
    if (!block) return null;
    const { type, fields } = block;
    // Compare both sides in the original profile. New tabs, notes and
    // labels are not evidence that the author changed the teaching.
    if (reviewVersion === 1 && type === "code") {
      const { title, language, explanation, prediction, entry } = fields;
      const path = Object.keys(fields).find(
        (key) => key.endsWith(".path") && fields[key] === entry,
      );
      const code = path ? fields[path.replace(/\.path$/, ".code")] : fields.code;
      if (code === undefined) throw new RangeError("Cannot identify the original preview.");
      return { type, fields: { title, language, explanation, prediction, entry, code } };
    }
    if (reviewVersion === 1 && type === "diagram") {
      const source = legacyFlowcharts.get(block.ref);
      if (!source)
        throw new RangeError("Cannot compare this diagram with v1. The gap remains open.");
      return { type, fields: { title: fields.title, caption: fields.caption, source } };
    }
    return { type, fields };
  };
  return {
    revision: source.revision,
    targetHash: canonicalHash({
      at,
      block: fields(i),
      neighbor: at === "block" ? null : fields(i + (at === "before" ? -1 : 1)),
    }),
  };
}

// v1 stored no review version. Recreate its comparison at the two
// original locations only, without exposing that old preview in a packet.
export function repairIdentity(
  reading: Reading,
  target: Gap["target"],
  before: string | undefined,
  originalVersion = 1,
) {
  const identity = targetIdentity(reading, target);
  const comparable =
    originalVersion === reading.view.admin.version
      ? identity
      : targetIdentity(reading, target, originalVersion);
  if (!before || identity.targetHash === before || comparable.targetHash === before)
    throw new RangeError("The cited Block or transition must change visibly.");
  return identity;
}

function adjudicate(entry: Assessment, first: Freeze, proposal: ProbeProposal, reading?: Reading) {
  const part = first.parts[proposal.parts.findIndex((p) => p.partId === entry.partId)];
  if (!part) throw new RangeError("Expected a part from the frozen case.");
  const { judgment } = entry;
  if (judgment.kind === "teaching_gap" || judgment.kind === "supported") {
    if (!reading || first.isolation !== "reported_fresh")
      throw new RangeError(
        "A teaching inference needs a current undisputed case and reported fresh isolation.",
      );
    if (judgment.kind === "teaching_gap") {
      if (reading.view.admin.partial || part.finding !== "unsupported" || !part.missingLink)
        throw new RangeError(
          "A gap needs a complete reading and an unsupported part with a missing link.",
        );
      return targetIdentity(reading, judgment.target);
    }
    if (part.finding !== "supported" || !part.citations.length)
      throw new RangeError("Support needs a cited, supported first finding.");
  }
  return {};
}

// Compare both operands in PostgreSQL, including stems committed before
// this rule. Pin Unicode case mapping and the ECMAScript whitespace set so
// neither the database locale nor the server process can change the result.
const whitespace = "[\t-\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+";
function normalizedStem(stem: SQL) {
  return sql`lower(trim(regexp_replace(normalize(${stem}, NFKC) collate pg_catalog.pg_unicode_fast, ${whitespace}, ' ', 'g')))`;
}

// Create the retests here, so no existing favorable packet can be attached
// retroactively. A repair never mutates the Lesson or the original proposal.
async function plan(
  tx: Connection,
  read: Reader,
  issue: Event,
  entry: Extract<EvidenceEntry, { operation: "repair" | "revise" }>,
  { proposal, exposure: originalExposure }: typeof probeVersions.$inferSelect,
  binding: EvidenceBinding,
) {
  if (issue.entry.operation !== "adjudicate")
    throw new RangeError("Expected an adjudicated issue.");
  const { partId, judgment } = issue.entry;
  const part = proposal.parts.find((p) => p.partId === partId)!;
  const { userId, trackId, versionId } = issue;
  const reading = await read(proposal);
  if (!reading) throw new RangeError("Reading unavailable.");
  const after = exposure(reading);
  const result: ProbeReceipts = { receipts: [] };
  let entries: ProbeProposal[];
  if (entry.operation === "repair") {
    if (judgment.kind !== "teaching_gap") throw new RangeError("Expected a teaching gap.");
    const before = issue.binding.exposure;
    if (
      after.partial ||
      entry.snapshot !== after.snapshot ||
      after.snapshot === before.snapshot ||
      after.requestedLanguage !== before.requestedLanguage ||
      after.readingLanguage !== before.readingLanguage
    )
      throw new RangeError("Expected a changed, complete reading in the original review language.");
    const [prior] = await tx
      .select({ binding: events.binding })
      .from(events)
      .where(
        and(
          scope(userId, trackId),
          eq(events.parent, issue.ordinal),
          sql`${events.entry}->>'operation'='repair'`,
        ),
      )
      .orderBy(desc(events.ordinal))
      .limit(1);
    if (prior && canonicalHash(prior.binding.exposure) === canonicalHash(after)) {
      // Only a lost isolation claim on a frozen test warrants replacement
      // on identical teaching. Keep the old pair and require a new variant.
      const [lost] = await tx
        .select({ id: corrections.challengeId })
        .from(corrections)
        .innerJoin(
          events,
          and(
            scope(userId, trackId),
            eq(events.challengeId, corrections.challengeId),
            isNull(events.parent),
          ),
        )
        .where(
          and(
            eq(corrections.userId, userId),
            eq(corrections.trackId, trackId),
            inArray(
              corrections.versionId,
              prior.binding.probes!.map((p) => p.versionId),
            ),
          ),
        )
        .limit(1);
      if (!lost)
        throw new RangeError(
          "A repair is already registered for this reading. Resume its retests.",
        );
    }
    const identity = repairIdentity(
      reading,
      judgment.target,
      issue.binding.targetHash,
      originalExposure.reviewVersion,
    );
    Object.assign(binding, identity);
    if (
      entry.updatedClaim &&
      (part.target.kind !== "claim" || entry.updatedClaim.ref !== part.target.ref)
    )
      throw new RangeError("Re-anchor only a changed claim in the same Block.");
    const original = { ...part, target: entry.updatedClaim ?? part.target };
    const base = { ...proposal, predecessorId: undefined, snapshot: after.snapshot };
    entries = [
      { ...base, parts: [original] },
      { ...base, parts: [{ ...original, ...entry.variant }] },
    ];
  } else {
    if (
      judgment.kind !== "probe_defect" ||
      canonicalHash(after) !== canonicalHash(issue.binding.exposure)
    )
      throw new RangeError("Revise a defective probe on unchanged material.");
    entries = [{ ...proposal, predecessorId: versionId, parts: [{ ...part, ...entry.revision }] }];
  }
  // A revision must differ from its source. A held-out variant must
  // differ from every proposal on the owned Track, even a retired one.
  const candidate = entry.operation === "repair" ? entry.variant.stem : entry.revision.stem;
  const [reuse] = await tx
    .select({ id: probeVersions.id })
    .from(probeVersions)
    .where(
      and(
        eq(probeVersions.userId, userId),
        eq(probeVersions.trackId, trackId),
        entry.operation === "revise" ? eq(probeVersions.id, versionId) : undefined,
        sql`exists (select 1 from jsonb_array_elements(${probeVersions.proposal}->'parts') p
        where ${normalizedStem(sql`p->>'stem'`)} = ${normalizedStem(sql`${candidate}::text`)})`,
      ),
    )
    .limit(1);
  if (reuse)
    throw new RangeError(
      entry.operation === "repair"
        ? "Expected a distinct question held out from earlier proposals."
        : "Expected a distinct question.",
    );
  if (!(await propose(tx, userId, trackId, read, entries, result)))
    throw new RangeError("Reading unavailable.");
  binding.exposure = after;
  binding.probes = result.receipts;
}

function receipt({ ordinal, commitment, binding }: Event) {
  return { ordinal, commitment, probes: binding.probes };
}

async function append(tx: Connection, userId: string, input: EvidenceWrite) {
  const { trackId, caseId, entry, retryKey } = input;
  const read = await reviewBatch(tx, userId, trackId, true);
  if (!read) return;
  const owned = scope(userId, trackId);
  const requestHash = canonicalHash({ kind: "evidence:request", protocol, userId, input });
  const [retry] = await tx
    .select()
    .from(events)
    .where(and(owned, eq(events.retryKey, retryKey)));
  if (retry) {
    verify(retry);
    if (retry.requestHash !== requestHash)
      throw new RangeError("Retry key already used for a different request.");
    return receipt(retry);
  }

  const parent =
    entry.operation === "freeze"
      ? null
      : entry.operation === "adjudicate"
        ? entry.first
        : entry.issue;
  const [previous] = await tx
    .select()
    .from(events)
    .where(
      and(
        owned,
        eq(events.caseId, caseId),
        parent === null ? isNull(events.parent) : eq(events.ordinal, parent),
      ),
    );
  if (previous) verify(previous);
  if (parent === null && previous)
    throw new RangeError("This case already has a frozen first response.");
  const ref = entry.operation === "freeze" ? entry : previous;
  if (!ref) return;
  const { versionId, challengeId } = ref;
  const report = (await isolations(tx, userId, trackId, [challengeId])).get(challengeId);
  if (!report || report.challenge.versionId !== versionId || report.challenge.caseId !== caseId)
    return;
  const { challenge: check, isolation } = report;
  const { row, disputed, superseded } = (await states(tx, userId, trackId, [versionId])).get(
    versionId,
  )!;
  if (proposalHash(row) !== row.commitment || !intactChallenge(check, row))
    throw new RangeError("Invalid probe commitment.");
  const { reading } = await current(read, row);
  const usable =
    reading &&
    !disputed &&
    !superseded &&
    !isolation.retractions.length &&
    verifiedPacket(check, row, reading)
      ? reading
      : undefined;
  if (!reading && !previous)
    throw new RangeError("Expected a current eligible packet and snapshot.");
  const binding: EvidenceBinding = {
    protocol,
    exposure: reading ? exposure(reading) : previous!.binding.exposure,
    proposal: row.commitment,
    challenge: check.commitment,
    packet: check.packetHash!,
  };
  if (entry.operation === "freeze") {
    if (!usable || entry.snapshot !== row.proposal.snapshot)
      throw new RangeError("Expected a current eligible packet and snapshot.");
    binding.sources = citations(entry, usable, row.proposal);
  } else if (entry.operation === "adjudicate") {
    if (previous?.entry.operation !== "freeze")
      throw new RangeError("Expected the frozen first response.");
    Object.assign(binding, adjudicate(entry, previous.entry, row.proposal, usable));
  } else if (entry.operation === "confirm_gap") {
    if (
      previous?.entry.operation !== "adjudicate" ||
      previous.entry.judgment.kind !== "teaching_gap" ||
      previous.commitment !== entry.commitment
    )
      throw new RangeError("Expected the exact teaching gap commitment.");
    // The original projection may no longer be available. Authenticate the
    // cited passage against that reading, even after a repair or supersession.
    const { at } = previous.entry.judgment.target;
    if (canonicalHash({ at, ...entry.source }) !== previous.binding.targetHash)
      throw new RangeError("Expected the original visible Block and transition.");
    if ((await confirmations(tx, userId, trackId, [entry.issue])).size)
      throw new RangeError("Editorial confirmation already recorded.");
    binding.exposure = previous.binding.exposure;
  } else {
    if (
      entry.operation === "repair" &&
      isolation.retractions.length &&
      !(await confirmations(tx, userId, trackId, [entry.issue])).size
    )
      throw new RangeError(
        "Confirm the gap from independent editorial evidence before registering a repair.",
      );
    if (
      entry.operation === "repair" &&
      (await read(row.proposal))?.view.learner.audience !== row.exposure.audience
    )
      throw new RangeError("Retest with the same Track Audience.");
    await plan(tx, read, previous!, entry, row, binding);
  }
  const [last] = await tx
    .select({ ordinal: max(events.ordinal) })
    .from(events)
    .where(owned);
  const ordinal = (last?.ordinal ?? 0) + 1;
  const record = {
    userId: check.userId,
    trackId: check.trackId,
    versionId: check.versionId,
    challengeId: check.id,
    caseId: check.caseId!,
    ordinal,
    parent,
    entry,
    binding,
    retryKey,
    requestHash,
  };
  const commitment = eventHash(record);
  const [saved] = await tx
    .insert(events)
    .values({ ...record, commitment })
    .returning();
  return receipt(saved!);
}

async function confirmations(tx: Connection, userId: string, trackId: string, issues: number[]) {
  const rows = await tx
    .select()
    .from(events)
    .where(
      and(
        scope(userId, trackId),
        inArray(events.parent, issues),
        sql`${events.entry}->>'operation'='confirm_gap'`,
      ),
    );
  return new Map(
    rows.map((row) => {
      verify(row);
      return [row.parent!, row.ordinal];
    }),
  );
}

// Retest versions contain one part. Every frozen case for a test must
// have affirmative evidence. Never pick a favorable case over a contrary
// or incomplete one, even across challenge IDs or later adjudications.
async function outcomes(tx: Connection, userId: string, trackId: string, ids: string[]) {
  if (!ids.length) return [];
  const assessment = alias(events, "assessment");
  const kind = sql<string>`${assessment.entry}->'judgment'->>'kind'`;
  const retracted = sql`exists(select 1 from ${corrections}
    where ${corrections.userId}=${userId} and ${corrections.trackId}=${trackId}
    and ${corrections.challengeId}=${events.challengeId})`;
  return tx
    .selectDistinctOn([events.versionId], {
      first: events,
      assessment,
      kind,
    })
    .from(events)
    .leftJoin(
      assessment,
      and(
        eq(assessment.userId, userId),
        eq(assessment.trackId, trackId),
        eq(assessment.parent, events.ordinal),
      ),
    )
    .where(and(scope(userId, trackId), inArray(events.versionId, ids), isNull(events.parent)))
    .orderBy(
      events.versionId,
      desc(retracted),
      sql`case when ${kind}='supported' then 2 when ${kind} is null then 1 else 0 end`,
      events.ordinal,
      assessment.ordinal,
    );
}

async function history(
  tx: Connection,
  userId: string,
  { trackId, caseId, issuesOnly, after = 0 }: EvidenceHistory,
): Promise<EvidenceRegister | undefined> {
  const read = await reviewBatch(tx, userId, trackId);
  if (!read) return;
  const owned = scope(userId, trackId);
  const retractions = await latestRetraction(tx, userId, trackId);
  const rows = await tx
    .select()
    .from(events)
    .where(
      and(
        owned,
        caseId ? eq(events.caseId, caseId) : undefined,
        gt(events.ordinal, after),
        issuesOnly
          ? sql`${judgment} in ('teaching_gap','probe_defect','disagreement','insufficient')`
          : undefined,
      ),
    )
    .orderBy(events.ordinal)
    .limit(6);
  if (!rows.length) {
    if (
      caseId &&
      !(
        await tx
          .select({ id: events.ordinal })
          .from(events)
          .where(and(owned, eq(events.caseId, caseId)))
          .limit(1)
      ).length
    )
      return;
    return { retractions, events: [] };
  }
  const page = rows.slice(0, 5);
  const result = await evaluatePage(tx, userId, trackId, read, page);
  return {
    retractions,
    events: result.events,
    nextAfter: rows.length > 5 ? page.at(-1)!.ordinal : undefined,
  };
}

// The register and the scorecard must agree even when the stale original
// and the latest repair lie on different pages.
async function evaluatePage(
  tx: Connection,
  userId: string,
  trackId: string,
  read: Reader,
  page: Event[],
) {
  const owned = scope(userId, trackId);
  const repairs = await tx
    .selectDistinctOn([events.parent])
    .from(events)
    .where(
      and(
        owned,
        inArray(
          events.parent,
          page.map((e) => e.ordinal),
        ),
        sql`${events.entry}->>'operation' in ('repair','revise')`,
      ),
    )
    .orderBy(events.parent, desc(events.ordinal));
  for (const repair of repairs) verify(repair);
  const tests = repairs.flatMap((r) => r.binding.probes ?? []);
  const testIds = tests.map((t) => t.versionId);
  const results = await outcomes(tx, userId, trackId, testIds);
  const versions = await states(tx, userId, trackId, [...testIds, ...page.map((e) => e.versionId)]);
  const cases = await isolations(tx, userId, trackId, [
    ...page.map((e) => e.challengeId),
    ...results.map((r) => r.first.challengeId),
  ]);
  const confirmed = await confirmations(
    tx,
    userId,
    trackId,
    page.map((e) => e.ordinal),
  );

  // Both the original observation and current repair are evaluated in this
  // snapshot. Staleness of the former is expected after a teaching change.
  const freshness = async (event: Event) => {
    verify(event);
    const { row, disputed, superseded } = versions.get(event.versionId)!;
    const { challenge, isolation } = cases.get(event.challengeId)!;
    const { reading, stale } = await current(read, row);
    const intact =
      reading &&
      verifiedPacket(challenge, row, reading) &&
      event.binding.proposal === row.commitment &&
      event.binding.challenge === challenge.commitment &&
      event.binding.packet === challenge.packetHash;
    return {
      stale: stale ?? (!intact ? "packet_mismatch" : undefined),
      disputed,
      superseded,
      isolation,
      eligible:
        !!intact &&
        !superseded &&
        !disputed &&
        !row.exposure.partial &&
        isolation.assurance === "self_reported" &&
        isolation.response === "reported_fresh",
    };
  };
  const recheck = async ({
    versionId,
    commitment,
  }: (typeof tests)[number]): Promise<Issue["checks"][number]> => {
    const { row, disputed, superseded } = versions.get(versionId)!;
    const found = results.find((r) => r.first.versionId === versionId);
    if (found) {
      const retractions = cases.get(found.first.challengeId)!.isolation.retractions;
      if (retractions.length) {
        verify(found.first);
        if (found.assessment) verify(found.assessment);
        return {
          versionId,
          assessment: found.assessment?.ordinal,
          status: "invalid",
          retractions: retractions.map((r) => r.ordinal),
        };
      }
    }
    if (disputed || superseded || row.commitment !== commitment || (await current(read, row)).stale)
      return { versionId, status: "invalid" };
    if (!found) return { versionId, status: "pending" };
    const { first, kind } = found;
    if (found.assessment) verify(found.assessment);
    const assessment = found.assessment?.ordinal;
    if (!(await freshness(first)).eligible) return { versionId, assessment, status: "invalid" };
    return {
      versionId,
      assessment,
      status: !assessment ? "pending" : kind === "supported" ? "supported" : "contrary",
    };
  };

  const result: Pick<EvidenceRegister, "events"> = { events: [] };
  for (const event of page) {
    const { ordinal, caseId, versionId, challengeId, createdAt, commitment, entry, binding } =
      event;
    const status = await freshness(event);
    let issue: Issue | undefined;
    if (
      entry.operation === "adjudicate" &&
      entry.judgment.kind !== "supported" &&
      entry.judgment.kind !== "reviewer_error"
    ) {
      const repair = repairs.find((r) => r.parent === ordinal);
      const checks: Issue["checks"] = [];
      for (const test of repair?.binding.probes ?? []) checks.push(await recheck(test));
      const editorialConfirmation = confirmed.get(ordinal);
      const unknown =
        entry.judgment.kind === "teaching_gap" &&
        status.isolation.retractions.length > 0 &&
        !editorialConfirmation;
      const suspended =
        entry.judgment.kind === "disagreement" ||
        (entry.judgment.kind === "teaching_gap" && status.disputed && !editorialConfirmation);
      const supported =
        checks.length === (entry.judgment.kind === "probe_defect" ? 1 : 2) &&
        checks.every((c) => c.status === "supported");
      issue = {
        status: unknown ? "unknown" : suspended ? "suspended" : supported ? "rechecked" : "open",
        editorialConfirmation,
        latestRepair: repair?.ordinal,
        checks,
      };
    }
    result.events.push({
      protocol,
      ordinal,
      caseId,
      versionId,
      challengeId,
      createdAt: createdAt.toISOString(),
      commitment,
      entry,
      binding,
      ...status,
      issue,
    });
  }
  return { ...result, versions };
}

// Keep the scorecard read in its caller's repeatable snapshot. A bounded
// preview must never bound the decision. Scan judgments by the Owner/Track
// ordinal index, without materializing the full response history.
export async function scorecardEvidence(
  tx: Connection,
  userId: string,
  trackId: string,
  content: ReviewContent,
) {
  const summary = teachingEvidence();
  const [inventory] = await tx
    .select({
      proposals: sql<number>`count(*)::int`,
      invalidChallenges: sql<number>`(select count(*)::int from ${checks}
      where ${checks.userId}=${userId} and ${checks.trackId}=${trackId}
        and ${checks.challenge}->'parts' @> '[{"decision":"defect"}]')`,
      uncertainChallenges: sql<number>`(select count(*)::int from ${checks}
      where ${checks.userId}=${userId} and ${checks.trackId}=${trackId}
        and ${checks.challenge}->'parts' @> '[{"decision":"uncertain"}]')`,
      retractions: sql<number>`(select count(*)::int from ${corrections}
        where ${corrections.userId}=${userId} and ${corrections.trackId}=${trackId})`,
      frozenCases: sql<number>`(select count(*)::int from ${events}
      where ${events.userId}=${userId} and ${events.trackId}=${trackId} and ${events.parent} is null)`,
    })
    .from(probeVersions)
    .where(and(eq(probeVersions.userId, userId), eq(probeVersions.trackId, trackId)));
  Object.assign(summary, inventory);
  if (!summary.frozenCases) return summary;
  const read = await reviewBatch(tx, userId, trackId, false, content);
  if (!read) throw new RangeError("Track unavailable.");
  const batchSize = 32;
  let after = 0;
  for (;;) {
    const page = await tx
      .select()
      .from(events)
      .where(
        and(
          scope(userId, trackId),
          gt(events.ordinal, after),
          sql`${events.entry}->>'operation'='adjudicate'`,
        ),
      )
      .orderBy(events.ordinal)
      .limit(batchSize);
    if (!page.length) break;
    const result = await evaluatePage(tx, userId, trackId, read, page);
    for (const event of result.events)
      collectJudgment(summary, event, result.versions.get(event.versionId)!.row.proposal);
    if (page.length < batchSize) break;
    after = page.at(-1)!.ordinal;
  }
  return summary;
}

export function evidenceForOwner(db: Connection, userId: string) {
  return {
    retractProbeIsolation(input: RetractProbeIsolation) {
      return db.transaction((tx) => retract(tx, userId, RetractProbeIsolation.parse(input)));
    },
    recordProbeEvidence(input: EvidenceWrite) {
      return db.transaction((tx) => append(tx, userId, EvidenceWrite.parse(input)));
    },
    getProbeEvidence(input: EvidenceHistory) {
      return db.transaction((tx) => history(tx, userId, EvidenceHistory.parse(input)), snapshot);
    },
  };
}
