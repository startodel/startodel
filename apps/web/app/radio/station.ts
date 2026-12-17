import { choosePiece, readStations, stations, type Piece, type Station } from "./catalog";
import type { Piece as Generated } from "./music";
import { choosePreset, presets, sampleRate, type Preset, type Request } from "./spec";

export type Phase = "off" | "preparing" | "playing" | "paused" | "error";
type Genre = Preset | Station;
type ScoredRequest = {
  preset: Station;
  piece: Piece;
  controller: AbortController;
  attempt: number;
};
type Job = Request | ScoredRequest;
type Track = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  starts: number;
  ends: number;
  job: Job;
  skipping: boolean;
};
type Run = {
  ctx: AudioContext;
  master: GainNode;
  worker?: Worker;
  number: number;
  seed: number;
  key?: number;
  current?: Track;
  next?: Track;
  last?: Preset;
  pending?: Job;
  played: Set<string>;
  cache: Map<string, AudioBuffer>;
  rendering: Promise<void>;
  wantsPlayback: boolean;
  resuming: boolean;
  operation: number;
  onStateChange?: () => void;
};

const overlap = 1.2;
const skipFade = 0.35;
const preloadBackoff = [2_000, 8_000];

function isVolume(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
}

export function createLearningRadio(scored = false) {
  const phase = ref<Phase>("off");
  const volume = ref<number>(20);
  const queued = ref(false);
  const failedPiece = shallowRef<Piece>();
  const canRetry = computed(() => !!failedPiece.value && phase.value === "playing");
  const canSkip = computed(() => queued.value && phase.value === "playing");
  const available: readonly Genre[] = scored ? stations : presets;
  const genres = ref<Genre[]>(scored ? [...stations] : ["pocket"]);
  let run: Run | undefined;
  let storageKey: string | undefined;

  function disconnect(track?: Track) {
    if (!track) return;
    track.source.onended = null;
    track.source.disconnect();
    track.gain.disconnect();
    try {
      track.source.stop();
    } catch {
      /* The source already ended. */
    }
  }

  function stop(nextPhase: Phase = "off") {
    const old = run;
    run = undefined;
    failedPiece.value = undefined;
    phase.value = nextPhase;
    queued.value = false;
    if (!old) return;
    if (old.onStateChange) old.ctx.removeEventListener("statechange", old.onStateChange);
    old.worker?.terminate();
    if (old.pending && "controller" in old.pending) old.pending.controller.abort();
    old.cache.clear();
    disconnect(old.current);
    disconnect(old.next);
    old.master.disconnect();
    void old.ctx.close().catch(() => undefined);
  }

  function openWorker(r: Run) {
    const w = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" });
    r.worker = w;
    w.addEventListener("message", (e: MessageEvent<Generated | null>) => {
      if (r !== run || r.worker !== w || !r.pending || "piece" in r.pending) return;
      try {
        if (!e.data) stop("error");
        else bufferReady(r, r.pending, e.data);
      } catch {
        stop("error");
      }
    });
    w.addEventListener("error", () => {
      if (r === run && r.worker === w) stop("error");
    });
    return w;
  }

  function queuePiece(r: Run, piece: Piece, attempt = 0) {
    const controller = new AbortController();
    const job = { preset: piece.station, piece, controller, attempt };
    r.pending = job;
    // Leave the job pending during backoff so an ended event cannot bypass
    // the delay. Pause, stop and station replacement cancel the same signal.
    const enqueue = () => {
      // Serialize even on selection changes: offline audio cannot abort mid-render.
      r.rendering = r.rendering.then(() => prepare(r, job));
    };
    if (!attempt) return enqueue();
    const timer = window.setTimeout(enqueue, preloadBackoff[attempt - 1]);
    controller.signal.addEventListener("abort", () => window.clearTimeout(timer), { once: true });
  }

  function retryPreload() {
    const piece = failedPiece.value;
    if (!run || !canRetry.value || !piece) return;
    failedPiece.value = undefined;
    queuePiece(run, piece);
  }

  function next(r: Run) {
    if (r !== run || !r.wantsPlayback || r.pending || r.next) return;
    if (scored) {
      // Exhausted preloads leave the current song intact. After it ends,
      // offer the normal Play retry rather than restarting an automatic loop.
      if (failedPiece.value) {
        if (!r.current) stop("error");
        return;
      }
      const current = r.current?.job;
      const piece = choosePiece(
        stations.filter((id) => genres.value.includes(id)),
        r.played,
        current && "piece" in current ? current.piece : undefined,
      );
      queuePiece(r, piece);
      return;
    }
    const seed = (r.seed = (r.seed + 1) >>> 0);
    const job: Request = {
      seed,
      preset: choosePreset(
        presets.filter((id) => genres.value.includes(id)),
        seed,
        r.last,
      ),
      seconds: r.number++ % 2 === 0 ? 120 : 180,
      key: r.key,
    };
    r.pending = job;
    try {
      (r.worker ?? openWorker(r)).postMessage(job);
    } catch {
      stop("error");
    }
  }

  async function prepare(r: Run, job: ScoredRequest) {
    if (r !== run || r.pending !== job) return;
    try {
      const { piece, controller } = job;
      let buffer = r.cache.get(piece.id);
      if (!buffer) {
        const { renderPiece } = await import("./sampler");
        controller.signal.throwIfAborted();
        // Keep only the playing buffer and one ahead. Cycling a two-piece
        // catalogue can then reuse both buffers without another download.
        const current = r.current?.job;
        for (const id of r.cache.keys())
          if (!current || !("piece" in current) || id !== current.piece.id) r.cache.delete(id);
        buffer = await renderPiece(piece, controller.signal);
        if (r !== run || r.pending !== job) return;
        r.cache.set(piece.id, buffer);
      }
      r.pending = undefined;
      schedule(r, buffer, job);
    } catch {
      if (r !== run || job.controller.signal.aborted) return;
      job.controller.abort();
      r.pending = undefined;
      if (!r.current) stop("error");
      else if (job.attempt < preloadBackoff.length) queuePiece(r, job.piece, job.attempt + 1);
      else failedPiece.value = job.piece;
    }
  }

  function bufferReady(r: Run, job: Request, data: Generated) {
    r.pending = undefined;
    r.key = data.key;
    const { ctx } = r;
    const buffer = ctx.createBuffer(2, data.left.length, sampleRate);
    buffer.copyToChannel(data.left, 0);
    buffer.copyToChannel(data.right, 1);
    schedule(r, buffer, job);
  }

  function playing(r: Run, track: Track) {
    r.current = track;
    if ("piece" in track.job) r.played.add(track.job.piece.id);
    else r.last = track.job.preset;
  }

  function schedule(r: Run, buffer: AudioBuffer, job: Job, skipping = false) {
    const { ctx } = r;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(r.master);
    const old = r.current;
    const earliest = ctx.currentTime + 0.075;
    const when =
      skipping && old
        ? Math.max(earliest, old.starts + 0.066)
        : Math.max(earliest, (old?.ends ?? 0) - overlap);
    if (skipping && old) {
      // Hold the outgoing source at unity until the manual crossfade, not until
      // its original end. Its ended event will advance the queue exactly once.
      old.gain.gain.cancelScheduledValues(when);
      old.ends = when + skipFade;
      old.source.stop(old.ends);
    }
    const blend = old && old.ends > when;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, blend ? old.ends : when + 0.066);
    if (blend) {
      old.gain.gain.setValueAtTime(1, when);
      old.gain.gain.linearRampToValueAtTime(0, old.ends);
    }
    const thisTrack = {
      source,
      gain,
      starts: when,
      ends: when + buffer.duration,
      job,
      skipping,
    };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (r !== run || r.current !== thisTrack) return;
      queued.value = false;
      r.current = undefined;
      if (r.next) playing(r, r.next);
      r.next = undefined;
      if (!r.current && phase.value !== "paused") phase.value = "preparing";
      next(r);
    };
    source.start(when);
    if (old) {
      r.next = thisTrack;
      queued.value =
        !skipping && !("piece" in job && "piece" in old.job && job.piece === old.job.piece);
    } else {
      playing(r, thisTrack);
      if (phase.value !== "paused") phase.value = "playing";
      next(r);
    }
  }

  function skip() {
    const r = run;
    if (!canSkip.value || !r?.current || !r.next) return;
    queued.value = false;
    const { source, job, starts } = r.next;
    // Do not rewind a transition already audible or about to start.
    if (starts <= r.ctx.currentTime + skipFade + 0.1) return;
    // A scheduled BufferSource can only start once. Reuse its decoded audio
    // on a new source; do not generate or retain a third piece.
    const buffer = source.buffer!;
    disconnect(r.next);
    try {
      schedule(r, buffer, job, true);
    } catch {
      stop("error");
    }
  }

  function mute(r: Run) {
    const { currentTime } = r.ctx;
    r.master.gain.cancelScheduledValues(currentTime);
    r.master.gain.setValueAtTime(0, currentTime);
  }

  function pause(r: Run) {
    r.wantsPlayback = r.resuming = false;
    r.operation++;
    phase.value = "paused";
    if (r.pending && "controller" in r.pending) {
      r.pending.controller.abort();
      r.pending = undefined;
    }
    mute(r);
    // Browsers can try to resume their own interruption; keep the learner in control.
    if (r.ctx.state !== "suspended") void r.ctx.suspend().catch(() => undefined);
  }

  function contextChanged(r: Run) {
    if (r !== run) return;
    // Some WebKit releases expose "interrupted" before type libraries do.
    const state: string = r.ctx.state;
    if (state === "closed") {
      stop("error");
    } else if (state === "running") {
      if (!r.wantsPlayback) {
        mute(r);
        void r.ctx.suspend().catch(() => undefined);
      }
    } else if (r.wantsPlayback && (state === "interrupted" || !r.resuming)) {
      pause(r);
    }
  }

  async function resume(r: Run) {
    if (r.resuming) return;
    const operation = ++r.operation;
    r.wantsPlayback = r.resuming = true;
    try {
      await r.ctx.resume();
      if (r !== run || operation !== r.operation) return;
      r.resuming = false;
      if (r.ctx.state !== "running") {
        contextChanged(r);
        return;
      }
      r.master.gain.setTargetAtTime(volume.value / 100, r.ctx.currentTime, 0.024);
      phase.value = r.current ? "playing" : "preparing";
      next(r);
    } catch {
      if (r === run && operation === r.operation) stop("error");
    }
  }

  async function start() {
    if (run || !import.meta.client) return;
    let ctx: AudioContext | undefined;
    let created: Run | undefined;
    try {
      // The gesture starts Web Audio. No processing or audio permission is needed before it.
      ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const r: Run = {
        ctx,
        master,
        number: 0,
        played: new Set(),
        cache: new Map(),
        rendering: Promise.resolve(),
        seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
        wantsPlayback: true,
        resuming: false,
        operation: 0,
      };
      created = run = r;
      phase.value = "preparing";
      r.onStateChange = () => contextChanged(r);
      ctx.addEventListener("statechange", r.onStateChange);
      await resume(r);
    } catch {
      if (created && run === created) stop("error");
      else if (!created) {
        if (ctx && ctx.state !== "closed") void ctx.close().catch(() => undefined);
        if (!run) phase.value = "error";
      }
    }
  }

  function suspend() {
    // Includes a resize during the first render or while resume() is in flight.
    if (run?.wantsPlayback) pause(run);
  }

  function toggle() {
    const r = run;
    if (!r) return;
    if (phase.value === "paused") void resume(r);
    else if (phase.value === "playing") pause(r);
  }

  function preferences(id?: string) {
    const original = id ? "startodel-study-music:" + id : undefined;
    storageKey = scored && id ? "startodel-study-music-scored:" + id : original;
    let stored: { genres?: unknown; volume?: unknown } | null = null;
    try {
      if (storageKey && original)
        stored = JSON.parse(
          localStorage.getItem(storageKey) ?? localStorage.getItem(original) ?? "null",
        );
    } catch {
      /* Private mode. */
    }
    const list: unknown[] = Array.isArray(stored?.genres) ? stored.genres : [];
    genres.value = scored ? readStations(list) : presets.filter((item) => list.includes(item));
    if (!genres.value.length) genres.value = ["pocket"];
    const v = stored?.volume;
    volume.value = isVolume(v) ? v : 20;
  }

  function save() {
    try {
      if (storageKey)
        localStorage.setItem(
          storageKey,
          JSON.stringify({ genres: genres.value, volume: volume.value }),
        );
    } catch {
      /* Preferences still work until reload. */
    }
  }

  function setVolume(value: number) {
    if (!isVolume(value) || value === volume.value) return;
    volume.value = value;
    if (run?.wantsPlayback && !run.resuming)
      run.master.gain.setTargetAtTime(value / 100, run.ctx.currentTime, 0.024);
    save();
  }

  function setGenre(genre: Genre, checked: boolean) {
    const selection = new Set(genres.value);
    if (checked) selection.add(genre);
    else selection.delete(genre);
    if (!selection.size || !available.includes(genre) || selection.size === genres.value.length)
      return;
    genres.value = available.filter((item) => selection.has(item));
    save();
    const r = run;
    if (!r) return;
    // Never rewind an audible join or a committed manual skip.
    if (r.next && (r.next.starts <= r.ctx.currentTime + 0.04 || r.next.skipping)) return;
    failedPiece.value = undefined;
    const candidate = r.pending ?? r.next?.job;
    // Two Lo-fi pieces are different songs: adding Jazz should not abort
    // the second one. Replace only a queued replay of the current piece.
    const current = r.current?.job;
    const repeating =
      candidate &&
      "piece" in candidate &&
      current &&
      "piece" in current &&
      current.piece.id === candidate.piece.id;
    if (candidate && selection.has(candidate.preset) && !(repeating && selection.size > 1)) return;
    if (r.pending) {
      if ("controller" in r.pending) r.pending.controller.abort();
      else {
        r.worker?.terminate();
        r.worker = undefined;
        r.number--;
      }
      r.pending = undefined;
    }
    if (r.next) {
      queued.value = false;
      r.current?.gain.gain.cancelScheduledValues(r.next.starts);
      disconnect(r.next);
      r.next = undefined;
      if (!scored) r.number--;
    }
    next(r);
  }
  return {
    phase,
    volume,
    genres,
    start,
    toggle,
    suspend,
    canSkip,
    skip,
    canRetry,
    retryPreload,
    stop,
    preferences,
    setVolume,
    setGenre,
  };
}

export type LearningRadio = ReturnType<typeof createLearningRadio>;
