import type { Piece } from "./catalog";
import type { Part, Score } from "./score-model";
import { bank } from "./bank";

const rate = 44_100;
const gain = (ctx: OfflineAudioContext, value: number) => new GainNode(ctx, { gain: value });

// Preserve the recorded piano and guitar width without widening the bass.
// Encode M=(L+R)/2 and S=(L-R)/2, filter only S, then decode back to L/R.
function stereoRecording(
  ctx: OfflineAudioContext,
  source: AudioNode,
  [width, cutoff, bias]: NonNullable<Part["stereo"]>,
) {
  const split = ctx.createChannelSplitter(2);
  source.connect(split);
  const mid = gain(ctx, 0.5);
  const side = gain(ctx, 0.5 * width);
  split.connect(mid, 0);
  split.connect(mid, 1);
  split.connect(side, 0);
  split.connect(gain(ctx, -1), 1).connect(side);
  const high = side.connect(
    new BiquadFilterNode(ctx, { type: "highpass", frequency: cutoff, Q: 0.53 }),
  );
  const merge = ctx.createChannelMerger(2);
  const left = mid.connect(gain(ctx, 1 + bias));
  const right = mid.connect(gain(ctx, 1 - bias));
  high.connect(left);
  high.connect(gain(ctx, -1)).connect(right);
  left.connect(merge, 0, 0);
  right.connect(merge, 0, 1);
  return merge;
}

function playPart(
  ctx: OfflineAudioContext,
  output: AudioNode,
  part: Part,
  buffers: Map<string, AudioBuffer>,
) {
  const input = gain(ctx, part.gain);
  let path: AudioNode = input
    .connect(new BiquadFilterNode(ctx, { type: "highpass", frequency: part.hp, Q: 0.25 }))
    .connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: part.lp, Q: 0.24 }));
  if (part.notch) {
    const [frequency, db] = part.notch;
    path = path.connect(
      new BiquadFilterNode(ctx, { type: "peaking", frequency, Q: 0.86, gain: db }),
    );
  }
  if (part.stereo) path = stereoRecording(ctx, path, part.stereo);
  if (part.pan !== 0) path = path.connect(new StereoPannerNode(ctx, { pan: part.pan }));
  path.connect(output);

  const notes = [...part.notes].sort((a, b) => a[0] - b[0]);
  let cursor = 0;
  return (through: number) => {
    while (cursor < notes.length && notes[cursor]![0] < through) {
      const [at, id, held, level, pitch = 0] = notes[cursor++]!;
      const buffer = buffers.get(id)!;
      const playbackRate = 2 ** (pitch / 12);
      const voice = new AudioBufferSourceNode(ctx, { buffer, playbackRate });
      const envelope = gain(ctx, 0);
      voice.connect(envelope).connect(input);
      const stop = at + Math.min(held + part.release, buffer.duration / playbackRate);
      const release = Math.max(at + part.attack, stop - part.release);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(level, at + part.attack);
      envelope.gain.setValueAtTime(level, release);
      envelope.gain.exponentialRampToValueAtTime(level * 0.001, stop);
      voice.start(at);
      voice.stop(stop);
    }
  };
}

async function recordings(ctx: OfflineAudioContext, score: Score, caller: AbortSignal) {
  caller.throwIfAborted();
  const controller = new AbortController();
  const { signal } = controller;
  const abort = () => controller.abort(caller.reason);
  const ids = new Set(score.parts.flatMap(({ notes }) => notes.map((note) => note[1])));
  const buffers = new Map<string, AudioBuffer>();
  const queue = [...ids];
  // Limit in-flight fetch/decode operations instead of fanning out the bank.
  async function load() {
    for (let id = queue.pop(); id; id = queue.pop()) {
      signal.throwIfAborted();
      const path = bank[id];
      if (!path) throw new RangeError("Unknown study music sample");
      const response = await fetch("/radio/" + path, {
        signal,
        mode: "same-origin",
        credentials: "omit",
      });
      if (!response.ok) throw new Error("Missing study music sample");
      const bytes = await response.arrayBuffer();
      signal.throwIfAborted();
      const buffer = await ctx.decodeAudioData(bytes);
      signal.throwIfAborted();
      buffers.set(id, buffer);
    }
  }
  caller.addEventListener("abort", abort, { once: true });
  try {
    // Abort the other fetches on the first failure, but wait for all lanes.
    // decodeAudioData cannot be cancelled, and the next piece is serialized
    // on completion of this one. Aborting again leaves the first reason intact.
    await Promise.all(
      Array.from({ length: 6 }, () => load().catch((error: unknown) => controller.abort(error))),
    );
    signal.throwIfAborted();
    return buffers;
  } finally {
    caller.removeEventListener("abort", abort);
  }
}

export async function loadScore(id: string): Promise<Score> {
  switch (id) {
    case "lofi-preview":
      return (await import("./lofi")).lofi;
    case "jazz-preview":
      return (await import("./jazz")).jazz;
    case "noon-lane":
      return (await import("./noon-lane")).noonLane;
    default:
      throw new RangeError("Unknown study music piece");
  }
}

export async function renderPiece(piece: Piece, signal: AbortSignal) {
  const score = await loadScore(piece.id);
  signal.throwIfAborted();
  const ctx = new OfflineAudioContext(2, score.seconds * rate, rate);
  const samples = await recordings(ctx, score, signal);
  signal.throwIfAborted();
  const output = gain(ctx, 0);
  output.connect(ctx.destination);
  output.gain.setValueAtTime(0, 0);
  output.gain.linearRampToValueAtTime(score.master, 0.085);
  output.gain.setValueAtTime(score.master, score.seconds - score.fadeOut);
  output.gain.linearRampToValueAtTime(0, score.seconds - 0.5);
  // Bound the live node count. Scheduling hundreds of silent sources from
  // frame 0 makes even an offline context need seconds before the first Play.
  const parts = score.parts.map((part) => playPart(ctx, output, part, samples));
  const step = 2;
  for (const queue of parts) queue(step);
  const ahead = async (second: number): Promise<void> => {
    // The browser quantizes suspend() to a render quantum. Wake a little
    // early so even hits a few samples into the next window start on time.
    await ctx.suspend(second - 0.05);
    // An offline context has no close(). Drain it without scheduling any new
    // voices instead of stranding the render promise on a suspended clock.
    if (signal.aborted) {
      output.disconnect();
      await ctx.resume();
      return;
    }
    for (const queue of parts) queue(second + step);
    const next = second + step < score.seconds ? ahead(second + step) : undefined;
    await ctx.resume();
    await next;
  };
  const batch = ahead(step);
  const [buffer] = await Promise.all([ctx.startRendering(), batch]);
  signal.throwIfAborted();
  return buffer;
}
