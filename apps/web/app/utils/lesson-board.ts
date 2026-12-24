import { BoardVersionId } from "@startodel/core";
import { boardRoutes, boardShapes } from "../ui-types/board-scene";
import { publishedScene } from "../ui-types/board-workspace";

// Resolve only while the Block is on screen. Never put a snapshot in a cacheable Lesson
// response or a Nuxt payload. Keep only the geometry needed to recognize this version.
export async function loadLessonBoard(versionId: string, signal: AbortSignal) {
  if (!BoardVersionId.safeParse(versionId).success) return null;
  const snapshot = await $fetch(`/api/public/boards/${versionId}`, {
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    retry: 0,
    timeout: 15000,
    signal,
  }).catch((error) => {
    if (error.statusCode === 404) return null;
    throw error;
  });
  if (!snapshot) return null;
  const { nodes, edges } = publishedScene(versionId, snapshot);
  const shapes = boardShapes(nodes, edges);
  const boxes = nodes.map(({ id, position }) => {
    const { width, height } = shapes.get(id)!;
    return { id, ...position, width, height };
  });
  const routes = boardRoutes(edges, new Map(boxes.map((box) => [box.id, box])));
  const x = Math.min(...boxes.map((b) => b.x)) - 40;
  const y = Math.min(...boxes.map((b) => b.y)) - 40;
  const width = Math.max(...boxes.map((b) => b.x + b.width)) + 40 - x;
  const height = Math.max(...boxes.map((b) => b.y + b.height)) + 40 - y;
  return {
    boxes,
    paths: Array.from(routes.values(), (route) => route.path),
    viewBox: [x, y, width, height].join(" "),
    to: "/b/" + versionId,
  };
}
