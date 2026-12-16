/**
 * Research renderer for two study-radio styles. Not part of the app.
 *
 *   node research/radio-prototype/render-v2.mjs lofi 307 out.wav
 *   node research/radio-prototype/render-v2.mjs jazz 902 out.wav
 *
 * Samples are local files listed in samples.manifest.json. They are not
 * committed. SALAMANDER_DIR defaults to the velocity-1 cache from the
 * earlier prototype; SAMPLE_DIR defaults to /tmp/radio-v2-samples.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SR = 44100;
const SAMPLE_DIR = process.env.SAMPLE_DIR || "/tmp/radio-v2-samples";
const PIANO_DIR = process.env.SALAMANDER_DIR || join(tmpdir(), "startodel-radio-prototype/piano");
const SECONDS = Number(process.env.RADIO_SECONDS || 90);

function rng(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let u = Math.imul(x ^ (x >>> 15), 1 | x);
    u ^= u + Math.imul(u ^ (u >>> 7), 61 | u);
    return ((u ^ (u >>> 14)) >>> 0) / 4294967296;
  };
}

function loadAudio(path) {
  const pcm = path + `.${SR}.f32`;
  if (!existsSync(pcm)) {
    execFileSync(
      "ffmpeg",
      ["-y", "-v", "error", "-i", path, "-ac", "2", "-ar", String(SR), "-f", "f32le", pcm],
      { stdio: "inherit" },
    );
  }
  const raw = readFileSync(pcm);
  const frames = raw.length / 8;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  let peak = 1e-8;
  for (let i = 0; i < frames; i++) {
    left[i] = raw.readFloatLE(i * 8);
    right[i] = raw.readFloatLE(i * 8 + 4);
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const gain = 0.9 / peak;
  for (let i = 0; i < frames; i++) {
    left[i] *= gain;
    right[i] *= gain;
  }
  return { left, right };
}

const PIANO_NAMES = [
  ["C", 0],
  ["Ds", 3],
  ["Fs", 6],
  ["A", 9],
];

function loadPiano() {
  const bank = [];
  for (const octave of [1, 2, 3, 4, 5, 6]) {
    for (const [name, offset] of PIANO_NAMES) {
      const path = join(PIANO_DIR, `${name}${octave}.mp3`);
      if (!existsSync(path)) continue;
      bank.push({ midi: 12 * (octave + 1) + offset, ...loadAudio(path) });
    }
  }
  if (!bank.length) throw new Error(`No Salamander files in ${PIANO_DIR}`);
  bank.sort((a, b) => a.midi - b.midi);
  return bank;
}

function must(path) {
  if (!existsSync(path)) throw new Error(`Missing sample ${path}`);
  return loadAudio(path);
}

function loadKit() {
  const d = (file) => must(join(SAMPLE_DIR, "drums", file));
  const b = (file) => must(join(SAMPLE_DIR, "brushes", file));
  const bass = (file) => must(join(SAMPLE_DIR, "bass", file));
  return {
    piano: loadPiano(),
    kick: [3, 4, 5, 6].map((v) => d(`kickmic_vl${v}.wav`)),
    snare: [3, 4, 5, 6].map((v) => d(`snaremic_vl${v}.wav`)),
    ghost: d("se_vl4_rr1.wav"),
    rim: d("ss_vl4_rr1.wav"),
    hat: [2, 3, 4].map((v) => d(`hc_vl${v}_rr1.wav`)),
    half: d("hh_vl3_rr1.wav"),
    open: [2, 3].map((v) => d(`ho_vl${v}_rr1.wav`)),
    stir: [b("stir_rr1.wav"), b("stir_rr2.wav")],
    flutter: b("flutter_rr1.wav"),
    dig: b("dig_soft.wav"),
    ride: [b("ride_soft.wav"), b("ride_med.wav"), b("ride_hard.wav")],
    bass: [
      [36, bass("c2.wav")],
      [38, bass("d2.wav")],
      [40, bass("e2.wav")],
      [43, bass("g2.wav")],
      [45, bass("a2.wav")],
      [48, bass("c3.wav")],
      [50, bass("d3.wav")],
      [52, bass("e3.wav")],
      [55, bass("g3.wav")],
      [57, bass("a3.wav")],
    ],
    cafe: must(join(SAMPLE_DIR, "ir", "cafe.wav")),
    hall: must(join(SAMPLE_DIR, "ir", "hall.wav")),
    crackle: must(join(SAMPLE_DIR, "vinyl", "crackle.mp3")),
  };
}

function nearestPiano(bank, midi) {
  let best = bank[0];
  let dist = 99;
  for (const sample of bank) {
    const d = Math.abs(sample.midi - midi);
    if (d < dist) {
      dist = d;
      best = sample;
    }
  }
  return best;
}

function nearestBass(bank, midi) {
  let best = bank[0];
  let dist = 99;
  for (const row of bank) {
    const d = Math.abs(row[0] - midi);
    if (d < dist) {
      dist = d;
      best = row;
    }
  }
  return { sample: best[1], rate: 2 ** ((midi - best[0]) / 12) };
}

function silence(frames) {
  return { left: new Float32Array(frames), right: new Float32Array(frames) };
}

function play(bus, sample, when, gain, pan, rate = 1, hold = 99, release = 0.08) {
  if (when >= SECONDS || gain <= 0) return;
  const start = Math.max(0, Math.round(when * SR));
  const fade = Math.max(1, Math.round(release * SR));
  const gate = Math.round(hold * SR);
  const left = gain * Math.sqrt(Math.max(0, 1 - pan));
  const right = gain * Math.sqrt(Math.max(0, 1 + pan));
  const last = Math.min(bus.left.length, start + Math.round((hold + release) * SR));
  for (let i = start; i < last; i++) {
    const pos = (i - start) * rate;
    const idx = Math.floor(pos);
    if (idx + 1 >= sample.left.length) break;
    const frac = pos - idx;
    const l = sample.left[idx] * (1 - frac) + sample.left[idx + 1] * frac;
    const r = sample.right[idx] * (1 - frac) + sample.right[idx + 1] * frac;
    const age = i - start;
    const env = age > gate ? Math.exp(-((age - gate) / fade) * 3.2) : 1;
    bus.left[i] += l * left * env;
    bus.right[i] += r * right * env;
  }
}

function pick(list, random) {
  return list[Math.floor(random() * list.length)];
}

function layer(list, velocity) {
  const index = Math.max(0, Math.min(list.length - 1, Math.floor(velocity * list.length)));
  return list[index];
}

const QUALITY = {
  m9: [0, 3, 7, 10, 14],
  m11: [0, 3, 7, 10, 17],
  M9: [0, 4, 7, 11, 14],
  dom13: [0, 4, 7, 10, 14, 21],
  dom9: [0, 4, 7, 10, 14],
};

function voiceLead(pcs, previous, low, high) {
  const notes = [];
  let cursor = previous.slice();
  if (!cursor.length) cursor = [low + 5, low + 10, low + 14, low + 19];
  for (const target of cursor) {
    let best = pcs[0] + 60;
    let cost = 1e9;
    for (let midi = low; midi <= high; midi++) {
      if (!pcs.includes(((midi % 12) + 12) % 12)) continue;
      const c = Math.abs(midi - target) + (notes.includes(midi) ? 12 : 0);
      if (c < cost) {
        cost = c;
        best = midi;
      }
    }
    notes.push(best);
  }
  notes.sort((a, b) => a - b);
  return notes;
}

function chordPcs(root, quality) {
  return quality.map((interval) => (root + interval) % 12);
}

function scheduleLofi(kit, seed) {
  const random = rng(seed);
  const bpm = 74 + Math.floor(random() * 13);
  const quarter = 60 / bpm;
  const bar = quarter * 4;
  const key = [0, 2, 3, 5, 7, 8, 10][Math.floor(random() * 7)];
  const forms = [
    [
      [0, "m9"],
      [8, "M9"],
      [3, "M9"],
      [10, "dom9"],
      [0, "m11"],
      [8, "M9"],
      [5, "m9"],
      [7, "dom13"],
    ],
    [
      [0, "m9"],
      [5, "m9"],
      [10, "dom9"],
      [3, "M9"],
      [2, "m9"],
      [7, "dom13"],
      [0, "m11"],
      [0, "m9"],
    ],
    [
      [0, "m9"],
      [8, "M9"],
      [0, "m11"],
      [7, "dom9"],
      [5, "m9"],
      [3, "M9"],
      [10, "dom9"],
      [0, "m9"],
    ],
  ];
  const order = [0, 1, 0, 2];
  const events = [];
  const kicks = [];
  let previous = [];
  const bars = Math.floor((SECONDS - 0.4) / bar);
  for (let b = 0; b < bars; b++) {
    const section = order[Math.floor(b / 8) % order.length];
    const chart = forms[section];
    const [degree, quality] = chart[b % 8];
    const root = (key + degree) % 12;
    const at = b * bar;
    const swing = 0.26;
    const eighth = quarter / 2;
    const hatTime = (step) => at + step * eighth + (step % 2 ? eighth * swing : 0);
    const sparse = section === 2 && b % 8 > 3;
    if (!sparse) {
      const kickVel = 0.72 + random() * 0.28;
      events.push({
        bus: "drum",
        sample: layer(kit.kick, kickVel),
        time: at + (random() - 0.5) * 0.006,
        gain: 1.05 + kickVel * 0.25,
        pan: 0,
      });
      kicks.push(at);
      if (random() < 0.8) {
        const t = hatTime(5) + quarter * 0.15;
        events.push({
          bus: "drum",
          sample: layer(kit.kick, 0.35),
          time: t,
          gain: 0.28 + random() * 0.12,
          pan: 0,
        });
        kicks.push(t);
      }
      if (b % 2 === 0 && random() < 0.55) {
        events.push({
          bus: "drum",
          sample: layer(kit.kick, 0.25),
          time: at + quarter * 2 + (random() - 0.5) * 0.008,
          gain: 0.18,
          pan: 0,
        });
      }
      for (const beat of [1, 3]) {
        const vel = 0.55 + random() * 0.4;
        events.push({
          bus: "drum",
          sample: layer(kit.snare, vel),
          time: at + beat * quarter + (random() - 0.5) * 0.01,
          gain: 0.42 + vel * 0.28,
          pan: beat === 1 ? -0.08 : 0.1,
        });
      }
      if (random() < 0.7)
        events.push({
          bus: "drum",
          sample: kit.ghost,
          time: hatTime(3),
          gain: 0.08 + random() * 0.05,
          pan: -0.15,
        });
      if (b % 8 === 7)
        events.push({
          bus: "drum",
          sample: kit.rim,
          time: at + quarter * 3.5,
          gain: 0.22,
          pan: 0.2,
        });
      for (let step = 0; step < 8; step++) {
        if (random() < 0.08) continue;
        const accent = step % 2 === 1 ? 0.22 : 0.14;
        const open = step === 7 && b % 4 === 3;
        events.push({
          bus: "drum",
          sample: open ? pick(kit.open, random) : layer(kit.hat, 0.3 + random() * 0.6),
          time: hatTime(step) + (random() - 0.5) * 0.006,
          gain: open ? 0.2 : accent * (0.75 + random() * 0.5),
          pan: 0.35,
        });
      }
    } else if (b % 2 === 0) {
      events.push({
        bus: "drum",
        sample: layer(kit.kick, 0.4),
        time: at,
        gain: 0.45,
        pan: 0,
      });
      kicks.push(at);
    }
    const pcs = chordPcs(root, QUALITY[quality]);
    const notes = voiceLead(pcs, previous, 52, 79);
    previous = notes;
    const long = b % 2 === 0 || section === 0;
    notes.forEach((midi, i) => {
      const sample = nearestPiano(kit.piano, midi);
      events.push({
        bus: "piano",
        sample,
        rate: 2 ** ((midi - sample.midi) / 12),
        time: at + i * (0.016 + random() * 0.012),
        gain: (i === 0 ? 0.06 : 0.075) * (long ? 1 : 0.72),
        pan: -0.35 + i * 0.22,
        hold: long ? bar * 0.92 : quarter * 1.7,
        release: 0.45,
      });
    });
    if (!long) {
      notes.forEach((midi, i) => {
        const sample = nearestPiano(kit.piano, midi);
        events.push({
          bus: "piano",
          sample,
          rate: 2 ** ((midi - sample.midi) / 12),
          time: at + quarter * 2.5 + i * 0.014,
          gain: 0.12,
          pan: -0.2 + i * 0.16,
          hold: quarter * 1.3,
          release: 0.3,
        });
      });
    }
    const low = 36 + root;
    const fifth = low + 7 > 48 ? low - 5 : low + 7;
    const bassHit = (midi, beat, gain) => {
      const found = nearestBass(kit.bass, midi);
      events.push({
        bus: "bass",
        sample: found.sample,
        rate: found.rate,
        time: at + beat * quarter,
        gain,
        pan: 0,
        hold: quarter * 0.95,
        release: 0.12,
      });
    };
    bassHit(low, 0, 0.42);
    if (!sparse) bassHit(b % 2 ? fifth : low + 12 > 50 ? low : low + 12, 2, 0.28);
    if (b % 4 === 3) bassHit(low + 10 > 48 ? low - 2 : low + 10, 3.5, 0.18);
    if (b % 4 === 2 && section !== 2) {
      const scale = [0, 2, 3, 5, 7, 8, 10];
      let cursor = 4 + (seed % 3);
      for (let step = 0; step < 6; step++) {
        if (random() > 0.45) continue;
        cursor = Math.max(
          0,
          Math.min(10, cursor + (random() < 0.5 ? -1 : 1) * (random() < 0.7 ? 1 : 2)),
        );
        const pc = (key + scale[cursor % 7]) % 12;
        const midi = 72 + ((pc - 0 + 12) % 12);
        const sample = nearestPiano(kit.piano, midi);
        events.push({
          bus: "piano",
          sample,
          rate: 2 ** ((midi - sample.midi) / 12),
          time: hatTime(step) + quarter * 0.5,
          gain: 0.11,
          pan: 0.28,
          hold: quarter * 0.8,
          release: 0.25,
        });
      }
    }
  }
  return {
    bpm,
    events,
    kicks,
    crackle: 0.04,
    pianoHz: 1000,
    masterHz: 2400,
    reverb: "hall",
    wet: 0.14,
    wow: 0.55,
  };
}

function scheduleJazz(kit, seed) {
  const random = rng(seed ^ 0x9e3779b9);
  const bpm = 96 + Math.floor(random() * 16);
  const quarter = 60 / bpm;
  const bar = quarter * 4;
  const key = [0, 2, 3, 5, 7, 9, 10][Math.floor(random() * 7)];
  // ii V I vi, then a bridge that aims at ii.
  const pages = [
    [
      [2, "m9"],
      [7, "dom13"],
      [0, "M9"],
      [9, "m9"],
      [2, "m9"],
      [7, "dom9"],
      [0, "M9"],
      [0, "M9"],
    ],
    [
      [4, "m9"],
      [9, "dom13"],
      [2, "m9"],
      [7, "dom9"],
      [4, "m11"],
      [9, "dom13"],
      [2, "m9"],
      [7, "dom13"],
    ],
  ];
  const events = [];
  let previous = [];
  let walk = 40 + key;
  const bars = Math.floor((SECONDS - 0.3) / bar);
  for (let b = 0; b < bars; b++) {
    const bridge = Math.floor(b / 8) % 4 === 2;
    const chart = pages[bridge ? 1 : 0];
    const [degree, quality] = chart[b % 8];
    const root = (key + degree) % 12;
    const at = b * bar;
    const pcs = chordPcs(root, QUALITY[quality]);
    const tones = pcs.map((pc) => pc);
    const notes = voiceLead(tones, previous, 58, 81);
    previous = notes;
    const pattern = b % 4;
    const hits =
      pattern === 0 ? [0, 2.5] : pattern === 1 ? [1.66] : pattern === 2 ? [0.5, 2] : [0, 3];
    for (const beat of hits) {
      notes.forEach((midi, i) => {
        const sample = nearestPiano(kit.piano, midi);
        events.push({
          bus: "piano",
          sample,
          rate: 2 ** ((midi - sample.midi) / 12),
          time: at + beat * quarter + i * 0.018 + (random() - 0.5) * 0.008,
          gain: beat < 1 ? 0.2 : 0.15,
          pan: -0.28 + i * 0.18,
          hold: quarter * (pattern === 1 ? 1.4 : 1.8),
          release: 0.35,
        });
      });
    }
    const next = chart[(b + 1) % 8];
    const nextRoot = (key + next[0]) % 12;
    for (let beat = 0; beat < 4; beat++) {
      let target;
      if (beat === 3) target = 36 + ((nextRoot + 11) % 12);
      else {
        const choices = [root, (root + 3) % 12, (root + 7) % 12, (root + 10) % 12].map(
          (pc) => 36 + pc,
        );
        target = choices.reduce((best, midi) =>
          Math.abs(midi + (midi < walk - 5 ? 12 : 0) - walk) <
          Math.abs(best + (best < walk - 5 ? 12 : 0) - walk)
            ? midi
            : best,
        );
        if (target < 36) target += 12;
        if (target > 50) target -= 12;
      }
      walk = target < 36 ? target + 12 : target > 55 ? target - 12 : target;
      const found = nearestBass(kit.bass, walk);
      events.push({
        bus: "bass",
        sample: found.sample,
        rate: found.rate,
        time: at + beat * quarter + (random() - 0.5) * 0.012,
        gain: beat === 0 ? 0.4 : 0.32,
        pan: 0,
        hold: quarter * 0.86,
        release: 0.08,
      });
    }
    const skip = 2 / 3;
    const ride = [0, 1, 1 + skip, 2, 3, 3 + skip];
    ride.forEach((beat, i) => {
      const accent = i === 2 || i === 5;
      events.push({
        bus: "drum",
        sample: kit.ride[accent ? 2 : i % 2],
        time: at + beat * quarter + (random() - 0.5) * 0.005,
        gain: accent ? 0.22 : 0.12,
        pan: 0.25,
        hold: 1.2,
        release: 0.05,
      });
    });
    if (b % 2 === 0)
      events.push({
        bus: "drum",
        sample: kit.stir[b % 4 === 0 ? 0 : 1],
        time: at,
        gain: 0.16,
        pan: -0.2,
        hold: bar * 1.7,
        release: 0.2,
      });
    if (b % 8 === 7) {
      events.push({
        bus: "drum",
        sample: kit.flutter,
        time: at + quarter * 2.5,
        gain: 0.2,
        pan: -0.1,
        hold: 1.4,
        release: 0.1,
      });
      events.push({
        bus: "drum",
        sample: kit.dig,
        time: at + quarter * 3.66,
        gain: 0.24,
        pan: 0.05,
        hold: 0.4,
        release: 0.05,
      });
    }
  }
  return {
    bpm,
    events,
    kicks: [],
    crackle: 0.02,
    pianoHz: 4800,
    masterHz: 9000,
    reverb: "cafe",
    wet: 0.28,
    wow: 0.12,
  };
}

function renderEvents(kit, plan) {
  const frames = Math.floor(SECONDS * SR);
  const piano = silence(frames);
  const drum = silence(frames);
  const bass = silence(frames);
  for (const event of plan.events) {
    const bus = event.bus === "piano" ? piano : event.bus === "bass" ? bass : drum;
    play(
      bus,
      event.sample,
      event.time,
      event.gain,
      event.pan,
      event.rate || 1,
      event.hold || 8,
      event.release || 0.06,
    );
  }
  if (plan.kicks.length) {
    for (const time of plan.kicks) {
      const start = Math.max(0, Math.round(time * SR));
      const n = Math.round(0.14 * SR);
      for (let i = 0; i < n && start + i < frames; i++) {
        const duck = 1 - 0.55 * Math.exp(-i / (0.028 * SR));
        piano.left[start + i] *= duck;
        piano.right[start + i] *= duck;
        bass.left[start + i] *= 0.65 + 0.35 * duck;
        bass.right[start + i] *= 0.65 + 0.35 * duck;
      }
    }
  }
  const master = silence(frames);
  const low = biquad("lowpass", plan.pianoHz, 0.65);
  const lowR = { ...low, x1: 0, x2: 0, y1: 0, y2: 0 };
  for (let i = 0; i < frames; i++) {
    master.left[i] = tick(low, piano.left[i]) + drum.left[i] + bass.left[i];
    master.right[i] = tick(lowR, piano.right[i]) + drum.right[i] + bass.right[i];
  }
  const crackle = kit.crackle;
  for (let i = 0; i < frames; i++) {
    const j = i % crackle.left.length;
    master.left[i] += crackle.left[j] * plan.crackle;
    master.right[i] += crackle.right[j] * plan.crackle;
  }
  const ir = plan.reverb === "cafe" ? kit.cafe : kit.hall;
  const sendL = new Float32Array(frames);
  const sendR = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    sendL[i] = piano.left[i] * 0.8 + drum.left[i] * 0.12;
    sendR[i] = piano.right[i] * 0.8 + drum.right[i] * 0.12;
  }
  const wet = convolve(sendL, sendR, ir);
  for (let i = 0; i < frames; i++) {
    master.left[i] += wet.left[i] * plan.wet;
    master.right[i] += wet.right[i] * plan.wet;
  }
  const masterFilter = biquad("lowpass", plan.masterHz, 0.7);
  const masterFilterR = { ...masterFilter };
  for (let i = 0; i < frames; i++) {
    master.left[i] = tick(masterFilter, master.left[i]);
    master.right[i] = tick(masterFilterR, master.right[i]);
  }
  wow(master, plan.wow);
  shape(master);
  return { master, bpm: plan.bpm };
}

function biquad(type, freq, q) {
  const w0 = (2 * Math.PI * freq) / SR;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const b0 = (1 - cos) / 2;
  const b1 = 1 - cos;
  const b2 = b0;
  const a0 = 1 + alpha;
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
    x1: 0,
    x2: 0,
    y1: 0,
    y2: 0,
    type,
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

function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((2 * Math.PI) / len) * (inverse ? 1 : -1);
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
        const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const next = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = next;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function convolve(left, right, ir) {
  const irLen = Math.min(ir.left.length, 8192);
  const n = 16384;
  const half = 8192;
  const irReL = new Float32Array(n);
  const irImL = new Float32Array(n);
  const irReR = new Float32Array(n);
  const irImR = new Float32Array(n);
  for (let i = 0; i < irLen; i++) {
    const window = 0.5 - 0.5 * Math.cos((Math.PI * (irLen - i)) / irLen);
    irReL[i] = ir.left[i] * window;
    irReR[i] = ir.right[i] * window;
  }
  fft(irReL, irImL);
  fft(irReR, irImR);
  const outL = new Float32Array(left.length);
  const outR = new Float32Array(right.length);
  const reL = new Float32Array(n);
  const imL = new Float32Array(n);
  const reR = new Float32Array(n);
  const imR = new Float32Array(n);
  for (let start = 0; start < left.length; start += half) {
    reL.fill(0);
    imL.fill(0);
    reR.fill(0);
    imR.fill(0);
    const count = Math.min(half, left.length - start);
    for (let i = 0; i < count; i++) {
      reL[i] = left[start + i];
      reR[i] = right[start + i];
    }
    fft(reL, imL);
    fft(reR, imR);
    for (let i = 0; i < n; i++) {
      const a = reL[i] * irReL[i] - imL[i] * irImL[i];
      const b = reL[i] * irImL[i] + imL[i] * irReL[i];
      reL[i] = a;
      imL[i] = b;
      const c = reR[i] * irReR[i] - imR[i] * irImR[i];
      const d = reR[i] * irImR[i] + imR[i] * irReR[i];
      reR[i] = c;
      imR[i] = d;
    }
    fft(reL, imL, true);
    fft(reR, imR, true);
    for (let i = 0; i < n && start + i < outL.length; i++) {
      outL[start + i] += reL[i];
      outR[start + i] += reR[i];
    }
  }
  return { left: outL, right: outR };
}

function wow(bus, depth) {
  if (depth <= 0) return;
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
      (0.006 +
        depth * 0.0035 * Math.sin(2 * Math.PI * 0.18 * t) +
        depth * 0.0014 * Math.sin(2 * Math.PI * 0.47 * t + 1.2)) *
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

function shape(bus) {
  const n = bus.left.length;
  let env = 0;
  const attack = Math.exp(-1 / (0.012 * SR));
  const release = Math.exp(-1 / (0.16 * SR));
  for (let i = 0; i < n; i++) {
    const level = Math.max(Math.abs(bus.left[i]), Math.abs(bus.right[i]));
    env = level > env ? attack * env + (1 - attack) * level : release * env + (1 - release) * level;
    const over = Math.max(0, env - 0.42);
    const gain = over > 0 ? (0.42 + over / 2.2) / env : 1;
    const fade = Math.min(1, i / (0.03 * SR), (n - i) / (0.08 * SR));
    bus.left[i] = Math.tanh(bus.left[i] * gain * 1.15) * fade;
    bus.right[i] = Math.tanh(bus.right[i] * gain * 1.15) * fade;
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

const [style = "lofi", seedArg = "307", out = "radio-v2.wav"] = process.argv.slice(2);
const started = performance.now();
const kit = loadKit();
const loaded = performance.now();
const plan =
  style === "jazz" ? scheduleJazz(kit, Number(seedArg)) : scheduleLofi(kit, Number(seedArg));
const { master, bpm } = renderEvents(kit, plan);
writeWav(out, master);
console.log(
  `${out}: ${style} seed ${seedArg} ${bpm.toFixed(1)} BPM, load ${Math.round(loaded - started)}ms, render ${Math.round(performance.now() - loaded)}ms`,
);
