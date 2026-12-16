/**
 * Throwaway study-radio prototype. Not part of the app.
 *
 *   node research/radio-prototype/render.mjs prototype 307 out.wav
 *   node research/radio-prototype/render.mjs prototype 1847 out.wav
 *   node research/radio-prototype/render.mjs reference 1 out.wav
 *
 * prototype: seeded lo-fi beat. Piano one-shots are Salamander Grand Piano V3
 *   velocity 1 (Alexander Holm, CC BY 3.0), downloaded on first run from
 *   @audio-samples/piano-mp3-velocity1@1.0.5. Drums, noise and effects are
 *   synthesized here. Do not commit the downloaded cache.
 * reference: seeded offline recreation of meel-hd/lofi-engine's scheduler
 *   (PlayButton.svelte, Tone.js 14.9.17 swing/humanize) using that same piano
 *   and the engine's re-encoded drum one-shots. Those drum files have no
 *   license in the engine repo. Reference only. Not for the product.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SR = 44100;
const SECONDS = 60;
const CACHE = join(tmpdir(), "startodel-radio-prototype");
const PIANO_URL = "https://cdn.jsdelivr.net/npm/@audio-samples/piano-mp3-velocity1@1.0.5/audio";
const DRUM_URL =
  "https://raw.githubusercontent.com/meel-hd/lofi-engine/master/public/assets/engine/DrumSamples";

function rng(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let u = Math.imul(x ^ (x >>> 15), 1 | x);
    u ^= u + Math.imul(u ^ (u >>> 7), 61 | u);
    return ((u ^ (u >>> 14)) >>> 0) / 4294967296;
  };
}

function download(url, path) {
  if (existsSync(path) && readFileSync(path).length > 1000) return;
  execFileSync("curl", ["-fsSL", "--retry", "3", "-o", path, url], { stdio: "inherit" });
}

function decodeStereo(mp3) {
  const pcm = mp3 + ".f32";
  if (!existsSync(pcm)) {
    execFileSync(
      "ffmpeg",
      ["-y", "-v", "error", "-i", mp3, "-ac", "2", "-ar", String(SR), "-f", "f32le", pcm],
      { stdio: "inherit" },
    );
  }
  const raw = readFileSync(pcm);
  const frame = raw.length / 8;
  const left = new Float32Array(frame);
  const right = new Float32Array(frame);
  for (let i = 0; i < frame; i++) {
    left[i] = raw.readFloatLE(i * 8);
    right[i] = raw.readFloatLE(i * 8 + 4);
  }
  return { left, right };
}

function peakNormalize(buffer, peak = 0.85) {
  let max = 1e-8;
  for (const ch of [buffer.left, buffer.right])
    for (const v of ch) max = Math.max(max, Math.abs(v));
  const g = peak / max;
  for (const ch of [buffer.left, buffer.right]) for (let i = 0; i < ch.length; i++) ch[i] *= g;
  return buffer;
}

const NAMES = ["C", "Ds", "Fs", "A"];
const OFFSETS = { C: 0, Ds: 3, Fs: 6, A: 9 };

function midiOf(name, octave) {
  return 12 * (octave + 1) + OFFSETS[name];
}

async function loadPiano() {
  const dir = join(CACHE, "piano");
  mkdirSync(dir, { recursive: true });
  const bank = [];
  const jobs = [];
  for (const octave of [1, 2, 3, 4, 5, 6]) {
    for (const name of NAMES) {
      const file = `${name === "Ds" ? "D%23" : name === "Fs" ? "F%23" : name}${octave}v1.mp3`;
      const path = join(dir, `${name}${octave}.mp3`);
      jobs.push(
        Promise.resolve().then(() => {
          download(`${PIANO_URL}/${file}`, path);
          bank.push({ midi: midiOf(name, octave), ...peakNormalize(decodeStereo(path)) });
        }),
      );
    }
  }
  // A handful at a time so a cold cache does not open 24 curls at once.
  for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6));
  bank.sort((a, b) => a.midi - b.midi);
  return bank;
}

function loadDrums() {
  const dir = join(CACHE, "engine-drums");
  mkdirSync(dir, { recursive: true });
  const out = {};
  for (const name of ["kick", "snare", "hat"]) {
    const path = join(dir, `${name}.mp3`);
    download(`${DRUM_URL}/${name}.mp3`, path);
    out[name] = decodeStereo(path);
  }
  return out;
}

function nearest(bank, midi) {
  let best = bank[0];
  let dist = Infinity;
  for (const sample of bank) {
    const d = Math.abs(sample.midi - midi);
    if (d < dist) {
      dist = d;
      best = sample;
    }
  }
  return best;
}

function biquad(type, freq, q) {
  const w0 = (2 * Math.PI * freq) / SR;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === "lowpass") {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = b0;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = b0;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  }
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
    x1: 0,
    x2: 0,
    y1: 0,
    y2: 0,
  };
}

function tick(f, x) {
  const y = f.b0 * x + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
  f.x2 = f.x1;
  f.x1 = x;
  f.y2 = f.y1;
  f.y1 = y;
  return y;
}

function filterBuffer(buffer, filter) {
  const left = new Float32Array(buffer.left.length);
  const right = new Float32Array(buffer.right.length);
  const fl = { ...filter };
  const fr = { ...filter };
  for (let i = 0; i < left.length; i++) {
    left[i] = tick(fl, buffer.left[i]);
    right[i] = tick(fr, buffer.right[i]);
  }
  return { left, right };
}

function mix(bus, sample, when, rate, gainL, gainR, hold, release = 0.1) {
  const start = Math.max(0, Math.round(when * SR));
  const stop = Math.min(bus.left.length, start + Math.round((hold + release) * SR));
  const fade = Math.round(release * SR);
  const gate = Math.round(hold * SR);
  for (let i = start; i < stop; i++) {
    const pos = (i - start) * rate;
    const idx = Math.floor(pos);
    if (idx + 1 >= sample.left.length) break;
    const frac = pos - idx;
    const l = sample.left[idx] * (1 - frac) + sample.left[idx + 1] * frac;
    const r = sample.right[idx] * (1 - frac) + sample.right[idx + 1] * frac;
    let env = 1;
    const age = i - start;
    if (age > gate) env = Math.exp(-((age - gate) / fade) * 4);
    bus.left[i] += l * gainL * env;
    bus.right[i] += r * gainR * env;
  }
}

function playNote(bus, bank, midi, when, hold, gain, pan = 0) {
  const sample = nearest(bank, midi);
  const rate = 2 ** ((midi - sample.midi) / 12);
  const left = gain * Math.sqrt(Math.max(0, 1 - pan));
  const right = gain * Math.sqrt(Math.max(0, 1 + pan));
  mix(bus, sample, when, rate, left, right, hold, 0.12);
}

function silence() {
  const n = SECONDS * SR;
  return { left: new Float32Array(n), right: new Float32Array(n) };
}

function swingDelay(tickIndex, quarter, amount) {
  const ppq = 192;
  const swingTicks = 96;
  if (amount <= 0 || tickIndex % ppq === 0 || tickIndex % (2 * swingTicks) === 0) return 0;
  const s = (tickIndex % (2 * swingTicks)) / (2 * swingTicks);
  return (quarter / 3) * Math.sin(s * Math.PI) * amount;
}

function scheduleReference(bank, drums, seed) {
  const random = rng(seed);
  const quarter = 60 / 156;
  const piano = silence();
  const beat = silence();
  const scaleShape = [-5, -3, -1, 0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19];
  const chords = [
    { degree: 0, intervals: [0, 4, 7, 11, 14, 17, 21], next: [1, 2, 3, 4, 5, 6] },
    { degree: 2, intervals: [0, 3, 7, 10, 14, 17, 21], next: [2, 4, 6] },
    { degree: 4, intervals: [0, 3, 7, 10, 13, 17, 20], next: [3, 5] },
    { degree: 5, intervals: [0, 4, 7, 11, 14, 18, 21], next: [1, 4] },
    { degree: 7, intervals: [0, 4, 7, 10, 14, 17, 21], next: [0, 2, 5] },
    { degree: 9, intervals: [0, 3, 7, 10, 14, 17, 20], next: [1, 3] },
    { degree: 11, intervals: [0, 3, 6, 10, 13, 17, 20], next: [0, 2] },
  ];
  const weights = [0.1, 0.3, 0.2, 0.15, 0.15, 0.025, 0.025, 0.05];
  let key = 0;
  let progression = [];
  let scale = [];
  let scalePos = 0;
  let melodyDensity = 0.33;
  let melodyOff = false;
  let kickOff = false;
  let snareOff = false;
  let hatOff = false;
  let progress = 0;
  let barCount = 0;
  let section = 32;

  function shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  function voicing(chord) {
    const upper = shuffle(chord.intervals.slice(1, 4));
    for (let i = 1; i < upper.length; i++) while (upper[i] < upper[i - 1]) upper[i] += 12;
    return [0, ...upper];
  }
  function generate() {
    key = Math.floor(random() * 12);
    const root = 48 + key;
    scale = scaleShape.map((n) => root + 24 + n);
    let chord = chords[Math.floor(random() * chords.length)];
    progression = [];
    for (let i = 0; i < 8; i++) {
      progression.push(chord);
      const options = chord.next;
      chord = chords[options[Math.floor(random() * options.length)]];
    }
    scalePos = Math.floor(random() * scaleShape.length);
    progress = 0;
  }
  function human() {
    return (random() * 2 - 1) * 0.02;
  }
  generate();
  const whole = quarter * 4;
  const bars = Math.floor(SECONDS / whole);
  for (let bar = 0; bar < bars; bar++) {
    const chord = progression[progress];
    const root = 48 + key + chord.degree;
    const notes = voicing(chord).map((interval) => root + interval);
    const at = bar * whole + human();
    notes.forEach((note, i) =>
      playNote(piano, bank, note, at + i * 0.012, whole * 0.92, 0.34, -0.15 + i * 0.1),
    );
    const next = progress === progression.length - 1 ? 0 : progress + 1;
    if (progress === 4 || progress === 0) {
      kickOff = random() < 0.15;
      snareOff = random() < 0.2;
      hatOff = random() < 0.25;
      if (progress === 0) {
        melodyDensity = random() * 0.3 + 0.2;
        melodyOff = random() < 0.25;
      }
    }
    progress = next;
    barCount++;
    if (barCount >= section) {
      barCount = 0;
      generate();
      melodyDensity = 0.2 + random() * 0.5;
      kickOff = random() < 0.13;
      snareOff = random() < 0.17;
      hatOff = random() < 0.22;
      melodyOff = random() < 0.25;
      section = [16, 20, 24, 28, 32, 48][Math.floor(random() * 6)];
    }
  }
  const eighth = quarter / 2;
  const kickCells = ["C", "", "", "", "", "", "", "C", "C", "", ".", "", "", "", "", ""];
  const steps = Math.floor(SECONDS / eighth);
  for (let i = 0; i < steps; i++) {
    const tickIndex = i * 96;
    const when = i * eighth + swingDelay(tickIndex, quarter, 1) + human();
    const cell = kickCells[i % kickCells.length];
    if (!kickOff && ((cell === "C" && random() < 0.9) || (cell === "." && random() < 0.1)))
      mix(beat, drums.kick, when, 1, 0.7, 0.7, 0.4, 0.02);
    if (!melodyOff && random() < melodyDensity) {
      const roomDown = Math.min(scalePos, 7) + 1;
      const roomUp = Math.min(scale.length - scalePos, 7);
      let down = roomDown > 1;
      let up = roomUp > 1;
      if (down && up) {
        if (random() > 0.5) up = false;
        else down = false;
      }
      const span = down ? roomDown : roomUp;
      const slice = weights.slice(0, Math.max(1, span));
      const sum = slice.reduce((a, b) => a + b, 0);
      let mark = random() * sum;
      let dist = 0;
      for (; dist < slice.length; dist++) {
        mark -= slice[dist];
        if (mark <= 0) break;
      }
      scalePos = Math.max(0, Math.min(scale.length - 1, scalePos + (down ? -dist : dist)));
      playNote(piano, bank, scale[scalePos], when, quarter * 1.6, 0.22, 0.2);
    }
  }
  const half = quarter * 2;
  for (let i = 0, t = 0; t < SECONDS; i++, t = i * half) {
    if (i % 2 === 1 && !snareOff && random() < 0.8)
      mix(beat, drums.snare, t + human(), 1, 0.45, 0.5, 0.5, 0.04);
  }
  for (let t = 0; t < SECONDS; t += quarter) {
    if (!hatOff && random() < 0.8) mix(beat, drums.hat, t + human(), 1, 0.22, 0.28, 0.18, 0.02);
  }
  return { piano, beat, masterHz: 2000, pianoHz: 1000, noise: 0.0032, wow: 0.15 };
}

const MINOR = [
  [0, 3, 7, 10, 14],
  [3, 3, 7, 10, 14],
  [5, 3, 7, 10, 14],
  [7, 4, 7, 10, 14],
  [8, 4, 7, 11, 14],
  [10, 3, 7, 10, 14],
];
const LOOPS = [
  [0, 8, 3, 10],
  [0, 5, 8, 7],
  [0, 3, 8, 10],
  [5, 10, 0, 7],
  [8, 0, 3, 10],
  [0, 10, 5, 8],
];

function schedulePrototype(bank, seed) {
  const random = rng(seed ^ 0x51a7);
  const bpm = 74 + Math.floor(random() * 11);
  const quarter = 60 / bpm;
  const bar = quarter * 4;
  const key = [0, 2, 3, 5, 7, 8, 10][Math.floor(random() * 7)];
  const loop = LOOPS[Math.floor(random() * LOOPS.length)];
  const piano = silence();
  const beat = silence();
  const kick = synthKick();
  const snare = synthSnare(seed);
  const hat = synthHat(seed);
  const open = synthHat(seed ^ 99, 0.16);
  const bars = Math.floor((SECONDS - 1.2) / bar);
  let previous = 64;
  for (let b = 0; b < bars; b++) {
    const degree = loop[b % loop.length];
    const quality = MINOR.find((row) => row[0] === degree) ?? MINOR[0];
    const rootPc = (key + degree) % 12;
    const tones = quality.slice(1).map((interval) => (rootPc + interval) % 12);
    const low = 46 + rootPc;
    const pick = (target) => {
      let note = tones[0] + 60;
      let cost = Infinity;
      for (let n = 52; n < 84; n++) {
        if (!tones.includes(n % 12) && n % 12 !== rootPc) continue;
        const c = Math.abs(n - target) + Math.max(0, Math.abs(n - previous) - 7) * 0.35;
        if (c < cost) {
          cost = c;
          note = n;
        }
      }
      previous = note;
      return note;
    };
    const chord = [low, pick(58), pick(65), pick(72)];
    const at = 0.08 + b * bar;
    const held = b % 8 === 7 ? bar * 0.55 : bar * 0.9;
    const stab = b % 4 === 2;
    chord.forEach((note, i) => {
      const when = at + i * (0.014 + random() * 0.012);
      playNote(
        piano,
        bank,
        note,
        when,
        stab ? quarter * 1.3 : held,
        stab ? 0.28 : 0.38,
        -0.28 + i * 0.16,
      );
      if (stab)
        playNote(
          piano,
          bank,
          note + (i === 3 ? 0 : 12),
          when + quarter * 2.5,
          quarter * 1.1,
          0.1,
          0.2,
        );
    });
    if (b % 8 !== 4) {
      const step = quarter / 2;
      for (let s = 0; s < 8; s++) {
        const off = s % 2 === 1;
        const when = at + s * step + (off ? quarter * 0.16 : 0) + (random() - 0.5) * 0.012;
        const hatGain = (s % 2 === 0 ? 0.22 : 0.13) * (random() < 0.1 ? 0 : 1);
        if (hatGain)
          mix(
            beat,
            s === 7 && b % 4 === 3 ? open : hat,
            when,
            1,
            hatGain * 0.8,
            hatGain,
            0.12,
            0.02,
          );
      }
      mix(beat, kick, at + (random() - 0.5) * 0.008, 1, 0.32, 0.32, 0.22, 0.02);
      if (random() < 0.72) mix(beat, kick, at + quarter * 2.66, 1, 0.14, 0.14, 0.16, 0.02);
      mix(beat, snare, at + quarter + (random() - 0.5) * 0.01, 1, 0.2, 0.24, 0.18, 0.03);
      mix(beat, snare, at + quarter * 3 + (random() - 0.5) * 0.01, 1, 0.18, 0.22, 0.18, 0.03);
    }
    if (b % 4 !== 3 && b > 0) {
      const scale = [0, 2, 3, 5, 7, 8, 10];
      let cursor = 7 + (seed % 3);
      for (let s = 0; s < 8; s++) {
        if (random() > 0.34) continue;
        const dir = random() < 0.5 ? -1 : 1;
        const jump = random() < 0.62 ? 1 : random() < 0.8 ? 2 : 0;
        cursor = Math.max(0, Math.min(14, cursor + dir * jump));
        const pc = (key + scale[cursor % 7]) % 12;
        const note = 72 + ((pc - (72 % 12) + 12) % 12) + (cursor > 10 ? 12 : 0);
        const when = at + (s + (s % 2 === 1 ? 0.42 : 0)) * (quarter / 2);
        playNote(piano, bank, note, when, quarter * 0.9, 0.16, 0.25);
      }
    }
  }
  return { piano, beat, masterHz: 3400, pianoHz: 1400, noise: 0.012, wow: 0.45, bpm };
}

function noiseSample(seed, i) {
  let x = (seed + i * 747796405) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  return (((x ^ (x >>> 15)) >>> 0) / 4294967296) * 2 - 1;
}

function synthKick() {
  const n = Math.floor(0.42 * SR);
  const left = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase += (2 * Math.PI * (52 + 210 * Math.exp(-t * 45))) / SR;
    const body = Math.sin(phase) * Math.exp(-t * 10.5);
    const click = noiseSample(3, i) * Math.exp(-t * 220);
    left[i] = Math.tanh(1.35 * body + 0.18 * click);
  }
  return { left, right: left };
}

function synthSnare(seed) {
  const n = Math.floor(0.36 * SR);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const bp = biquad("highpass", 900, 0.7);
  const bp2 = { ...bp };
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p1 += (2 * Math.PI * 188) / SR;
    p2 += (2 * Math.PI * 332) / SR;
    const tone = (Math.sin(p1) * 0.55 + Math.sin(p2) * 0.3) * Math.exp(-t * 22);
    const air = tick(bp, noiseSample(seed, i)) * Math.exp(-t * 11);
    const airR = tick(bp2, noiseSample(seed ^ 17, i)) * Math.exp(-t * 11);
    left[i] = Math.tanh(tone + air * 1.4);
    right[i] = Math.tanh(tone + airR * 1.4);
  }
  return { left, right };
}

function synthHat(seed, decay = 0.045) {
  const n = Math.floor(0.22 * SR);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const hpL = biquad("highpass", 6200, 0.7);
  const hpR = biquad("highpass", 6800, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.exp(-t / decay) * (1 - Math.exp(-t * 800));
    left[i] = tick(hpL, noiseSample(seed, i)) * env * 0.8;
    right[i] = tick(hpR, noiseSample(seed ^ 9, i)) * env * 0.8;
  }
  return { left, right };
}

function pink(n, amount, seed) {
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0;
  let c0 = 0,
    c1 = 0,
    c2 = 0,
    c3 = 0,
    c4 = 0,
    c5 = 0,
    c6 = 0;
  for (let i = 0; i < n; i++) {
    const w = noiseSample(seed, i);
    const v = noiseSample(seed ^ 4, i);
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    left[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * amount;
    b6 = w * 0.115926;
    c0 = 0.99886 * c0 + v * 0.0555179;
    c1 = 0.99332 * c1 + v * 0.0750759;
    c2 = 0.969 * c2 + v * 0.153852;
    c3 = 0.8665 * c3 + v * 0.3104856;
    c4 = 0.55 * c4 + v * 0.5329522;
    c5 = -0.7616 * c5 - v * 0.016898;
    right[i] = (c0 + c1 + c2 + c3 + c4 + c5 + c6 + v * 0.5362) * amount;
    c6 = v * 0.115926;
  }
  return { left, right };
}

function crackle(n, seed) {
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const random = rng(seed);
  const hp = biquad("highpass", 1800, 0.7);
  for (let i = 0; i < n; i++) {
    let x = 0;
    if (random() < 3.5 / SR) x = (random() * 2 - 1) * (random() < 0.08 ? 0.55 : 0.16);
    const y = tick(hp, x);
    left[i] = y;
    right[i] = y * 0.8;
  }
  return { left, right };
}

function wow(bus, depth) {
  const n = bus.left.length;
  const lineL = new Float32Array(SR);
  const lineR = new Float32Array(SR);
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    lineL[i % SR] = bus.left[i];
    lineR[i % SR] = bus.right[i];
    const t = i / SR;
    const delay =
      (0.007 +
        depth * 0.004 * Math.sin(2 * Math.PI * 0.21 * t) +
        depth * 0.0015 * Math.sin(2 * Math.PI * 0.53 * t)) *
      SR;
    const read = (line) => {
      let p = i - delay;
      while (p < 0) p += SR;
      const idx = Math.floor(p) % SR;
      const frac = p - Math.floor(p);
      return line[idx] * (1 - frac) + line[(idx + 1) % SR] * frac;
    };
    outL[i] = read(lineL);
    outR[i] = read(lineR);
  }
  bus.left = outL;
  bus.right = outR;
}

function room(bus, send) {
  const n = bus.left.length;
  const taps = [0.029, 0.041, 0.053, 0.067].map((s) => ({
    length: Math.round(s * SR),
    bufL: null,
    bufR: null,
    i: 0,
    lpL: 0,
    lpR: 0,
  }));
  for (const tap of taps) {
    tap.bufL = new Float32Array(tap.length);
    tap.bufR = new Float32Array(tap.length);
  }
  for (let i = 0; i < n; i++) {
    let l = 0;
    let r = 0;
    for (const tap of taps) {
      const yl = tap.bufL[tap.i];
      const yr = tap.bufR[tap.i];
      tap.lpL += 0.35 * (yl - tap.lpL);
      tap.lpR += 0.35 * (yr - tap.lpR);
      tap.bufL[tap.i] = bus.left[i] * send + tap.lpL * 0.42;
      tap.bufR[tap.i] = bus.right[i] * send + tap.lpR * 0.42;
      tap.i = (tap.i + 1) % tap.length;
      l += yl;
      r += yr;
    }
    bus.left[i] += l * 0.18;
    bus.right[i] += r * 0.18;
  }
}

function shape(bus, lowpassHz) {
  const n = bus.left.length;
  const fl = biquad("lowpass", lowpassHz, 0.7);
  const fr = biquad("lowpass", lowpassHz, 0.7);
  let env = 0;
  const attack = Math.exp(-1 / (0.02 * SR));
  const release = Math.exp(-1 / (0.18 * SR));
  for (let i = 0; i < n; i++) {
    let l = tick(fl, bus.left[i]);
    let r = tick(fr, bus.right[i]);
    const level = Math.max(Math.abs(l), Math.abs(r));
    env = level > env ? attack * env + (1 - attack) * level : release * env + (1 - release) * level;
    const over = Math.max(0, env - 0.34);
    const gain = over > 0 ? (0.34 + over / 2.4) / env : 1;
    l *= gain;
    r *= gain;
    bus.left[i] = Math.tanh(l * 1.15);
    bus.right[i] = Math.tanh(r * 1.15);
  }
}

function add(a, b, gain = 1) {
  for (let i = 0; i < a.left.length; i++) {
    a.left[i] += b.left[i] * gain;
    a.right[i] += b.right[i] * gain;
  }
}

function writeWav(path, bus) {
  const n = bus.left.length;
  const wav = Buffer.alloc(44 + n * 4);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + n * 4, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    wav.writeInt16LE(
      Math.max(-32767, Math.min(32767, Math.round(bus.left[i] * 32767))),
      44 + i * 4,
    );
    wav.writeInt16LE(
      Math.max(-32767, Math.min(32767, Math.round(bus.right[i] * 32767))),
      46 + i * 4,
    );
  }
  writeFileSync(path, wav);
}

const [mode = "prototype", seedArg = "307", out = "radio-prototype.wav"] = process.argv.slice(2);
const started = performance.now();
const piano = await loadPiano();
const seed = Number(seedArg);
const plan =
  mode === "reference"
    ? scheduleReference(piano, loadDrums(), seed)
    : schedulePrototype(piano, seed);
const low = biquad("lowpass", plan.pianoHz, 0.7);
plan.piano = filterBuffer(plan.piano, low);
const master = silence();
add(master, plan.piano, 0.9);
add(master, plan.beat, 0.85);
add(master, pink(master.left.length, plan.noise, seed), 1);
if (mode === "prototype") add(master, crackle(master.left.length, seed), 0.35);
room(master, mode === "prototype" ? 0.22 : 0.08);
wow(master, plan.wow);
shape(master, plan.masterHz);
const edge = Math.round(0.04 * SR);
for (let i = 0; i < edge; i++) {
  const g = i / edge;
  master.left[i] *= g;
  master.right[i] *= g;
  master.left[master.left.length - 1 - i] *= g;
  master.right[master.right.length - 1 - i] *= g;
}
writeWav(out, master);
console.log(
  `${out}: ${mode} seed ${seed} ${plan.bpm ?? 78} BPM in ${Math.round(performance.now() - started)}ms`,
);
