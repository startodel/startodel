import { canonicalHash, TrackProbes, type TrackProbePage } from "@startodel/core";
import { and, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import { isolations, isolationSummary } from "./probe-isolation.ts";
import { reviewBatch } from "./lesson-review-view.ts";
import { current, snapshot, states, verifiedPacket, type Reader } from "./probe-validity.ts";
import {
  probeVersions as versions,
  probeChallenges as checks,
  probeEvidence as events,
} from "./schema.ts";

// Each page is a new transaction. Bind continuation to the append-only
// register and the route, including even an edit and undo of a Translation.
// This query uses version metadata. Only current() reads the selected windows.
async function scanIdentity(tx: Connection, owner: string, trackId: string, read: Reader) {
  const { rows } = await tx.execute(sql`
    with members as (
      select m.topic_id, m.position, t.revision from track_topics m
      join topics t on t.user_id=${owner} and t.id=m.topic_id
      where m.user_id=${owner} and m.track_id=${trackId}
    )
    select
      (select count(*) from probe_versions where user_id=${owner} and track_id=${trackId}) as proposals,
      (select count(*) from probe_challenges where user_id=${owner} and track_id=${trackId}) as challenges,
      (select count(*) from probe_retractions where user_id=${owner} and track_id=${trackId}) as retractions,
      (select count(*) from probe_evidence where user_id=${owner} and track_id=${trackId}) as evidence,
      (select json_agg(m order by topic_id) from members m) as topics,
      (select json_agg(array[language,xmin::text] order by language) from track_translations
        where user_id=${owner} and track_id=${trackId}) as track_languages,
      (select json_agg(array[t.topic_id::text,t.language,t.xmin::text] order by t.topic_id,t.language)
        from topic_translations t join members m on m.topic_id=t.topic_id
        where t.user_id=${owner}) as topic_languages,
      (select json_agg(array[t.lesson_id::text,t.language,t.xmin::text] order by t.lesson_id,t.language)
        from lesson_translations t join lessons l on l.user_id=${owner} and l.id=t.lesson_id
        join members m on m.topic_id=l.topic_id where t.user_id=${owner}) as lesson_languages`);
  return canonicalHash({ kind: "probe:index:1", owner, trackId, route: read.route, rows });
}

async function list(
  tx: Connection,
  owner: string,
  { trackId, cursor }: TrackProbes,
): Promise<TrackProbePage | undefined> {
  const read = await reviewBatch(tx, owner, trackId);
  if (!read) return;
  const scan = await scanIdentity(tx, owner, trackId, read);
  const bind = (versionId: string, ordinal: number) => canonicalHash({ scan, versionId, ordinal });
  if (cursor && cursor.binding !== bind(cursor.versionId, cursor.ordinal))
    throw new RangeError(
      "Probe index changed or invalid cursor. Restart list_track_probes without cursor.",
    );

  const ordinal = sql<number>`coalesce(${checks.ordinal}, 0)`;
  const assessment = alias(events, "assessment");
  const page = await tx
    .select({
      versionId: versions.id,
      ordinal,
      check: checks,
      first: events.ordinal,
      judged: sql<
        string[]
      >`array(select distinct ${assessment.entry}->>'partId' from ${events} as assessment
      where ${assessment.userId}=${owner} and ${assessment.trackId}=${trackId}
      and ${assessment.parent}=${events.ordinal})`,
    })
    .from(versions)
    .leftJoin(
      checks,
      and(eq(checks.userId, owner), eq(checks.trackId, trackId), eq(checks.versionId, versions.id)),
    )
    .leftJoin(
      events,
      and(
        eq(events.userId, owner),
        eq(events.trackId, trackId),
        eq(events.versionId, checks.versionId),
        eq(events.challengeId, checks.id),
        eq(events.caseId, checks.caseId),
        isNull(events.parent),
      ),
    )
    .where(
      and(
        eq(versions.userId, owner),
        eq(versions.trackId, trackId),
        cursor
          ? sql`(${versions.id}, ${ordinal}) > (${cursor.versionId}::uuid, ${cursor.ordinal}::int)`
          : undefined,
      ),
    )
    .orderBy(versions.id, ordinal)
    .limit(6);
  const more = page.length > 5;
  if (more) page.pop();
  const result: TrackProbePage = { scan, rows: [] };
  if (!page.length) return result;
  const byId = await states(
    tx,
    owner,
    trackId,
    page.map((p) => p.versionId),
  );
  const reports = await isolations(
    tx,
    owner,
    trackId,
    page.flatMap((p) => (p.check ? [p.check.id] : [])),
  );
  for (const { versionId, ordinal, check, first, judged } of page) {
    const isolation = check ? isolationSummary(reports.get(check.id)!.isolation) : undefined;
    const { row, disputed, superseded } = byId.get(versionId)!;
    const { lessonId, blockId, side, language, earlierLessonIds } = row.proposal;
    const { partial } = row.exposure;
    const { reading, stale } = await current(read, row);
    const invalid = check?.caseId && reading && !verifiedPacket(check, row, reading);
    const parts = row.proposal.parts.map(({ partId, scope, aim, target }) => ({
      partId,
      scope,
      aim,
      objectivePosition: target.kind === "objective" ? target.position : undefined,
      hasJudgment: judged.includes(partId),
    }));
    let step: TrackProbePage["rows"][number]["step"];
    if (stale || invalid || disputed || superseded) step = "history";
    else if (partial || (check && !check.caseId) || isolation?.assurance === "diagnostic")
      step = "limited";
    else if (!check) step = "challenge";
    else if (!first) step = "unfrozen";
    else step = parts.some((p) => !p.hasJudgment) ? "adjudicate" : "inspect";
    result.rows.push({
      versionId,
      ordinal,
      lessonId,
      blockId,
      side,
      language,
      earlierLessonIds,
      parts,
      step,
      challengeId: check?.id,
      caseId: check?.caseId ?? undefined,
      first: first ?? undefined,
      isolation,
      partial,
      disputed,
      superseded,
      stale: invalid ? "packet_mismatch" : stale,
    });
  }
  if (more) {
    const { versionId, ordinal } = page.at(-1)!;
    result.nextCursor = { versionId, ordinal, binding: bind(versionId, ordinal) };
  }
  return result;
}

export function listTrackProbes(db: Connection, owner: string, input: TrackProbes) {
  return db.transaction((tx) => list(tx, owner, TrackProbes.parse(input)), snapshot);
}
