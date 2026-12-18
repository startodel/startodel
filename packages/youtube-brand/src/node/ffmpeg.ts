import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Writable } from "node:stream";
import { assertAllowedCopy, endCardText, type EndCardCopy } from "../copy.ts";
import { drawCaptionFrame, type CaptionAssets } from "../draw-captions.ts";
import { drawEndCardFrame, measureEndCard, type EndCardAssets } from "../draw-endcard.ts";
import { FONT_FILES } from "../paths.ts";
import { AUDIO, END_CARD_DURATION, FPS, FRAME_H, FRAME_W } from "../tokens.ts";
import { captionEvents, type CaptionStyle, type CaptionWord } from "../words.ts";
import { ensureFonts, loadEmojiMap } from "./fonts.ts";
import { createPen } from "./pen.ts";
import { captionCopy } from "./still.ts";

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  nb_frames?: string;
}

function probeVideo(file: string) {
  let raw = "";
  try {
    raw = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration:stream=codec_type,width,height,duration,nb_frames",
        "-of",
        "json",
        file,
      ],
      { encoding: "utf8" },
    );
  } catch (error) {
    throw toolError(error, "ffprobe");
  }
  const parsed = JSON.parse(raw) as { format?: { duration?: string }; streams?: ProbeStream[] };
  const video = parsed.streams?.find((stream) => stream.codec_type === "video");
  if (!video?.width || !video.height) throw new Error(`No video stream in ${file}`);
  const duration = Number(video.duration ?? parsed.format?.duration);
  const frames = Number(video.nb_frames);
  const count = Number.isFinite(frames) && frames > 0 ? frames : Math.round(duration * FPS);
  return { width: video.width, height: video.height, frames: count, duration };
}

export async function overlayCaptions(
  input: string,
  output: string,
  words: readonly CaptionWord[],
  style?: CaptionStyle,
) {
  assertAllowedCopy(captionCopy(words));
  const probed = probeVideo(input);
  if (probed.width !== FRAME_W || probed.height !== FRAME_H) {
    throw new Error(
      `Captions overlay a ${FRAME_W}x${FRAME_H} video. ${input} is ${probed.width}x${probed.height}.`,
    );
  }
  ensureFonts();
  const events = captionEvents(words, style);
  const emoji = await loadEmojiMap(events);
  const assets: CaptionAssets = {
    fontFamily: FONT_FILES.captionFamily,
    emoji,
    create: createPen,
  };
  const pen = createPen(FRAME_W, FRAME_H);
  const empty = createPen(FRAME_W, FRAME_H).rgba();
  await encodeRaw(
    output,
    probed.frames,
    (index) => {
      const time = index / FPS;
      const visible = events.some((event) => event.t0 - 0.02 <= time && time < event.t1);
      if (!visible) return empty;
      pen.clearRect(0, 0, FRAME_W, FRAME_H);
      drawCaptionFrame(pen, events, time, assets, style);
      return pen.rgba();
    },
    ["-i", input],
    [
      "-filter_complex",
      "[0:v][1:v]overlay=0:0:format=auto,format=yuv420p,setsar=1[v]",
      "-map",
      "[v]",
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-profile:v",
      "high",
      "-c:a",
      "aac",
      "-b:a",
      AUDIO.bitrate,
      "-ar",
      String(AUDIO.sampleRate),
      "-ac",
      String(AUDIO.channels),
      "-shortest",
      "-movflags",
      "+faststart",
    ],
  );
}

export async function renderEndCardMp4(
  output: string,
  copy: EndCardCopy,
  duration = END_CARD_DURATION,
) {
  assertAllowedCopy(endCardText(copy));
  ensureFonts();
  const fonts = {
    monoBold: FONT_FILES.monoBoldFamily,
    monoMedium: FONT_FILES.monoMediumFamily,
    sansBold: FONT_FILES.sansBoldFamily,
    sansSemi: FONT_FILES.sansSemiFamily,
  };
  const assets: EndCardAssets = { fonts, create: createPen };
  const layout = measureEndCard(createPen(1, 1), copy, fonts);
  const pen = createPen(FRAME_W, FRAME_H);
  const frames = Math.round(duration * FPS);
  await encodeRaw(
    output,
    frames,
    (index) => {
      pen.clearRect(0, 0, FRAME_W, FRAME_H);
      drawEndCardFrame(pen, index / FPS, layout, assets);
      return pen.rgba();
    },
    [],
    [
      "-f",
      "lavfi",
      "-i",
      `anullsrc=channel_layout=stereo:sample_rate=${AUDIO.sampleRate}`,
      "-t",
      duration.toFixed(3),
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      AUDIO.bitrate,
      "-shortest",
      "-movflags",
      "+faststart",
    ],
  );
}

/**
 * Join a captioned body and an end card.
 * PCM concat first, then AAC, so video start stays at 0 instead of the AAC priming offset.
 */
export async function appendEndCard(body: string, card: string, output: string) {
  const dir = await mkdtemp(join(tmpdir(), "youtube-brand-"));
  const pcm = join(dir, "joined.mkv");
  try {
    runFfmpeg([
      "-y",
      "-v",
      "error",
      "-i",
      body,
      "-i",
      card,
      "-filter_complex",
      [
        "[0:v]setpts=PTS-STARTPTS,fps=30,setsar=1,format=yuv420p[v0]",
        "[1:v]setpts=PTS-STARTPTS,fps=30,setsar=1,format=yuv420p[v1]",
        "[0:a]aresample=48000,asetpts=PTS-STARTPTS[a0]",
        "[1:a]aresample=48000,asetpts=PTS-STARTPTS[a1]",
        "[v0][a0][v1][a1]concat=n=2:v=1:a=1[vc][ac]",
        "[vc]setpts=N/30/TB[v]",
        "[ac]asetpts=PTS-STARTPTS[a]",
      ].join(";"),
      "-map",
      "[v]",
      "-map",
      "[a]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "30",
      "-bf",
      "0",
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-muxdelay",
      "0",
      "-muxpreload",
      "0",
      pcm,
    ]);
    const frames = countFrames(pcm);
    const duration = frames / FPS;
    runFfmpeg([
      "-y",
      "-v",
      "error",
      "-i",
      pcm,
      "-c:v",
      "copy",
      "-af",
      `aresample=48000:async=1,atrim=0:${duration.toFixed(6)},asetpts=PTS-STARTPTS`,
      "-c:a",
      "aac",
      "-b:a",
      AUDIO.bitrate,
      "-ar",
      "48000",
      "-ac",
      "2",
      "-shortest",
      "-muxdelay",
      "0",
      "-muxpreload",
      "0",
      "-movflags",
      "+faststart",
      output,
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function countFrames(file: string) {
  const raw = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-count_frames",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=nb_read_frames",
      "-of",
      "json",
      file,
    ],
    { encoding: "utf8" },
  );
  const parsed = JSON.parse(raw) as { streams?: { nb_read_frames?: string }[] };
  const frames = Number(parsed.streams?.[0]?.nb_read_frames);
  if (!Number.isFinite(frames) || frames <= 0) throw new Error(`Could not count frames in ${file}`);
  return frames;
}

async function encodeRaw(
  output: string,
  frames: number,
  render: (index: number) => Buffer,
  before: string[],
  after: string[],
) {
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...before,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${FRAME_W}x${FRAME_H}`,
    "-r",
    String(FPS),
    "-i",
    "pipe:0",
    ...after,
    output,
  ];
  const child = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const stdin = child.stdin;
  if (!stdin) throw new Error("ffmpeg did not accept a frame pipe");
  try {
    for (let index = 0; index < frames; index++) await writeFrame(stdin, render(index));
    stdin.end();
  } catch (error) {
    stdin.destroy();
    child.kill();
    throw error;
  }
  const code = await new Promise<number>((resolve, reject) => {
    child.once("error", (error) => reject(toolError(error, "ffmpeg")));
    child.once("close", (status) => resolve(status ?? 1));
  });
  if (code !== 0) throw new Error(stderr.trim() || `ffmpeg exited ${code}`);
}

function writeFrame(stdin: Writable, frame: Buffer) {
  if (stdin.write(frame)) return Promise.resolve();
  return once(stdin, "drain").then(() => undefined);
}

function runFfmpeg(args: string[]) {
  try {
    execFileSync("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
  } catch (error) {
    const stderr =
      error && typeof error === "object" && "stderr" in error
        ? Buffer.from(error.stderr as Uint8Array).toString()
        : "";
    throw new Error(stderr.trim() || toolError(error, "ffmpeg").message);
  }
}

function toolError(error: unknown, tool: string) {
  if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
    return new Error(`${tool} is not on PATH`);
  }
  return error instanceof Error ? error : new Error(String(error));
}
