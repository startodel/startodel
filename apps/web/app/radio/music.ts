import { beats, chart, chords, pulses, rng, swells } from "./score.ts";
import { renderSoftHouse } from "./soft-house.ts";
import { presets, sampleRate, type Preset, type Request } from "./spec.ts";
const tau = Math.PI * 2;
const steps = [0, 2, 4, 5, 7, 9, 11];
const rhythms = [
  [
    [0.5, 0.53],
    [1.5, 0.66],
    [2.75, 1.24],
    [4.5, 0.65],
    [5.75, 1.3],
  ],
  [
    [0, 0.91],
    [1.5, 0.48],
    [2.5, 1.26],
    [4, 0.87],
    [5.25, 1.57],
  ],
  [
    [1, 0.85],
    [2.25, 0.42],
    [3, 0.83],
    [4.5, 1.5],
    [6.5, 0.6],
  ],
] as const;
const answers = [
  [
    [0.75, 0.65],
    [2, 1.31],
    [3.75, 0.47],
    [5.5, 1.24],
  ],
  [
    [1, 0.59],
    [2.25, 1.26],
    [4.5, 0.62],
    [5.75, 1.02],
  ],
] as const;
const contours = [
  [0, 2, 4, 3, 2],
  [1, 3, 2, 0, 1],
  [3, 2, 0, 2, 4],
  [2, 0, 1, 3, 2],
] as const;
const comp = [
  [
    [0, 1.62],
    [2.5, 0.98],
  ],
  [
    [0.5, 1.05],
    [2, 1.62],
  ],
  [
    [0, 2.45],
    [3.5, 0.32],
  ],
  [
    [0, 0.83],
    [1.5, 0.58],
    [3, 0.58],
  ],
  [
    [0, 1.78],
    [2.75, 0.61],
  ],
] as const;
// Two-hand piano touch: emphasise a bass-side note, an inner finger, or
// the top of the voicing. These are section gestures, not extra hit jitter.
const jazzTouch = [
  [1.1, 0.94, 0.93, 1.03],
  [0.94, 1.08, 1.06, 0.92],
  [1.0, 0.93, 0.95, 1.12],
] as const;
// Three related arcs for the existing soft Rhodes figure. The pad, kick and
// bass stay the same; only the played key strokes carry the answer.
const downtempoTouch = [
  [1.04, 0.91, 0.99, 0.84, 0.94],
  [0.95, 1.05, 0.94, 1.01, 0.86],
  [0.94, 0.85, 1.03, 0.91, 1.07],
] as const;
const roots = [60, 62, 63, 65, 67, 68, 70];
export type Piece = {
  left: Float32Array<ArrayBuffer>;
  right: Float32Array<ArrayBuffer>;
  key: number;
  bpm: number;
};

function nearest(pc: number, position: number) {
  return pc + Math.round((position - pc) / 12) * 12;
}

type Voice =
  | "pocketKeys"
  | "rhodes"
  | "string"
  | "felt"
  | "vibes"
  | "bass"
  | "pad"
  | "kick"
  | "snare"
  | "hat";
type Event = {
  voice: Voice;
  note: number;
  time: number;
  duration: number;
  strength: number;
  pan: number;
  soft?: boolean;
};

type LegacyRequest = Request & { preset: Exclude<Preset, "house"> };

export function arrangement({ seed, preset, seconds, key: tonic }: LegacyRequest) {
  const rand = rng(seed);
  const style = presets.indexOf(preset);
  const seededKey = roots[Math.floor(rand() * roots.length)]! % 12;
  const key = tonic ?? seededKey;
  const cafe = preset === "cafe";
  const ideal = [88, 90, 103, 65, 87][style]! + Math.floor(rand() * 10) - 5;
  const bars = (bpm: number) => ((seconds - 3.1) * bpm) / 240;
  const rounded = Math.round(bars(ideal));
  // Constrain the actual tempo after fitting complete bars, not just its target.
  const last = cafe
    ? Math.min(Math.floor(bars(92)), Math.max(Math.ceil(bars(84)), rounded))
    : rounded;
  const quarter = (seconds - 3.1) / (last * 4);
  const bpm = 60 / quarter;
  const barAt = chart(preset, seed, rand(), rand());
  const swing = [0.105, 0.056, 0.018, 0, 0.032][style]!;
  const motif = contours[Math.floor(rand() * contours.length)]!;
  const rhythm = rhythms[Math.floor(rand() * rhythms.length)]!;
  const answer = answers[Math.floor(rand() * answers.length)]!;
  const pocket = preset === "pocket";
  const keyVoice: Voice = pocket ? "pocketKeys" : style === 2 ? "string" : "rhodes";
  const lead: Voice = style === 0 ? "felt" : style === 1 ? "vibes" : "string";
  const accents = style < 3 && seed % 3 !== 0;
  const leadGain = pocket ? 1.22 : 1;
  const events: Event[] = [];
  function push(event: Event) {
    const grid = style === 0 ? 1 : 0.5;
    const phase = (event.time / grid) % 1;
    const lift = (1 - Math.abs(phase * 2 - 1)) * swing * grid;
    const jitter = event.voice === "kick" ? 0.004 : 0.018;
    event.time = Math.max(0, (event.time + lift) * quarter + 0.038 + (rand() - 0.5) * jitter);
    event.duration *= quarter;
    event.strength *= 0.92 + rand() * 0.14;
    events.push(event);
  }
  const add = (
    voice: Voice,
    note: number,
    time: number,
    duration: number,
    strength: number,
    pan = 0,
    soft = false,
  ) => {
    push({ voice, note, time, duration, strength, pan, soft });
  };
  const score = Array.from({ length: last + 1 }, (_, bar) => barAt(bar));
  const form = score.map(({ chord }, bar) => {
    if (bar === last) return chords[0];
    if (bar === last - 1) return chords[4];
    if (bar === last - 2) return chords[1];
    return chord;
  });
  // Leave the bottom register to the bass. Shorter chord holds give the
  // next downbeat room without touching the common Rhodes or master gain.
  let voicing = cafe ? [56, 61, 65, 69] : [54, 59, 62, 66];
  const center = cafe || pocket ? 64 : 61;
  const lowNote = cafe ? 57 : pocket ? 56 : 52;
  const sustain = cafe ? 0.84 : pocket ? 0.82 : 1;
  let previous = 68;
  for (let bar = 0; bar <= last; bar++) {
    const position = bar * 4;
    const [root, ...notes] = form[bar]!;
    const pc = (key + root) % 12;
    const { bridge: bridgeBar, groove } = score[bar]!;
    const intro = bar < 2;
    const outro = bar === last;
    const isSparse = intro || (bridgeBar && bar % 4 < 2);
    const candidates = Array.from({ length: 28 }, (_, n) => n + 49).filter((n) =>
      notes.some((interval) => (pc + interval) % 12 === n % 12),
    );
    let best = Infinity;
    let picked = voicing;
    for (let i = 0; i + 4 <= candidates.length; i++) {
      const row = candidates.slice(i, i + 4);
      const cost =
        row.reduce((sum, n, j) => sum + Math.abs(voicing[j]! - n) ** 1.3, 0) +
        Math.abs(row.reduce((x, y) => x + y, 0) / 4 - center) * 1.5 +
        Math.max(0, lowNote - row[0]!);
      if (cost < best) {
        best = cost;
        picked = row;
      }
    }
    voicing = picked;
    // Ambient: warm, slow harmonic swells and occasional felt tones, no drum grid.
    if (preset === "ambient") {
      const swell = swells[groove]!;
      voicing.forEach((note, i) =>
        add(
          "pad",
          note,
          position + 0.04 * (groove % 2 ? 3 - i : i),
          3.85,
          bridgeBar ? 0.102 : 0.112,
          i % 2 ? -0.51 : 0.51,
        ),
      );
      if (bar % 2 === 0 || outro)
        add(
          "bass",
          32 + ((pc + 4) % 12),
          position + (bar % 4 && !outro ? swell.bass : 0),
          2.8,
          0.13,
        );
      if (!outro && bar % 4 === swell.bar)
        add("felt", voicing[swell.note]!, position + swell.at, 1.65, 0.041, 0.2, true);
      continue;
    }
    // Downtempo: repeating soft upper arpeggios and an understated pulse.
    if (preset === "downtempo" && !outro) {
      const pulse = pulses[groove]!;
      voicing
        .slice(1)
        .forEach((note, i) => add("pad", note, position, 3.85, 0.037, i % 2 ? -0.58 : 0.58));
      const arpeggio = isSparse ? [0, pulse.arp[2], pulse.arp[4]] : pulse.arp;
      const phrase = ((seed % 3) + Math.floor(bar / 8)) % 3;
      const answerBar = !isSparse && bar % 8 === 5;
      const touch = downtempoTouch[phrase]!;
      arpeggio.forEach((at, i) => {
        // Keep the first strike on the beat. A brief upper-voicing reply and
        // longer held accents are followed by the familiar lower figure.
        const tone = (pulse.notes[i]! + bar + (answerBar && i > 1 ? 1 : 0)) % 4;
        const strength = touch[i]!;
        add(
          "rhodes",
          voicing[tone]!,
          position + at + (i ? 0.012 + (i % 2 ? 0.011 : 0) : 0),
          0.63 + (strength - 0.9) * 0.44 + (answerBar ? 0.055 : 0),
          (i % 2 ? 0.058 : 0.089) * strength,
          i % 2 ? -0.29 : 0.29,
        );
      });
      const low = 32 + ((pc + 4) % 12);
      add("bass", low, position, 1.38, 0.2);
      if (!isSparse) add("bass", low, position + pulse.bass, 1.25, 0.164);
      for (const at of isSparse ? [0, 2] : pulse.kick) add("kick", 1, position + at, 0.55, 0.141);
      if (!isSparse)
        for (const at of [1.5, 2.5, 3.5]) add("hat", 2, position + at, 0.17, 0.031, 0.28);
      continue;
    }
    for (const [at, hold] of outro
      ? ([[0, 3.85]] as const)
      : isSparse
        ? ([[bar % 2 ? groove * 0.25 : 0, 2.4]] as const)
        : comp[(bar + groove) % comp.length]!) {
      const gesture = ((seed % 3) + Math.floor(bar / 8) + (at ? 1 : 0)) % 3;
      voicing.forEach((note, i) => {
        const base = (style === 2 ? 0.139 : 0.104) * (at ? 0.72 : 1);
        const length = outro ? hold : hold * sustain;
        if (cafe && !outro) {
          const right = i >= 2;
          const touch = jazzTouch[gesture]![i]!;
          // A left-hand pair, a short space, then a different right-hand
          // weight for the lighter pickup. Preserve the chord and beat.
          add(
            keyVoice,
            note,
            position + at + (right ? 0.026 + gesture * 0.009 : 0) + (i % 2) * 0.008,
            length * (right ? 0.99 + (touch - 1) * 0.64 : 0.94),
            base * touch,
            [-0.28, -0.17, 0.12, 0.21][i],
          );
        } else {
          add(
            keyVoice,
            note,
            position + at + i * (style === 2 ? 0.017 : 0.009),
            length,
            base,
            -0.2 + i * 0.09,
          );
        }
      });
    }
    if (bridgeBar && !outro) {
      voicing
        .slice(1)
        .forEach((note, i) =>
          add(
            "pad",
            note,
            position,
            pocket ? 2.95 : 3.55,
            pocket ? 0.014 : 0.022,
            i % 2 ? -0.6 : 0.54,
          ),
        );
    }
    const beat = preset === "downtempo" ? undefined : beats[preset][groove]!;
    const bass = 32 + ((pc + 4) % 12);
    const fifth = bass < 40 ? bass + 7 : bass - 5;
    const next = form[Math.min(bar + 1, last)]![0];
    const approach = nearest((key + next + 11) % 12, bass);
    add("bass", bass, position, outro ? 2.8 : 1.4, 0.255);
    if (!isSparse && !outro && beat) {
      add("bass", fifth, position + beat.bass, 0.75, 0.2);
      if (bar % 2 === 1) add("bass", approach, position + 3.5, 0.36, 0.15);
    }
    // Same 3 dB percussion trim as V2, before master gain.
    const drums = 0.708 * (isSparse ? 0.65 : 1);
    const kickBeats = outro || isSparse || !beat ? [0] : beat.kick[bar % 2]!;
    for (const at of kickBeats)
      add("kick", style, position + at, 0.55, drums * (style === 1 ? 0.3 : 0.23) * (at ? 0.82 : 1));
    if (!isSparse && !outro)
      for (const at of [1.018, 3.029]) {
        add("snare", style, position + at, 0.32, drums * (style === 1 ? 0.2 : 0.132), -0.15);
      }
    if (!outro)
      for (let tick = 0; tick < 8; tick++) {
        if (isSparse && tick % 2 === 0) continue;
        add("hat", style, position + tick * 0.5, 0.17, drums * (tick % 2 ? 0.035 : 0.047), 0.32);
      }
    if (!isSparse && bar % 4 === 3 && !outro) {
      add("snare", style, position + 3.62, 0.22, drums * 0.046, -0.25);
    }
    if (outro && accents)
      add(lead, nearest(key, 69), position + 0.04, 2.5, 0.027 * leadGain, 0.15, true);
    if (!accents || bar % 2 || bar >= last - 2) continue;
    const response = bar % 4 === 2;
    const group: readonly (readonly [number, number])[] = intro
      ? [
          [2.5, 0.56],
          [3.5, 0.47],
          [4.5, 1.48],
        ]
      : response
        ? answer
        : rhythm;
    const shifted = Math.floor(bar / 8) % 2 === 1;
    const anchor = nearest(key, 66);
    const lag = (rand() - 0.42) * 0.04;
    group.forEach(([at, hold], i) => {
      if ((bar >= 4 && bar % 8 === 4) || (response && i === 1)) return;
      const d = (response ? motif[3 - i]! - 1 : motif[i]!) + (shifted && i >= 3 ? 1 : 0);
      const target = anchor + steps[(d + 7) % 7]! + (d < 0 ? -12 : 0);
      const [r, ...tones] = form[bar + Math.floor(at / 4)]!;
      const pitches = [0, 2, ...tones].map((n) => (key + r + n) % 12);
      let midi = 65;
      let cost = Infinity;
      for (let n = 60; n < 80; n++)
        if (pitches.includes(n % 12)) {
          const c = Math.abs(n - target) + Math.max(0, Math.abs(n - previous) - 5) * 0.8;
          if (c < cost) {
            cost = c;
            midi = n;
          }
        }
      previous = midi;
      const voice = bridgeBar ? "felt" : lead;
      if (hold > 1.2 && i > 0 && rand() < 0.18)
        add(voice, midi - 1, position + at - 0.135, 0.085, 0.01 * leadGain, 0.13, true);
      const strength =
        (bridgeBar ? 0.024 : 0.043) *
        leadGain *
        (0.85 + 0.19 * Math.sin((Math.PI * (i + 0.5)) / group.length));
      add(voice, midi, position + at + lag, hold * (0.97 + rand() * 0.05), strength, 0.13, true);
    });
  }
  return { events, key, bpm, form };
}

function oscillator(voice: Voice, n: number) {
  const drums = voice === "kick" || voice === "snare" || voice === "hat";
  const length = drums ? 0.55 : voice === "pad" ? 4.4 : 2.95;
  const x = new Float32Array(Math.round(length * sampleRate));
  const freq = 440 * 2 ** ((n - 69) / 12);
  const random = rng(99073 + n);
  let low = 0,
    warm = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sampleRate,
      phase = tau * freq * t;
    const e = (d: number) => Math.exp(-t / d);
    const s = (f: number) => Math.sin(f * phase);
    if (voice === "rhodes")
      x[i] =
        (1 - e(0.005)) *
        (0.78 * Math.sin(phase + (0.14 + 0.5 * e(0.14)) * s(2.002)) * e(1.16) +
          0.26 * s(1.002) * e(0.79) +
          0.19 * s(2) * e(0.58));
    if (voice === "pocketKeys") {
      // Keep space above the bass without EQ or thinning on the other instruments.
      const tine =
        (1 - e(0.0042)) *
        (0.77 * Math.sin(phase + (0.13 + 0.49 * e(0.12)) * s(2.002)) * e(0.92) +
          0.24 * s(1.002) * e(0.61) +
          0.21 * s(2) * e(0.43) +
          0.115 * s(3.007) * e(0.21));
      low += (tine - low) * 0.058;
      x[i] = tine - low * 0.3;
    }
    if (voice === "felt")
      x[i] =
        (1 - e(0.005)) *
        ((0.58 * s(1) + 0.35 * s(1.0027)) * e(1.37) +
          0.34 * s(2.002) * e(0.41) +
          0.17 * s(3.008) * e(0.21));
    if (voice === "string")
      x[i] =
        (1 - e(0.003)) *
        (0.92 * s(1) * e(0.93) +
          0.39 * s(2.002) * e(0.37) +
          0.23 * s(3) * e(0.21) +
          0.13 * s(4.01) * e(0.12) -
          0.09 * s(6.01) * e(0.055));
    if (voice === "vibes")
      x[i] =
        (1 - e(0.009)) *
        (s(1) * e(1.14) + 0.19 * s(3.996) * e(0.17)) *
        (1 + 0.045 * Math.sin(tau * 4.3 * t));
    if (voice === "bass")
      x[i] =
        (1 - e(0.008)) *
        (0.85 * s(1) * e(1.05) + 0.33 * s(2.001) * e(0.42) + 0.18 * s(3.005) * e(0.21));
    if (voice === "pad")
      x[i] = (1 - e(0.21)) * (0.43 * s(0.998) + 0.46 * s(1.003) + 0.14 * s(2)) * e(2.2);
    if (voice === "kick")
      x[i] =
        (1 - e(0.002)) *
        Math.tanh(1.24 * Math.sin(tau * ((n === 1 ? 54 : 65) * t + 1.76 * (1 - e(0.024))))) *
        e(n === 1 ? 0.11 : 0.085);
    if (voice === "snare" || voice === "hat") {
      const white = random() * 2 - 1;
      low += (white - low) * 0.18;
      warm += (white - warm) * 0.67;
      const wire = warm - low;
      x[i] =
        voice === "hat"
          ? (white - warm) * (1 - e(n === 2 ? 0.009 : 0.002)) * e(0.032) * 2.0
          : (1 - e(0.003)) * (wire * e(0.057) * 1.27 + 0.28 * Math.sin(tau * 191 * t) * e(0.048));
    }
  }
  return x;
}

function renderEvent(a: Piece, event: Event, voices: Map<number, Float32Array>, index: number) {
  const { voice, note, time, duration, strength, pan, soft } = event;
  const id = index * 128 + note;
  let tone = voices.get(id);
  if (!tone) {
    tone = oscillator(voice, note);
    voices.set(id, tone);
  }
  const release =
    voice === "pocketKeys"
      ? 0.043
      : voice === "bass"
        ? 0.053
        : voice === "pad"
          ? 0.31
          : soft
            ? 0.132
            : 0.066;
  const start = Math.round(time * sampleRate);
  const hold = Math.round(duration * sampleRate);
  const length = Math.min(
    tone.length,
    a.left.length - start,
    hold + Math.round(release * sampleRate * 6),
  );
  const factor = Math.exp(-1 / (sampleRate * release));
  const l = strength * Math.sqrt(1 - pan),
    r = strength * Math.sqrt(1 + pan);
  const air =
    voice === "pocketKeys"
      ? 0.061
      : voice === "bass" || voice === "kick"
        ? 0.013
        : soft
          ? 0.19
          : 0.109;
  const echo = Math.round(sampleRate * (soft ? 0.14 : 0.031));
  const echo2 = Math.round(sampleRate * (soft ? 0.21 : 0.047));
  let envelope = 1;
  for (let i = 0; i < length; i++) {
    if (i > hold) envelope *= factor;
    const attack = soft ? Math.min(1, 0.32 + i / 480) : 1;
    const value = tone[i]! * attack * envelope * Math.min(1, (length - i) / 300);
    const pos = start + i;
    a.left[pos] = a.left[pos]! + value * l;
    a.right[pos] = a.right[pos]! + value * r;
    if (pos + echo < a.left.length) a.left[pos + echo] = a.left[pos + echo]! + value * r * air;
    if (pos + echo2 < a.right.length)
      a.right[pos + echo2] = a.right[pos + echo2]! + value * l * air * 0.85;
  }
}

export function render(request: Request): Piece {
  if (
    !Number.isInteger(request.seed) ||
    request.seed < 0 ||
    request.seed > 0xffffffff ||
    ![60, 120, 180].includes(request.seconds) ||
    !presets.includes(request.preset) ||
    (request.key !== undefined &&
      (!Number.isInteger(request.key) || request.key < 0 || request.key > 11))
  )
    throw new RangeError("Invalid radio request");
  if (request.preset === "house") return renderSoftHouse(request);
  const { events, key, bpm } = arrangement({ ...request, preset: request.preset });
  const n = request.seconds * sampleRate;
  const a: Piece = { left: new Float32Array(n), right: new Float32Array(n), key, bpm };
  const names: Voice[] = [
    "pocketKeys",
    "rhodes",
    "string",
    "felt",
    "vibes",
    "bass",
    "pad",
    "kick",
    "snare",
    "hat",
  ];
  const voices = new Map<number, Float32Array>();
  for (const e of events) renderEvent(a, e, voices, names.indexOf(e.voice));
  let power = 0,
    peak = 0;
  for (const x of [a.left, a.right]) {
    let low = 0;
    for (let i = 0; i < n; i++) {
      low += (x[i]! - low) * 0.0068;
      const y = Math.tanh((x[i]! - low) * 1.25) * Math.min(1, (n - 1 - i) / (0.68 * sampleRate));
      x[i] = y;
      power += y * y;
      peak = Math.max(peak, Math.abs(y));
    }
  }
  // The leaner voicing needs a touch less compensation to sit at the same loudness.
  const target = request.preset === "pocket" ? 0.1105 : 0.113;
  const gain = Math.min(target / Math.sqrt(power / (2 * n)), 0.72 / peak);
  for (const x of [a.left, a.right]) for (let i = 0; i < n; i++) x[i] = x[i]! * gain;
  return a;
}
