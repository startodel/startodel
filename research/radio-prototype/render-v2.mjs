/**
 * Research renderer for two study-radio styles. Not part of the app.
 * v4 ports the lofi-engine bar (156 BPM, swung eighths) and a continuous trio.
 *
 *   node research/radio-prototype/render-v2.mjs lofi 307 out.wav
 *   node research/radio-prototype/render-v2.mjs jazz 411 out.wav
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
    kickClick: [3, 4, 5, 6].map((v) => d(`ks_vl${v}_rr1.wav`)),
    snare: [3, 4, 5, 6].map((v) => d(`snaremic_vl${v}.wav`)),
    snareBody: [3, 4, 5, 6].map((v) => d(`sc_vl${v}_rr1.wav`)),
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

function play(bus, sample, when, gain, pan, rate = 1, hold = 99, release = 0.08, mono = false) {
  if (when >= SECONDS || gain <= 0) return;
  const start = Math.max(0, Math.round(when * SR));
  const fade = Math.max(1, Math.round(release * SR));
  const gate = Math.round(hold * SR);
  const last = Math.min(bus.left.length, start + Math.round((hold + release) * SR));
  const balanceL = Math.sqrt(Math.max(0, 1 - pan));
  const balanceR = Math.sqrt(Math.max(0, 1 + pan));
  for (let i = start; i < last; i++) {
    const pos = (i - start) * rate;
    const idx = Math.floor(pos);
    if (idx + 1 >= sample.left.length) break;
    const frac = pos - idx;
    let l = sample.left[idx] * (1 - frac) + sample.left[idx + 1] * frac;
    let r = sample.right[idx] * (1 - frac) + sample.right[idx + 1] * frac;
    if (mono) {
      const mid = (l + r) * 0.5;
      l = mid;
      r = mid;
    }
    const age = i - start;
    const env = age > gate ? Math.exp(-((age - gate) / fade) * 3.2) : 1;
    bus.left[i] += l * gain * balanceL * env;
    bus.right[i] += r * gain * balanceR * env;
  }
}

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

function nudge(random, amount) {
  return (random() * 2 - 1) * amount;
}

// Tone 14.9.17 Transport swing at amount 1, subdivision 8n, ppq 192.
// Quarter-grid events stay put. Off-quarter events slip by up to a third of a beat.
function swung(ticks, quarter, random, human) {
  const ppq = 192;
  let seconds = (ticks / ppq) * quarter;
  if (ticks % ppq !== 0) {
    const progress = (ticks % ppq) / ppq;
    seconds += (quarter / 3) * Math.sin(progress * Math.PI);
  }
  if (human) seconds += nudge(random, human);
  return Math.max(0, seconds);
}

function coverageGap(events, names, seconds) {
  const spans = events
    .filter((event) => names.includes(event.name))
    .map((event) => [event.time, event.time + (event.hold || 0.05) + (event.release || 0) * 0.35])
    .sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let worst = 0;
  for (const [start, end] of spans) {
    if (start > seconds) break;
    if (start - covered > worst) worst = start - covered;
    covered = Math.max(covered, end);
  }
  if (seconds - covered > worst) worst = seconds - covered;
  return worst;
}

function missingBars(events, name, bar, bars) {
  let missing = 0;
  for (let index = 0; index < bars; index++) {
    const start = index * bar - 0.03;
    const end = (index + 1) * bar - 0.03;
    if (!events.some((event) => event.name === name && event.time >= start && event.time < end))
      missing += 1;
  }
  return missing;
}

const LOFI_CHORDS = [
  { semi: 0, intervals: [0, 4, 7, 11, 14, 17, 21], next: [1, 2, 3, 4, 5, 6] },
  { semi: 2, intervals: [0, 3, 7, 10, 14, 17, 21], next: [2, 4, 6] },
  { semi: 4, intervals: [0, 3, 7, 10, 13, 17, 20], next: [3, 5] },
  { semi: 5, intervals: [0, 4, 7, 11, 14, 18, 21], next: [1, 4] },
  { semi: 7, intervals: [0, 4, 7, 10, 14, 17, 21], next: [0, 2, 5] },
  { semi: 9, intervals: [0, 3, 7, 10, 14, 17, 20], next: [1, 3] },
  { semi: 11, intervals: [0, 3, 6, 10, 13, 17, 20], next: [0, 2] },
];
const INTERVAL_WEIGHTS = [0.1, 0.3, 0.2, 0.15, 0.15, 0.025, 0.025, 0.05];
const FIVE_TO_FIVE = [-5, -3, -1, 0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19];

function nextChord(random) {
  const choice = (chord) => chord.next[Math.floor(random() * chord.next.length)];
  let chord = LOFI_CHORDS[Math.floor(random() * LOFI_CHORDS.length)];
  const progression = [];
  for (let i = 0; i < 8; i++) {
    progression.push(chord);
    chord = LOFI_CHORDS[choice(chord)];
  }
  return progression;
}

function closeVoicing(chord, random) {
  const upper = chord.intervals.slice(1, 4);
  for (let i = upper.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const swap = upper[i];
    upper[i] = upper[j];
    upper[j] = swap;
  }
  for (let i = 1; i < upper.length; i++) while (upper[i] < upper[i - 1]) upper[i] += 12;
  const notes = [0, ...upper];
  for (let i = 1; i < notes.length; i++) while (notes[i] > 16) notes[i] -= 12;
  notes.sort((a, b) => a - b);
  return notes;
}

function scaleStep(random, downRoom, upRoom) {
  const down = downRoom > 1;
  const up = upRoom > 1;
  if (!down && !up) return 0;
  const descend = down && (!up || random() < 0.5);
  const weights = INTERVAL_WEIGHTS.slice(0, descend ? downRoom : upRoom);
  const roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = 0;
  let dist = 0;
  for (; dist < weights.length; dist++) {
    cursor += weights[dist];
    if (roll <= cursor) break;
  }
  dist = Math.min(dist, 2);
  return descend ? -dist : dist;
}

function motifOf(random) {
  let pos = 6;
  const motif = [pos];
  for (let i = 0; i < 3; i++) {
    const roomDown = Math.min(pos - 4, 4);
    const roomUp = Math.min(10 - pos, 4);
    pos = Math.max(4, Math.min(10, pos + scaleStep(random, roomDown, roomUp)));
    motif.push(pos);
  }
  return motif;
}

function placeNote(events, kit, midi, time, gain, pan, hold, release, name) {
  const sample = nearestPiano(kit.piano, midi);
  events.push({
    bus: "piano",
    sample,
    rate: 2 ** ((midi - sample.midi) / 12),
    time,
    gain,
    pan,
    hold,
    release,
    name,
  });
}

/**
 * Lo-fi groove taken from lofi-engine (MIT, PlayButton.svelte + Chord.ts):
 * 156 BPM, swing 1, chords on the whole note, kick on the 8n cell
 * [x . . . . . . x | x . . . . . . .], snare on beat 3, hats on quarters.
 * Study radio keeps that cell on every bar. It does not copy the engine's
 * random instrument dropouts, the 10% ghost kick, or the 2 second filter dip.
 * There is no bass instrument in the engine; the low end is the kick.
 */
function scheduleLofi(kit, seed) {
  const random = rng(seed);
  const bpm = 156;
  const quarter = 60 / bpm;
  const bar = quarter * 4;
  const ppq = 192;
  const barTicks = ppq * 4;
  const key = Math.floor(random() * 12);
  const events = [];
  const kicks = [];
  let progression = nextChord(random);
  let motif = motifOf(random);
  let chordIndex = 0;
  const bars = Math.floor((SECONDS - 0.25) / bar);
  for (let index = 0; index < bars; index++) {
    if (index > 0 && index % 32 === 0) {
      progression = nextChord(random);
      motif = motifOf(random);
      chordIndex = 0;
    }
    const chord = progression[chordIndex % progression.length];
    chordIndex += 1;
    const origin = index * barTicks;
    const body = kit.kick[2 + (index % 2)];
    const click = kit.kickClick[2 + (index % 2)];
    // Bar 2 of the engine cell has only the downbeat, plus a ghost the engine
    // plays 10% of the time. Play that ghost every time, quieter, so the bar
    // does not dip.
    const kickTicks =
      index % 2 === 0
        ? [
            [0, 1],
            [7 * (ppq / 2), 0.72],
          ]
        : [
            [0, 1],
            [ppq, 0.7],
            [3 * ppq, 0.85],
          ];
    for (const [tick, scale] of kickTicks) {
      const time = swung(origin + tick, quarter, random, 0.012);
      events.push({
        bus: "kit",
        sample: body,
        time,
        gain: 1.4 * scale,
        pan: 0,
        mono: true,
        name: "kick",
      });
      events.push({
        bus: "kit",
        sample: click,
        time,
        gain: 0.14 * scale,
        pan: 0.08,
        name: "kick-click",
      });
      kicks.push(time);
    }
    const snareAt = swung(origin + ppq * 2, quarter, random, 0.01);
    events.push({
      bus: "kit",
      sample: kit.snare[2 + (index % 2)],
      time: snareAt,
      gain: 0.48,
      pan: 0.05,
      name: "snare",
    });
    events.push({
      bus: "kit",
      sample: kit.snareBody[2 + (index % 2)],
      time: snareAt,
      gain: 0.22,
      pan: 0,
      mono: true,
      name: "snare-body",
    });
    for (let beat = 0; beat < 4; beat++) {
      events.push({
        bus: "cymbal",
        sample: kit.hat[0],
        time: swung(origin + beat * ppq, quarter, random, 0.006),
        gain: 0.09,
        pan: 0.28,
        name: "hat",
      });
    }
    const chordTime = Math.max(0, index * bar + nudge(random, 0.01));
    const root = 48 + key + chord.semi;
    closeVoicing(chord, random).forEach((interval, voice) => {
      placeNote(
        events,
        kit,
        root + interval,
        chordTime,
        0.3,
        -0.1 + voice * 0.06,
        bar * 0.94,
        0.14,
        "chord",
      );
    });
    for (const [step, beat] of [
      [0, 0],
      [1, 2],
    ]) {
      const pos = motif[(index % 2) * 2 + step];
      placeNote(
        events,
        kit,
        60 + key + FIVE_TO_FIVE[pos],
        index * bar + beat * quarter + nudge(random, 0.008),
        0.06,
        0.1,
        quarter * 1.7,
        0.12,
        "motif",
      );
    }
  }
  return {
    bpm,
    events,
    kicks,
    crackle: 0.018,
    pianoHp: 110,
    mud: -2.2,
    pianoHz: 2600,
    masterHz: 5000,
    shelf: -2,
    hatHz: 3000,
    kitHp: 28,
    kitHz: 5200,
    drive: 2.15,
    pump: 5.5,
    reverb: "hall",
    wet: 0.06,
    wow: 0,
    pianoWidth: 0.9,
    cymbalWidth: 1.15,
    audit: {
      bar,
      bars,
      kickMissing: missingBars(events, "kick", bar, bars),
      snareMissing: missingBars(events, "snare", bar, bars),
      pianoGap: coverageGap(events, ["chord", "motif"], bars * bar),
    },
  };
}

const JAZZ_M7 = [0, 3, 7, 10];
const JAZZ_7 = [0, 4, 7, 10];
const JAZZ_MAJ = [0, 4, 7, 11];
const JAZZ_CHARTS = [
  [
    { deg: 2, third: 3, pcs: JAZZ_M7 },
    { deg: 7, third: 4, pcs: JAZZ_7 },
    { deg: 0, third: 4, pcs: JAZZ_MAJ },
    { deg: 9, third: 3, pcs: JAZZ_M7 },
  ],
  [
    { deg: 0, third: 4, pcs: JAZZ_MAJ },
    { deg: 9, third: 3, pcs: JAZZ_M7 },
    { deg: 2, third: 3, pcs: JAZZ_M7 },
    { deg: 7, third: 4, pcs: JAZZ_7 },
  ],
];

function bassMidi(target, previous) {
  let midi = target;
  while (midi - previous > 7) midi -= 12;
  while (previous - midi > 7) midi += 12;
  while (midi < 36) midi += 12;
  while (midi > 55) midi -= 12;
  return midi;
}

/**
 * Medium swing trio. The same comping cell, walk, and ride pattern run
 * every bar. The head is four chord tones inside the comping register.
 */
function scheduleJazz(kit, seed) {
  const random = rng(seed ^ 0x9e3779b9);
  const bpm = 104 + (Math.abs(seed) % 3) * 4;
  const quarter = 60 / bpm;
  const eighth = quarter / 2;
  const bar = quarter * 4;
  const key = Math.floor(random() * 12);
  const chart = JAZZ_CHARTS[(seed >>> 3) % 2];
  const events = [];
  const bars = Math.floor((SECONDS - 0.3) / bar);
  let previousVoicing = [];
  let previousBass = 40 + key;
  for (let index = 0; index < bars; index++) {
    const chord = chart[index % chart.length];
    const next = chart[(index + 1) % chart.length];
    const at = index * bar;
    const rootPc = (key + chord.deg) % 12;
    const notes = voiceLead(chordPcs(rootPc, chord.pcs), previousVoicing, 52, 69);
    previousVoicing = notes;
    const comp = [
      [0, quarter * 1.55],
      [quarter + eighth * (5 / 3), quarter * 1.45],
      [3 * quarter + eighth * (5 / 3), quarter * 1.15],
    ];
    for (const [offset, hold] of comp) {
      notes.forEach((midi, voice) => {
        placeNote(events, kit, midi, at + offset, 0.2, -0.06 + voice * 0.05, hold, 0.32, "comp");
      });
    }
    const headTones = [0, chord.third, 7, chord.third];
    const headRoot = 64 + rootPc;
    for (const [step, beat] of [
      [0, 0],
      [1, 2],
    ]) {
      placeNote(
        events,
        kit,
        headRoot + headTones[(index % 2) * 2 + step],
        at + beat * quarter,
        0.07,
        0.06,
        quarter * 1.35,
        0.28,
        "head",
      );
    }
    const rootMidi = 36 + rootPc;
    const nextRoot = 36 + ((key + next.deg) % 12);
    const approach = nextRoot + (nextRoot > rootMidi ? -1 : 1);
    const walk = [rootMidi, rootMidi + 7, rootMidi + chord.third, approach];
    for (let beat = 0; beat < 4; beat++) {
      const midi = bassMidi(walk[beat], previousBass);
      previousBass = midi;
      const found = nearestBass(kit.bass, midi);
      events.push({
        bus: "bass",
        sample: found.sample,
        rate: found.rate,
        time: at + beat * quarter,
        gain: 0.22,
        pan: 0,
        mono: true,
        hold: quarter * 0.92,
        release: 0.08,
        name: "bass",
      });
    }
    const rideAt = [
      [0, 0.38],
      [quarter, 0.3],
      [quarter + eighth * (5 / 3), 0.24],
      [2 * quarter, 0.3],
      [3 * quarter, 0.27],
      [3 * quarter + eighth * (5 / 3), 0.22],
    ];
    for (const [offset, gain] of rideAt) {
      events.push({
        bus: "cymbal",
        sample: kit.ride[0],
        time: at + offset,
        gain,
        pan: 0.22,
        hold: 0.62,
        release: 0.16,
        name: "ride",
      });
    }
    for (const beat of [1, 3]) {
      events.push({
        bus: "kit",
        sample: kit.dig,
        time: at + beat * quarter,
        gain: 0.14,
        pan: 0.04,
        name: "brush",
      });
    }
    for (const beat of [0, 2]) {
      events.push({
        bus: "kit",
        sample: kit.kick[1],
        time: at + beat * quarter,
        gain: 0.16,
        pan: 0,
        mono: true,
        name: "kick",
      });
    }
  }
  return {
    bpm,
    events,
    kicks: [],
    crackle: 0.012,
    pianoHp: 90,
    mud: -1.6,
    pianoHz: 6800,
    masterHz: 7800,
    shelf: -1.5,
    hatHz: 5200,
    kitHp: 42,
    kitHz: 4800,
    drive: 1.35,
    pump: 0,
    reverb: "cafe",
    wet: 0.075,
    wow: 0,
    pianoWidth: 0.62,
    cymbalWidth: 0.75,
    audit: {
      bar,
      bars,
      pianoGap: coverageGap(events, ["comp", "head"], bars * bar),
      bassGap: coverageGap(events, ["bass"], bars * bar),
      compMissing: missingBars(events, "comp", bar, bars),
      bassMissing: missingBars(events, "bass", bar, bars),
    },
  };
}

function renderEvents(kit, plan) {
  const frames = Math.floor(SECONDS * SR);
  const piano = silence(frames);
  const kitBus = silence(frames);
  const cymbal = silence(frames);
  const bass = silence(frames);
  for (const event of plan.events) {
    const bus =
      event.bus === "piano"
        ? piano
        : event.bus === "bass"
          ? bass
          : event.bus === "cymbal"
            ? cymbal
            : kitBus;
    play(
      bus,
      event.sample,
      event.time,
      event.gain,
      event.pan,
      event.rate || 1,
      event.hold || 8,
      event.release || 0.06,
      Boolean(event.mono),
    );
  }
  if (plan.pump > 0 && plan.kicks.length) {
    const depth = 1 - 10 ** (-plan.pump / 20);
    const n = Math.round(0.11 * SR);
    for (const time of plan.kicks) {
      const start = Math.max(0, Math.round(time * SR));
      for (let i = 0; i < n && start + i < frames; i++) {
        const duck = 1 - depth * Math.exp(-i / (0.038 * SR));
        piano.left[start + i] *= duck;
        piano.right[start + i] *= duck;
      }
    }
  }
  runChain(piano, [
    biquad("highpass", plan.pianoHp || 120, 0.7),
    biquad("peak", 320, 0.9, plan.mud ?? -2),
    biquad("lowpass", plan.pianoHz, 0.7),
  ]);
  narrow(piano, plan.pianoWidth || 0.38);
  if (plan.drive > 1) saturate(kitBus, plan.drive);
  runChain(kitBus, [
    biquad("highpass", plan.kitHp || 30, 0.7),
    biquad("lowpass", plan.kitHz || 5200, 0.7),
  ]);
  runChain(cymbal, [biquad("highpass", 240, 0.7), biquad("lowpass", plan.hatHz || 3200, 0.7)]);
  narrow(cymbal, plan.cymbalWidth || 1);
  runChain(bass, [biquad("lowpass", 280, 0.7)]);
  monoBelow(bass, 400);
  const crackle = silence(frames);
  const bed = kit.crackle;
  for (let i = 0; i < frames; i++) {
    const j = i % bed.left.length;
    const mid = (bed.left[j] + bed.right[j]) * 0.5 * plan.crackle;
    crackle.left[i] = mid;
    crackle.right[i] = mid;
  }
  const levels = {
    piano: rmsDb(piano),
    bass: rmsDb(bass),
    kit: rmsDb(kitBus),
    cymbal: rmsDb(cymbal),
    crackle: rmsDb(crackle),
  };
  const master = silence(frames);
  for (let i = 0; i < frames; i++) {
    master.left[i] =
      piano.left[i] + kitBus.left[i] + cymbal.left[i] + bass.left[i] + crackle.left[i];
    master.right[i] =
      piano.right[i] + kitBus.right[i] + cymbal.right[i] + bass.right[i] + crackle.right[i];
  }
  const ir = plan.reverb === "cafe" ? kit.cafe : kit.hall;
  const wet = convolve(piano.left, piano.right, ir);
  const pre = Math.round(0.022 * SR);
  for (let i = pre; i < frames; i++) {
    master.left[i] += wet.left[i - pre] * plan.wet;
    master.right[i] += wet.right[i - pre] * plan.wet;
  }
  monoBelow(master, 150);
  runChain(master, [
    biquad("lowpass", plan.masterHz, 0.7),
    biquad("highshelf", 4200, 0.7, plan.shelf || 0),
  ]);
  if (plan.wow > 0) wow(master, plan.wow);
  shape(master);
  const period = plan.audit?.bar || 1.538;
  return {
    master,
    bpm: plan.bpm,
    levels,
    stereo: stereoStats(master),
    groove: grooveAt(master, period),
    spread: levelSpread(master, period * (plan.audit?.bars || 1)),
    audit: plan.audit,
  };
}

function biquad(type, freq, q, gainDb = 0) {
  const w0 = (2 * Math.PI * freq) / SR;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0;
  let b1;
  let b2;
  let a0;
  let a1;
  let a2;
  if (type === "highpass") {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = b0;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === "peak") {
    const A = 10 ** (gainDb / 40);
    b0 = 1 + alpha * A;
    b1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cos;
    a2 = 1 - alpha / A;
  } else if (type === "highshelf") {
    const A = 10 ** (gainDb / 40);
    const beta = Math.sin(w0) / 2;
    const root = 2 * Math.sqrt(A) * beta;
    b0 = A * (A + 1 + (A - 1) * cos + root);
    b1 = -2 * A * (A - 1 + (A + 1) * cos);
    b2 = A * (A + 1 + (A - 1) * cos - root);
    a0 = A + 1 - (A - 1) * cos + root;
    a1 = 2 * (A - 1 - (A + 1) * cos);
    a2 = A + 1 - (A - 1) * cos - root;
  } else {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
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

function runChain(bus, filters) {
  const right = filters.map((filter) => ({ ...filter }));
  for (let i = 0; i < bus.left.length; i++) {
    let l = bus.left[i];
    let r = bus.right[i];
    for (let k = 0; k < filters.length; k++) {
      l = tick(filters[k], l);
      r = tick(right[k], r);
    }
    bus.left[i] = l;
    bus.right[i] = r;
  }
}

function narrow(bus, width) {
  for (let i = 0; i < bus.left.length; i++) {
    const mid = (bus.left[i] + bus.right[i]) * 0.5;
    const side = (bus.left[i] - bus.right[i]) * 0.5 * width;
    bus.left[i] = mid + side;
    bus.right[i] = mid - side;
  }
}

function monoBelow(bus, freq) {
  const a = 1 - Math.exp((-2 * Math.PI * freq) / SR);
  let lowL = 0;
  let lowR = 0;
  for (let i = 0; i < bus.left.length; i++) {
    lowL += a * (bus.left[i] - lowL);
    lowR += a * (bus.right[i] - lowR);
    const low = (lowL + lowR) * 0.5;
    bus.left[i] = low + (bus.left[i] - lowL);
    bus.right[i] = low + (bus.right[i] - lowR);
  }
}

function rmsDb(bus) {
  let energy = 0;
  for (let i = 0; i < bus.left.length; i++) energy += bus.left[i] ** 2 + bus.right[i] ** 2;
  return 20 * Math.log10(Math.sqrt(energy / (2 * bus.left.length)) + 1e-12);
}

function stereoStats(bus) {
  let ll = 0;
  let rr = 0;
  let lr = 0;
  let mid = 0;
  let side = 0;
  for (let i = 0; i < bus.left.length; i++) {
    const l = bus.left[i];
    const r = bus.right[i];
    ll += l * l;
    rr += r * r;
    lr += l * r;
    const m = (l + r) * 0.5;
    const s = (l - r) * 0.5;
    mid += m * m;
    side += s * s;
  }
  return {
    correlation: lr / Math.sqrt(ll * rr + 1e-18),
    sideToMid: side / (mid + 1e-18),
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
  const irLen = Math.min(ir.left.length, 2205);
  const n = 8192;
  const half = 4096;
  const hp = biquad("highpass", 250, 0.7);
  const hpR = { ...hp };
  const irReL = new Float32Array(n);
  const irImL = new Float32Array(n);
  const irReR = new Float32Array(n);
  const irImR = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < irLen; i++) {
    const window = Math.exp(-i / (0.03 * SR));
    irReL[i] = tick(hp, ir.left[i]) * window;
    irReR[i] = tick(hpR, ir.right[i]) * window;
    energy += irReL[i] ** 2 + irReR[i] ** 2;
  }
  const norm = 0.2 / Math.sqrt(energy / irLen + 1e-12);
  for (let i = 0; i < irLen; i++) {
    irReL[i] *= norm;
    irReR[i] *= norm;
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

function saturate(bus, drive) {
  const norm = Math.tanh(drive);
  for (let i = 0; i < bus.left.length; i++) {
    bus.left[i] = Math.tanh(bus.left[i] * drive) / norm;
    bus.right[i] = Math.tanh(bus.right[i] * drive) / norm;
  }
}

function grooveAt(bus, seconds) {
  const hop = 512;
  const n = Math.floor(bus.left.length / hop);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const at = i * hop;
    for (let k = 0; k < hop; k += 4)
      sum += Math.abs(bus.left[at + k]) + Math.abs(bus.right[at + k]);
    env[i] = sum;
  }
  let mean = 0;
  for (let i = 0; i < n; i++) mean += env[i];
  mean /= n;
  let energy = 0;
  for (let i = 0; i < n; i++) {
    env[i] -= mean;
    energy += env[i] * env[i];
  }
  const lag = Math.max(1, Math.round(seconds * (SR / hop)));
  let corr = 0;
  for (let i = 0; i < n - lag; i++) corr += env[i] * env[i + lag];
  return corr / (energy + 1e-12);
}

function levelSpread(bus, seconds = SECONDS) {
  const win = SR;
  const limit = Math.min(bus.left.length, Math.floor(seconds * SR));
  const vals = [];
  for (let i = 0; i + win <= limit; i += win) {
    let sum = 0;
    let count = 0;
    for (let k = 0; k < win; k += 16) {
      sum += bus.left[i + k] ** 2 + bus.right[i + k] ** 2;
      count += 2;
    }
    vals.push(20 * Math.log10(Math.sqrt(sum / count) + 1e-12));
  }
  const mean = vals.reduce((total, value) => total + value, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((total, value) => total + (value - mean) ** 2, 0) / vals.length);
  let min = vals[0];
  let max = vals[0];
  for (const value of vals) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { sd, span: max - min };
}

function shape(bus) {
  const n = bus.left.length;
  let env = 0;
  const attack = Math.exp(-1 / (0.02 * SR));
  const release = Math.exp(-1 / (0.18 * SR));
  const threshold = 0.62;
  const ratio = 1.5;
  for (let i = 0; i < n; i++) {
    const level = Math.max(Math.abs(bus.left[i]), Math.abs(bus.right[i]));
    env = level > env ? attack * env + (1 - attack) * level : release * env + (1 - release) * level;
    const over = Math.max(0, env - threshold);
    const gain = over > 0 ? (threshold + over / ratio) / env : 1;
    const fade = Math.min(1, i / (0.03 * SR), (n - i) / (0.08 * SR));
    bus.left[i] *= gain * fade;
    bus.right[i] *= gain * fade;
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
const { master, bpm, levels, stereo, groove, spread, audit } = renderEvents(kit, plan);
writeWav(out, master);
console.log(
  `${out}: ${style} seed ${seedArg} ${bpm.toFixed(1)} BPM, load ${Math.round(loaded - started)}ms, render ${Math.round(performance.now() - loaded)}ms`,
);
console.log(
  `stems dBFS piano ${levels.piano.toFixed(1)} bass ${levels.bass.toFixed(1)} kit ${levels.kit.toFixed(1)} cymbal ${levels.cymbal.toFixed(1)} crackle ${levels.crackle.toFixed(1)}`,
);
console.log(
  `stereo correlation ${stereo.correlation.toFixed(3)} side/mid ${stereo.sideToMid.toFixed(3)}`,
);
console.log(
  `groove@${(audit?.bar || 0).toFixed(3)}s ${groove.toFixed(3)} level-sd ${spread.sd.toFixed(2)} dB span ${spread.span.toFixed(2)} dB`,
);
console.log(`audit ${JSON.stringify(audit)}`);
