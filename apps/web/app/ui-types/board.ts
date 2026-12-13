import {
  studyOrder,
  satisfiesPrerequisite,
  isTopicBlocked,
  isTopicComplete,
  type TopicReading,
} from "@startodel/core";
import { Graph, layout } from "@dagrejs/dagre";

export interface BoardTopic extends TopicReading {
  id: string;
  /** A short designator such as T04. */
  tag: string;
  title: string;
  level: number;
  /** Includes prerequisites outside this Track. */
  blocked?: boolean;
}
export interface BoardEdge {
  /** The prerequisite Topic. */
  from: string;
  /** The Topic it unlocks. */
  to: string;
}
export type TopicState = "complete" | "ready" | "blocked";

export function topicStates(topics: BoardTopic[], edges: BoardEdge[]) {
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  return new Map<string, TopicState>(
    topics.map((t) => [
      t.id,
      isTopicComplete(t)
        ? "complete"
        : (t.blocked ?? isTopicBlocked(t.id, (id) => byId.get(id), edges))
          ? "blocked"
          : "ready",
    ]),
  );
}

interface Point {
  x: number;
  y: number;
}

/** Horizontal tangents let neighbouring curves meet smoothly in each free lane. */
export function traceHop(from: Point, to: Point, lane: number) {
  if (from.y === to.y) return "H" + round(to.x);
  return "C" + [lane, from.y, lane, to.y, to.x, to.y].map(round).join(" ");
}

const round = (value: number) => Math.round(value * 10) / 10;

export interface BoardLayout {
  width: number;
  height: number;
  nodes: { id: string; x: number; y: number }[];
  traces: { id: string; from: string; to: string; d: string; start: Point; end: Point }[];
}

export interface BoardOptions {
  nodeWidth?: number;
  nodeHeight?: number;
  /** The horizontal gap between ranks. Traces turn inside it. */
  rankGap?: number;
  nodeGap?: number;
  padding?: number;
}

/** Lays Topics out left to right by prerequisite depth and routes a trace for every TopicEdge. */
export function layoutBoard(
  topics: BoardTopic[],
  edges: BoardEdge[],
  { nodeWidth = 176, nodeHeight = 64, rankGap = 64, nodeGap = 20, padding = 24 }: BoardOptions = {},
): BoardLayout {
  const ids = new Set(topics.map((t) => t.id));
  const used = edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  const graph = new Graph()
    .setGraph({
      rankdir: "LR",
      nodesep: nodeGap,
      ranksep: rankGap,
      marginx: padding,
      marginy: padding,
    })
    .setDefaultEdgeLabel(() => ({}));
  for (const t of topics) graph.setNode(t.id, { width: nodeWidth, height: nodeHeight });
  for (const e of used) graph.setEdge(e.from, e.to);
  layout(graph);

  const centre = new Map(topics.map((t) => [t.id, graph.node(t.id) as Point]));
  const ranks = [...new Set([...centre.values()].map((p) => round(p.x)))].sort((a, b) => a - b);
  const rankOf = (x: number) => ranks.findIndex((rank) => Math.abs(rank - x) < 1);
  // A direct graph needs no passages between cards. Centre each stack on the
  // same axis so parallel rows line up even when a diagonal joins them.
  const direct = used.every(
    ({ from, to }) => rankOf(centre.get(to)!.x) === rankOf(centre.get(from)!.x) + 1,
  );
  const height = graph.graph().height ?? 0;
  // Reassign the occupied slots in each column, leaving long-edge passageways clear.
  for (const x of ranks) {
    const column = [...centre.values()].filter((point) => round(point.x) === x);
    const slots = column.map((point) => point.y).sort((a, b) => a - b);
    column.forEach((point, i) => {
      point.y = direct
        ? height / 2 + (i - (column.length - 1) / 2) * (nodeHeight + nodeGap)
        : slots[i]!;
    });
  }

  // Each trace is a list of waypoints: the source, one point per rank it passes, the target.
  const routes = used.map((e) => {
    const [a, b] = [centre.get(e.from)!, centre.get(e.to)!];
    const start = { x: a.x + nodeWidth / 2, y: a.y };
    const end = { x: b.x - nodeWidth / 2, y: b.y };
    const passes = ((graph.edge(e.from, e.to).points ?? []) as Point[]).filter((p) => {
      const rank = rankOf(p.x);
      return rank > rankOf(a.x) && rank < rankOf(b.x);
    });
    return { edge: e, points: [start, ...passes, end], firstRank: rankOf(a.x) };
  });

  // Dagre measures the bounds of nodes only. A bypass can run above or
  // below the outer row, so translate the entire drawing into the padded box.
  let top = 0,
    bottom = height;
  for (const { points } of routes) {
    for (const { y } of points) {
      top = Math.min(top, y - padding);
      bottom = Math.max(bottom, y + padding);
    }
  }
  for (const point of centre.values()) point.y -= top;
  for (const { points } of routes) for (const point of points) point.y -= top;

  // Fan out ports in the order of the adjacent waypoints. Keep the centre clear of corners.
  for (const side of ["from", "to"] as const) {
    const groups = new Map<string, typeof routes>();
    for (const route of routes) {
      const id = route.edge[side];
      const group = groups.get(id) ?? [];
      group.push(route);
      groups.set(id, group);
    }
    const adjacent = side === "from" ? 1 : -2;
    for (const group of groups.values()) {
      group.sort((a, b) => a.points.at(adjacent)!.y - b.points.at(adjacent)!.y);
      const pitch = Math.min(24, (nodeHeight - 36) / Math.max(1, group.length - 1));
      const portIndex = side === "from" ? 0 : -1;
      const y = group[0]!.points.at(portIndex)!.y;
      const level = group.findIndex(({ points }) => points.at(adjacent)!.y === y);
      const middle = (group.length - 1) / 2;
      const origin =
        level >= 0 && Math.max(level, group.length - 1 - level) * pitch <= nodeHeight / 2 - 18
          ? level
          : middle;
      group.forEach(({ points }, i) => {
        const port = points.at(portIndex)!;
        port.y = round(port.y + (i - origin) * pitch);
      });
    }
  }

  const traces = routes.map(({ edge, points, firstRank }) => {
    const start = points[0]!;
    const end = points.at(-1)!;
    // Keep the entire pad and arrow on straight sections of the shaft.
    const inset = Math.min(1, rankGap / 36);
    const exit = round(start.x + 8 * inset);
    let d = `M${round(start.x)} ${start.y}H${exit}`;
    points.slice(0, -1).forEach((p, hop) => {
      // Only curve in the gap between columns. Traverse a skipped rank horizontally
      // at the height Dagre reserved for the long edge.
      const left = hop === 0 ? exit : ranks[firstRank + hop]! + nodeWidth / 2;
      const next = points[hop + 1]!;
      const right = hop === points.length - 2 ? end.x - 10 * inset : next.x - nodeWidth / 2;
      d += traceHop({ x: left, y: p.y }, { x: right, y: next.y }, (left + right) / 2);
      if (hop < points.length - 2) d += "H" + round(next.x + nodeWidth / 2);
    });
    return {
      id: `${edge.from}:${edge.to}`,
      from: edge.from,
      to: edge.to,
      d: d + "H" + round(end.x),
      start,
      end,
    };
  });

  const size = graph.graph();
  return {
    width: Math.ceil(size.width ?? 0),
    height: Math.ceil(bottom - top),
    nodes: topics.map((t) => {
      const p = centre.get(t.id)!;
      return { id: t.id, x: round(p.x - nodeWidth / 2), y: round(p.y - nodeHeight / 2) };
    }),
    traces,
  };
}

/** The two part sizes. The compact one is for small decorative boards. */
export const BOARD_SIZES = {
  regular: { nodeWidth: 212, nodeHeight: 112, rankGap: 72, nodeGap: 32, padding: 28 },
  compact: { nodeWidth: 196, nodeHeight: 106, rankGap: 64, nodeGap: 32, padding: 20 },
} satisfies Record<string, Required<BoardOptions>>;

/** Everything a renderer needs: placed parts with their state, and routed traces. */
export function boardModel(
  topics: BoardTopic[],
  edges: BoardEdge[],
  options: {
    compact?: boolean;
    selected?: string;
    /** Draw the graph alone, with no Mastery and no locks. A Public Track has neither. */
    outline?: boolean;
  } = {},
) {
  const size = BOARD_SIZES[options.compact ? "compact" : "regular"];
  const board = layoutBoard(topics, edges, size);
  const states = topicStates(topics, edges);
  const byId = new Map(
    studyOrder(topics, edges).map((topic, index) => [topic.id, { topic, index }]),
  );
  return {
    size,
    width: board.width,
    height: board.height,
    parts: board.nodes.map((n) => ({
      ...n,
      ...byId.get(n.id)!,
      state: options.outline ? ("outline" as const) : states.get(n.id)!,
      selected: options.selected === n.id,
    })),
    traces: board.traces.map((t) => ({
      ...t,
      live: !options.outline && satisfiesPrerequisite(byId.get(t.from)!.topic),
      lit: options.selected === t.from || options.selected === t.to,
    })),
  };
}
export type BoardModel = ReturnType<typeof boardModel>;
