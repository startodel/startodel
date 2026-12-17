import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const radioTrackId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const title = z.string().trim().min(1).max(120);
const track = z.strictObject({
  id: z.string().regex(radioTrackId),
  title: z.strictObject({ en: title, ru: title }),
  file: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}\.mp3$/),
  durationMs: z.number().int().positive().max(86_400_000),
});
const manifest = z.strictObject({ version: z.literal(1), tracks: z.array(track).max(500) });
const limit = 256 * 1024;

export async function openRadioFile(directory: string, file: string) {
  // The directory is configured by the operator. Names cannot traverse it,
  // and O_NOFOLLOW checks the actual opened file, not just a prior stat.
  try {
    const handle = await open(
      join(directory, file),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = await handle.stat({ bigint: true });
      if (stat.isFile() && stat.size > 0n) return { handle, size: Number(stat.size), stat };
    } catch (error) {
      await handle.close();
      throw error;
    }
    await handle.close();
  } catch {
    // Missing or unreadable operator assets are not public diagnostics.
  }
}

async function parseRadioManifest(directory: string) {
  const file = await openRadioFile(directory, "playlist.json");
  if (!file) return [];
  try {
    if (file.size > limit) return [];
    // Bound the read independently of stat in case an operator edits in place.
    const bytes = Buffer.alloc(file.size + 1);
    const { bytesRead } = await file.handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== file.size) return [];
    const result = manifest.safeParse(JSON.parse(bytes.subarray(0, bytesRead).toString("utf8")));
    if (!result.success) return [];
    const { tracks } = result.data;
    const ids = new Set(tracks.map(({ id }) => id));
    const files = new Set(tracks.map(({ file }) => file));
    return ids.size === tracks.length && files.size === tracks.length ? tracks : [];
  } catch {
    return [];
  } finally {
    await file.handle.close();
  }
}

export async function listRadioTracks(directory: string) {
  const result = [];
  for (const { id, title, file, durationMs } of await parseRadioManifest(directory)) {
    const audio = await openRadioFile(directory, file);
    if (!audio) continue;
    await audio.handle.close();
    result.push({ id, title, durationMs });
  }
  return result;
}

export async function openRadioTrack(directory: string, id: string) {
  if (!radioTrackId.test(id)) return;
  const track = (await parseRadioManifest(directory)).find((candidate) => candidate.id === id);
  if (track) return openRadioFile(directory, track.file);
}

// A single inclusive byte range is sufficient for HTMLAudioElement seeking.
export function radioRange(header: string, size: number) {
  const match = /^bytes=(\d{0,16})-(\d{0,16})$/.exec(header);
  if (!match) return;
  const [, from, to] = match;
  if (!from && !to) return;
  const first = from ? Number(from) : undefined;
  const last = to ? Number(to) : undefined;
  if (
    (first !== undefined && !Number.isSafeInteger(first)) ||
    (last !== undefined && !Number.isSafeInteger(last))
  )
    return;
  if (first === undefined) {
    if (!last) return;
    return { start: Math.max(0, size - last), end: size - 1 };
  }
  const end = Math.min(last ?? size - 1, size - 1);
  if (first <= end) return { start: first, end };
}
