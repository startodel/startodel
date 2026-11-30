/** Structural checks for one Track Graph. They do not judge whether a prerequisite is meaningful. */

export interface TrackGraphEdge {
  from: string;
  to: string;
}

export type TrackGraphIssueCode =
  | "cycle"
  | "backwards_edge"
  | "missing_prerequisite"
  | "unreachable"
  | "unknown_slug";

export type TrackGraphSeverity = "error" | "warning";

export interface TrackGraphIssue {
  code: TrackGraphIssueCode;
  severity: TrackGraphSeverity;
  /** Affected Topic Slugs. A cycle lists the path, repeating the first slug at the end. */
  slugs: string[];
  message: string;
}

export interface TrackGraphReport {
  /** False when any issue has severity error. Warnings still leave this true. */
  ok: boolean;
  issues: TrackGraphIssue[];
}

const CODE_ORDER: TrackGraphIssueCode[] = [
  "unknown_slug",
  "cycle",
  "backwards_edge",
  "missing_prerequisite",
  "unreachable",
];

function edgeKey(edge: TrackGraphEdge) {
  return `${edge.from}\0${edge.to}`;
}

function uniqueEdges(edges: readonly TrackGraphEdge[]) {
  return [...new Map(edges.map((edge) => [edgeKey(edge), edge])).values()];
}

function adjacency(edges: readonly TrackGraphEdge[]) {
  const adjacent = new Map<string, string[]>();
  for (const edge of edges) {
    const next = adjacent.get(edge.from);
    if (next) {
      if (!next.includes(edge.to)) next.push(edge.to);
    } else adjacent.set(edge.from, [edge.to]);
  }
  for (const next of adjacent.values()) next.sort((left, right) => left.localeCompare(right));
  return adjacent;
}

function rotationBefore(body: string[], candidate: number, current: number) {
  for (let offset = 0; offset < body.length; offset++) {
    const difference = body[(candidate + offset) % body.length]!.localeCompare(
      body[(current + offset) % body.length]!,
    );
    if (difference) return difference < 0;
  }
  return false;
}

function canonicalize(cycle: string[]) {
  const body = cycle.slice(0, -1);
  let start = 0;
  for (let index = 1; index < body.length; index++) {
    if (rotationBefore(body, index, start)) start = index;
  }
  const rotated = body.map((_, index) => body[(start + index) % body.length]!);
  return [...rotated, rotated[0]!];
}

function pathFrom(adjacent: Map<string, string[]>, start: string, goal: string) {
  if (start === goal) return [start];
  const previous = new Map<string, string>([[start, ""]]);
  const queue = [start];
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index]!;
    for (const next of adjacent.get(node) ?? []) {
      if (previous.has(next)) continue;
      previous.set(next, node);
      if (next === goal) {
        const path = [next];
        for (let cursor = next; cursor !== start;) {
          cursor = previous.get(cursor)!;
          path.push(cursor);
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return undefined;
}

/** One simple cycle for each edge in `starts` that lies on a cycle in `graph`. */
function cyclesThrough(graph: readonly TrackGraphEdge[], starts: readonly TrackGraphEdge[]) {
  const adjacent = adjacency(graph);
  const seen = new Set<string>();
  const cycles: string[][] = [];
  for (const edge of uniqueEdges(starts)) {
    const back = pathFrom(adjacent, edge.to, edge.from);
    if (!back) continue;
    const cycle = canonicalize([edge.from, ...back]);
    const id = cycle.join("\0");
    if (seen.has(id)) continue;
    seen.add(id);
    cycles.push(cycle);
  }
  cycles.sort((left, right) => left.join("\0").localeCompare(right.join("\0")));
  return cycles;
}

/** Cycles that use a proposed TopicEdge not already stored. Duplicate proposals are ignored. */
export function introducedCycles(
  existing: readonly TrackGraphEdge[],
  proposed: readonly TrackGraphEdge[],
) {
  const stored = new Set(existing.map(edgeKey));
  const novel = proposed.filter((edge) => !stored.has(edgeKey(edge)));
  if (!novel.length) return [];
  return cyclesThrough([...existing, ...novel], novel);
}

export function cycleRejectionMessage(cycles: readonly (readonly string[])[]) {
  return `TopicEdges form a cycle: ${cycles.map((cycle) => cycle.join(" → ")).join("; ")}.`;
}

export function checkTrackGraph(input: {
  /** Topic Slugs in Track order. */
  topics: readonly string[];
  /** TopicEdges already inside the Track, prerequisite to dependent. */
  edges: readonly TrackGraphEdge[];
  /** TopicEdges to treat as added. They are not written. */
  proposedEdges?: readonly TrackGraphEdge[];
}): TrackGraphReport {
  const topics: string[] = [];
  const position = new Map<string, number>();
  for (const slug of input.topics) {
    if (position.has(slug)) continue;
    position.set(slug, topics.length);
    topics.push(slug);
  }

  const issues: TrackGraphIssue[] = [];
  const unknown: string[] = [];
  const seenUnknown = new Set<string>();
  const accepted = new Map<string, TrackGraphEdge>();
  for (const edge of input.edges) {
    if (position.has(edge.from) && position.has(edge.to)) accepted.set(edgeKey(edge), edge);
  }
  for (const edge of input.proposedEdges ?? []) {
    for (const slug of [edge.from, edge.to]) {
      if (!position.has(slug) && !seenUnknown.has(slug)) {
        seenUnknown.add(slug);
        unknown.push(slug);
      }
    }
    if (position.has(edge.from) && position.has(edge.to)) accepted.set(edgeKey(edge), edge);
  }
  unknown.sort((left, right) => left.localeCompare(right));
  for (const slug of unknown) {
    issues.push({
      code: "unknown_slug",
      severity: "error",
      slugs: [slug],
      message: `Proposed TopicEdge references unknown slug ${slug}.`,
    });
  }

  const edges = [...accepted.values()];
  for (const cycle of cyclesThrough(edges, edges)) {
    issues.push({
      code: "cycle",
      severity: "error",
      slugs: cycle,
      message: `Cycle: ${cycle.join(" → ")}.`,
    });
  }
  for (const edge of edges) {
    if (position.get(edge.from)! <= position.get(edge.to)!) continue;
    issues.push({
      code: "backwards_edge",
      severity: "warning",
      slugs: [edge.from, edge.to],
      message: `Prerequisite ${edge.from} comes after ${edge.to} in Track order.`,
    });
  }

  const indegree = new Map(topics.map((slug) => [slug, 0]));
  for (const edge of edges) indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  for (const [index, slug] of topics.entries()) {
    if (index > 0 && indegree.get(slug) === 0) {
      issues.push({
        code: "missing_prerequisite",
        severity: "warning",
        slugs: [slug],
        message: `${slug} has no prerequisite inside the Track.`,
      });
    }
  }

  const adjacent = adjacency(edges);
  const reachable = new Set<string>();
  const queue = topics.filter((slug) => indegree.get(slug) === 0);
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index]!;
    if (reachable.has(node)) continue;
    reachable.add(node);
    for (const next of adjacent.get(node) ?? []) if (position.has(next)) queue.push(next);
  }
  for (const slug of topics) {
    if (reachable.has(slug)) continue;
    issues.push({
      code: "unreachable",
      severity: "warning",
      slugs: [slug],
      message: `${slug} is unreachable from the Track's roots.`,
    });
  }

  const severityRank = { error: 0, warning: 1 };
  issues.sort((left, right) => {
    const bySeverity = severityRank[left.severity] - severityRank[right.severity];
    if (bySeverity) return bySeverity;
    const byCode = CODE_ORDER.indexOf(left.code) - CODE_ORDER.indexOf(right.code);
    if (byCode) return byCode;
    return left.slugs.join("\0").localeCompare(right.slugs.join("\0"));
  });
  return { ok: issues.every((issue) => issue.severity !== "error"), issues };
}
