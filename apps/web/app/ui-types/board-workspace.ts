import {
  boardCoordinateLimit,
  boardRowSpan,
  type BoardDocument,
  type BoardOperation,
  type BoardSnapshot,
  type BoardSize,
} from "@startodel/core";
import {
  boardExpandedFootprint,
  boardShapes,
  displayContent,
  type BoardPoint,
} from "./board-scene";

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
export type BoardCardDraft = {
  kind: "node";
  id?: string;
  position: BoardPoint;
  label: string;
  explanation: string;
  role: BoardScene["nodes"][number]["kind"];
};
export type BoardElementDraft =
  | BoardCardDraft
  | {
      kind: "edge";
      id?: string;
      label: string;
      explanation: string;
      from: string;
      to: string;
      relation: BoardScene["edges"][number]["kind"];
    }
  | { kind: "step"; id?: string; label: string; targetId: string; order: string };

export type BoardDraft = BoardElementDraft | { kind: "rename"; name: string };
export type BoardDetails = { presenterNote: string };
export type BoardStatus =
  | "saved"
  | "saving"
  | "uncertain"
  | "refresh"
  | "conflict"
  | "resizeConflict"
  | "rejected"
  | "undoBlocked";

// Used by the Session scene endpoint for both SSR and browser refreshes.
// Only the presence of a private note is needed to offer the Owner its disclosure.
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
    nodes: document.nodes.map(({ id, kind, size, position: { x, y }, content }) => ({
      id,
      kind,
      position: { x, y },
      ...(size && { size: { width: size.width, height: size.height } }),
      content: displayContent(content),
      ...(content.presenterNote && { hasNote: true }),
    })),
    edges: document.edges.map(({ id, kind, from, to, content }) => ({
      id,
      kind,
      from,
      to,
      content: displayContent(content),
      ...(content.presenterNote && { hasNote: true }),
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
  if (step && !view.focus?.inspecting) view.selected = step.targetId;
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

// Only the canvas sees this transient node. Its ID is outside the document ID grammar.
// Pin the editor while a live revision moves or removes its target.
export function draftNode(draft: BoardCardDraft): BoardScene["nodes"][number] {
  return {
    id: draft.id ?? "_draft",
    kind: draft.role,
    position: draft.position,
    content: { label: "", explanation: "", evidence: { kind: "editorial" } },
  };
}

// Look for a free footprint around the centre of the current view without moving existing cards.
export function cardPosition(
  nodes: BoardScene["nodes"],
  centre: BoardPoint,
  edges: BoardScene["edges"] = [],
  role: BoardCardDraft["role"] = "note",
  measure?: (id: string) => BoardSize,
) {
  const preview = draftNode({ kind: "node", role, label: "", explanation: "", position: centre });
  // Reserve room for wrapped copy before the first keystroke. A standalone
  // question becomes a wider heading when committed.
  const { width, height } =
    role === "question" ? boardShapes([preview], []).get(preview.id)! : boardExpandedFootprint;
  const shapes = boardShapes(nodes, edges);
  const span = boardRowSpan("");
  // Read the current world boxes once, outside the placement search. The
  // draft has no DOM yet, so reserve the same row as Agent placement.
  const occupied = nodes.map(({ id, position, size, content }) => {
    const box = size ?? measure?.(id);
    return {
      ...position,
      width: box?.width ?? shapes.get(id)!.width,
      span: box ? box.height + 16 : boardRowSpan(content.label),
    };
  });
  // Try the closest available spots first, favouring the reading direction over diagonals.
  for (let ring = 0; ring <= 10; ring++) {
    for (let i = 0; i <= ring; i++)
      for (const [dx, dy] of [
        [ring, i],
        [i, ring],
        [-ring, i],
        [i, -ring],
        [ring, -i],
        [-i, ring],
        [-ring, -i],
        [-i, -ring],
      ] as const) {
        const x = Math.round(centre.x - width / 2) + dx * (width + 64);
        const y = Math.round(centre.y - height / 2) + dy * span;
        if (Math.abs(x) > boardCoordinateLimit || Math.abs(y) > boardCoordinateLimit) continue;
        if (
          occupied.every(
            (box) =>
              x + width + 16 <= box.x ||
              box.x + box.width + 16 <= x ||
              y + span <= box.y ||
              box.y + box.span <= y,
          )
        )
          return { x, y };
      }
  }
  return undefined;
}

// Each axis of the nearest free position either stays put or abuts a padded
// card boundary. Search those intersections only, in unscaled world units.
export function freeCardPosition(
  preferred: BoardPoint,
  { width, height }: BoardSize,
  occupied: readonly (BoardPoint & BoardSize)[],
): BoardPoint | undefined {
  const gap = 16;
  const xs = new Set([preferred.x]);
  const ys = new Set([preferred.y]);
  for (const box of occupied) {
    xs.add(Math.ceil(box.x + box.width + gap)).add(Math.floor(box.x - width - gap));
    ys.add(Math.ceil(box.y + box.height + gap)).add(Math.floor(box.y - height - gap));
  }
  let best: BoardPoint | undefined;
  let distance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const d = (x - preferred.x) ** 2 + (y - preferred.y) ** 2;
      if (d >= distance || Math.abs(x) > boardCoordinateLimit || Math.abs(y) > boardCoordinateLimit)
        continue;
      if (
        occupied.some(
          (box) =>
            x < box.x + box.width + gap &&
            box.x < x + width + gap &&
            y < box.y + box.height + gap &&
            box.y < y + height + gap,
        )
      )
        continue;
      if (!d) return preferred;
      best = { x, y };
      distance = d;
    }
  }
  return best;
}

// Build drafts from the display projection. Never copy a citation, note or position into a patch.
export function elementDraft(
  scene: BoardScene,
  kind: BoardElementDraft["kind"],
  id?: string,
): BoardElementDraft | undefined {
  if (kind === "node") {
    const node = scene.nodes.find((n) => n.id === id);
    if (!node) return;
    return {
      kind,
      id: node.id,
      position: { ...node.position },
      label: node.content.label,
      explanation: node.content.explanation,
      role: node.kind,
    };
  }
  if (kind === "edge") {
    const edge = scene.edges.find((e) => e.id === id);
    if (id && !edge) return;
    return {
      kind,
      id,
      label: edge?.content.label ?? "",
      explanation: edge?.content.explanation ?? "",
      from: edge?.from ?? scene.nodes[0]?.id ?? "",
      to: edge?.to ?? scene.nodes[1]?.id ?? "",
      relation: edge?.kind ?? "sequence",
    };
  }
  const i = scene.steps.findIndex((s) => s.id === id);
  const step = scene.steps[i];
  if (id && !step) return;
  return {
    kind,
    id,
    label: step?.label ?? "",
    targetId: step?.targetId ?? scene.nodes[0]?.id ?? "",
    order: String(i < 0 ? scene.steps.length : i),
  };
}

export function elementOperation(d: BoardElementDraft): BoardOperation {
  const { id } = d;
  const label = d.label.trim();
  if (d.kind === "step") {
    const fields = { label, targetId: d.targetId, index: Number(d.order) };
    return id
      ? { op: "editFocusStep", id, ...fields }
      : { op: "addFocusStep", id: "s" + crypto.randomUUID(), ...fields };
  }
  const content = { label, explanation: d.explanation.trim() };
  if (d.kind === "node")
    return id
      ? { op: "editNode", id, kind: d.role, content }
      : {
          op: "addNode",
          id: "n" + crypto.randomUUID(),
          kind: d.role,
          x: d.position.x,
          y: d.position.y,
          content: { ...content, evidence: { kind: "editorial" } },
        };
  const fields = { kind: d.relation, from: d.from, to: d.to };
  return id
    ? { op: "editEdge", id, ...fields, content }
    : {
        op: "addEdge",
        id: "e" + crypto.randomUUID(),
        ...fields,
        content: { ...content, evidence: { kind: "editorial" } },
      };
}
