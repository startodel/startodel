import type { InjectionKey } from "vue";
import type { Piece } from "./music";
import { choosePreset, presets, sampleRate, type Preset, type Request } from "./spec";

export type Phase = "off" | "preparing" | "playing" | "paused" | "error";
type Track = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  starts: number;
  ends: number;
  preset: Preset;
};
type Run = {
  ctx: AudioContext;
  master: GainNode;
  worker?: Worker;
  compact: boolean;
  number: number;
  seed: number;
  key?: number;
  current?: Track;
  next?: Track;
  last?: Preset;
  pending?: Request;
  wantsPlayback: boolean;
  resuming: boolean;
  operation: number;
  onStateChange?: () => void;
};

const overlap = 1.2;
export const loudness = [0, 10, 20, 35, 50, 70] as const;

function station() {
  const phase = ref<Phase>("off");
  const nextReady = ref(false);
  const volume = ref<number>(20);
  const genres = ref<Preset[]>(["pocket"]);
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
    phase.value = nextPhase;
    nextReady.value = false;
    if (!old) return;
    if (old.onStateChange) old.ctx.removeEventListener("statechange", old.onStateChange);
    old.worker?.terminate();
    disconnect(old.current);
    disconnect(old.next);
    old.master.disconnect();
    void old.ctx.close().catch(() => undefined);
  }

  function openWorker(r: Run) {
    const w = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" });
    r.worker = w;
    w.addEventListener("message", (e: MessageEvent<Piece | null>) => {
      if (r !== run || r.worker !== w || !r.pending) return;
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

  function next(r: Run) {
    if (r !== run || !r.wantsPlayback || r.pending || r.next) return;
    const seed = (r.seed = (r.seed + 1) >>> 0);
    const job: Request = {
      seed,
      preset: choosePreset(genres.value, seed, r.current?.preset ?? r.last),
      seconds: r.compact ? 60 : ([60, 120, 180] as const)[r.number++ % 3]!,
      key: r.key,
    };
    r.pending = job;
    try {
      (r.worker ?? openWorker(r)).postMessage(job);
    } catch {
      stop("error");
    }
  }

  function bufferReady(r: Run, job: Request, data: Piece) {
    r.pending = undefined;
    r.key = data.key;
    const { ctx } = r;
    const buffer = ctx.createBuffer(2, data.left.length, sampleRate);
    buffer.copyToChannel(data.left, 0);
    buffer.copyToChannel(data.right, 1);
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(r.master);
    const old = r.current;
    const when = Math.max(ctx.currentTime + 0.075, (old?.ends ?? 0) - overlap);
    const blend = old && old.ends >= when + 0.035;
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
      preset: job.preset,
    };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (r !== run || r.current !== thisTrack) return;
      r.last = thisTrack.preset;
      r.current = r.next;
      r.next = undefined;
      nextReady.value = false;
      if (!r.current && phase.value !== "paused") phase.value = "preparing";
      next(r);
    };
    source.start(when);
    if (old) {
      r.next = thisTrack;
      nextReady.value = true;
    } else {
      r.current = thisTrack;
      if (phase.value !== "paused") phase.value = "playing";
      next(r);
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
      // One minute on any narrow view also covers browsers without a coarse pointer.
      const compact = window.matchMedia("(max-width: 39rem)").matches;
      const r: Run = {
        ctx,
        master,
        compact,
        number: 0,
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

  function toggle() {
    const r = run;
    if (!r) return;
    if (phase.value === "paused") void resume(r);
    else if (phase.value === "playing") pause(r);
  }

  function preferences(id?: string) {
    storageKey = id ? "startodel-study-music:" + id : undefined;
    let stored: { genres?: unknown; volume?: unknown } | null = null;
    try {
      if (storageKey) stored = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    } catch {
      /* Private mode. */
    }
    const list: unknown[] = Array.isArray(stored?.genres) ? stored.genres : [];
    genres.value = presets.filter((item) => list.includes(item));
    if (!genres.value.length) genres.value = ["pocket"];
    const v = stored?.volume;
    volume.value = typeof v === "number" && loudness.some((item) => item === v) ? v : 20;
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
    if (!loudness.some((item) => item === value)) return;
    volume.value = value;
    if (run?.wantsPlayback && !run.resuming)
      run.master.gain.setTargetAtTime(value / 100, run.ctx.currentTime, 0.024);
    save();
  }

  function setGenre(genre: Preset, checked: boolean) {
    const selection = new Set(genres.value);
    if (checked) selection.add(genre);
    else selection.delete(genre);
    if (!selection.size || !presets.includes(genre)) return;
    genres.value = presets.filter((item) => selection.has(item));
    save();
    const r = run;
    if (!r) return;
    if (r.pending && !selection.has(r.pending.preset)) {
      r.worker?.terminate();
      r.worker = undefined;
      r.pending = undefined;
      if (!r.compact) r.number--;
      next(r);
    } else if (
      r.next &&
      r.next.starts > r.ctx.currentTime + 0.04 &&
      !selection.has(r.next.preset)
    ) {
      // Once the crossfade has actually started, the two sources are audible.
      // Let that join complete and apply the changed selection to the next dispatch.
      disconnect(r.next);
      r.next = undefined;
      nextReady.value = false;
      if (r.current) {
        const gain = r.current.gain.gain;
        gain.cancelScheduledValues(r.ctx.currentTime);
        gain.setValueAtTime(1, r.ctx.currentTime);
      }
      if (!r.compact) r.number--;
      next(r);
    }
  }
  return {
    phase,
    nextReady,
    volume,
    genres,
    start,
    toggle,
    stop,
    preferences,
    setVolume,
    setGenre,
  };
}

const key: InjectionKey<ReturnType<typeof station>> = Symbol("learning-radio");

export function provideLearningRadio() {
  const radio = station();
  provide(key, radio);
  return radio;
}

export function useLearningRadio() {
  return inject(key, undefined);
}
