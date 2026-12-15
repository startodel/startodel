import types from "#build/editor-types.json";
import { createProject } from "./project";

type Project = ReturnType<typeof createProject>;
const projects = new Map<number, Project>();
export type Query = "inspect" | "complete" | "diagnostics";
export type Result<K extends Query> = ReturnType<Project[K]>;
export type Request = { project: number } & (
  | { action: "open"; files: Record<string, string> }
  | { action: "close" }
  | { action: Query; id: number; path: string; text: string; position: number }
);

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.action === "open") {
    projects.set(data.project, createProject(types, data.files));
    return;
  }
  const project = projects.get(data.project);
  if (data.action === "close") {
    project?.dispose();
    projects.delete(data.project);
    return;
  }
  let result;
  try {
    project?.update(data.path, data.text);
    result = project?.[data.action](data.path, data.position);
  } catch {
    // A failed analysis must not interrupt typing or other projects.
  }
  self.postMessage({ id: data.id, result });
};
