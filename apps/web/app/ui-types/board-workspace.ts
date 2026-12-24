import type { BoardDocument, BoardSnapshot } from "@startodel/core";
import { boardFootprint, boardShapes, displayContent, type BoardPoint } from "./board-scene";

export type BoardSummary = { id: string; name: string; updatedAt: string };
export type BoardListing = {
  items: BoardSummary[];
  more: boolean;
  loading: boolean;
  failed: boolean;
};
export type BoardPublications = {
  items: { revision: number; versionId: string }[];
  accepted: boolean;
  preview: { revision: number; review: string; snapshot: BoardSnapshot } | null;
};
export type BoardShareAction = { review: string; agree: boolean } | { versionId: string };
export type BoardSharing = {
  links?: BoardPublications;
  busy: boolean;
  problem?: "stale" | "failed";
};
export type BoardView = {
  selected?: string;
  viewport?: BoardPoint & { zoom: number };
  focus?: { stepId: string; inspecting?: boolean; overview?: BoardPoint & { zoom: number } };
};
export type BoardDraft =
  | { kind: "rename"; name: string }
  | { kind: "note"; label: string; explanation: string };
export type BoardDetails = BoardDocument["nodes"][number]["content"];
export type BoardStatus =
  | "saved"
  | "saving"
  | "uncertain"
  | "refresh"
  | "conflict"
  | "rejected"
  | "undoBlocked";

// Only this projection enters the Nuxt payload. Owner citations and notes stay out of the scene.
export function boardScene({
  id,
  name,
  revision,
  document,
}: {
  id: string;
  name: string;
  revision: number;
  document: BoardDocument;
}) {
  return {
    id,
    name,
    revision,
    nodes: document.nodes.map(({ id, kind, position: { x, y }, content }) => ({
      id,
      kind,
      position: { x, y },
      content: displayContent(content),
    })),
    edges: document.edges.map(({ id, kind, from, to, content }) => ({
      id,
      kind,
      from,
      to,
      content: displayContent(content),
    })),
    steps: document.focusSteps.map(({ id, label, targetId }) => ({ id, label, targetId })),
  };
}
export type BoardScene = ReturnType<typeof boardScene>;

// The workspace renderer needs a neutral marker. Evidence is never in the wire format.
export function publishedScene(id: string, snapshot: BoardSnapshot): BoardScene {
  const evidence = { kind: "editorial" } as const;
  return {
    id,
    revision: 0,
    name: snapshot.name,
    steps: snapshot.steps,
    nodes: snapshot.nodes.map((node) => ({ ...node, content: { ...node.content, evidence } })),
    edges: snapshot.edges.map((edge) => ({ ...edge, content: { ...edge.content, evidence } })),
  };
}

export function reconcileBoardView(view: BoardView, scene: BoardScene) {
  const step = scene.steps.find((s) => s.id === view.focus?.stepId);
  if (view.focus && !step) {
    if (!view.focus.inspecting) view.selected = undefined;
    view.focus = undefined;
  }
  if (
    view.selected &&
    ![...scene.nodes, ...scene.edges].some((item) => item.id === view.selected)
  ) {
    view.selected = step?.targetId;
    if (view.focus) view.focus.inspecting = false;
  }
}

// Look for a free footprint around the centre of the current view without moving existing cards.
export function notePosition(
  nodes: BoardScene["nodes"],
  centre: BoardPoint,
  edges: BoardScene["edges"] = [],
) {
  const { width, height } = boardFootprint;
  const shapes = boardShapes(nodes, edges);
  for (let ring = 0; ring <= 10; ring++) {
    for (let i = -ring; i <= ring; i++)
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const x = Math.round(centre.x - width / 2) + i * (width + 64);
        const y = Math.round(centre.y - height / 2) + j * (height + 56);
        if (Math.abs(x) > 50000 || Math.abs(y) > 50000) continue;
        if (
          nodes.every(({ id, position: p }) => {
            const box = shapes.get(id)!;
            return (
              x + width + 16 <= p.x ||
              p.x + box.width + 16 <= x ||
              y + height + 16 <= p.y ||
              p.y + box.height + 16 <= y
            );
          })
        )
          return { x, y };
      }
  }
  return undefined;
}
