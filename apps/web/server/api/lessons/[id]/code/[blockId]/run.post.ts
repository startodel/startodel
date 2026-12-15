import { MAX_CODE_FILE_LENGTH, TrackSlug } from "@startodel/core";
import { defineHandler, createError, getRouterParam, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../../lib/database";
import { runnerFiles, codeRunRequest, runForSession } from "../../../../../lib/runner";
import { found, rowId } from "../../../../../utils/input";

const track = TrackSlug.optional();
const source = z.string().max(MAX_CODE_FILE_LENGTH);
const stdin = z
  .string()
  .refine((text) => Buffer.byteLength(text) <= 65536)
  .optional();
const edits = z.union([
  z.strictObject({ track, stdin, code: source }),
  z.strictObject({ track, stdin, files: runnerFiles }),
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
  const request = block.type === "code" && codeRunRequest(block, input.data);
  if (!request) invalid();
  const { memory: _memory, ...output } = await runForSession(event, request);
  return output;
});
