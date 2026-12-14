import {
  MAX_CODE_FILE_LENGTH,
  MAX_CODE_GROUP_LENGTH,
  NODE_RUNTIME,
  nodeEntryPath,
  TrackSlug,
  type RunFile,
  type RunLimits,
} from "@startodel/core";
import { defineHandler, createError, getRouterParam, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../../lib/database";
import { RunnerError, runForSession } from "../../../../../lib/runner";
import { found, rowId } from "../../../../../utils/input";

const limits: RunLimits = {
  wallMs: 5000,
  cpuMs: 3000,
  memoryBytes: 256 * 1024 * 1024,
  pids: 64,
  stdoutBytes: 65536,
  stderrBytes: 65536,
  fileBytes: 1024 * 1024,
};
const track = TrackSlug.optional();
const source = z.string().max(MAX_CODE_FILE_LENGTH);
const edits = z.union([
  z.strictObject({ track, code: source }),
  // Preserve every own key, including paths such as "__proto__" skipped by z.record.
  z.strictObject({
    track,
    files: z.custom<Record<string, string>>(
      (value) =>
        !!value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        Object.values(value).every((code) => source.safeParse(code).success),
    ),
  }),
]);

function invalid(): never {
  throw createError({
    status: 400,
    message: "Invalid Code Block run",
    data: { code: "runner_invalid" },
  });
}

export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = edits.safeParse(await readBody(event));
  if (!input.success) invalid();
  const id = rowId(event);
  const blockId = getRouterParam(event, "blockId");
  // The Session reader covers owned Lessons and Enrollments. Shared Tracks
  // use the public Lesson reader, whose Translation inherits the program.
  const lesson = found(
    input.data.track
      ? await data.sharedTracks.lesson(undefined, input.data.track, id)
      : await data.getLesson(id),
  );
  const block = found(lesson.blocks.find((item) => item.id === blockId));
  if (block.type !== "code" || !block.runnable || !block.runtime) invalid();
  let files: RunFile[];
  if ("files" in input.data) {
    const edits = input.data.files;
    if (!block.files || Object.keys(edits).length !== block.files.length) invalid();
    files = block.files.map(({ path }) => {
      if (!Object.hasOwn(edits, path)) invalid();
      return {
        path,
        content: edits[path]!,
        ...(path === block.entry && { role: "entry" as const }),
      };
    });
    if (files.reduce((sum, file) => sum + file.content.length, 0) > MAX_CODE_GROUP_LENGTH)
      invalid();
  } else {
    if (block.code === undefined) invalid();
    files = [
      { path: nodeEntryPath(block.language) ?? "main.js", content: input.data.code, role: "entry" },
    ];
  }
  try {
    const { memory: _memory, ...output } = await runForSession(event, {
      runtime: block.runtime,
      version: NODE_RUNTIME.version,
      command: "run",
      files,
      stdin: "",
      limits,
    });
    return output;
  } catch (error) {
    if (!(error instanceof RunnerError)) throw error;
    throw createError({ status: error.status, message: error.message, data: { code: error.code } });
  }
});
