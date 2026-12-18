const APPEAR = 0.18;
const CHUNK_IN = 0.2;
export const FADEOUT = 0.12;
const PUNCH_DUR = 0.22;

function clamp01(u: number) {
  if (u < 0) return 0;
  if (u > 1) return 1;
  return u;
}

function easeOutCubic(u: number) {
  const t = clamp01(u);
  return 1 - (1 - t) ** 3;
}

/** Overshoot used for the word pop. */
function easeOutBack(u: number, s = 2.4) {
  const t = clamp01(u);
  return 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
}

/**
 * cubic-bezier(0.2, 0.7, 0.2, 1). Mechanical slide-up on the end card.
 * Solves x(u) = t with a few Newton steps, then returns y(u).
 */
export function easeMechanical(t: number) {
  const x1 = 0.2;
  const y1 = 0.7;
  const x2 = 0.2;
  const y2 = 1;
  const target = clamp01(t);
  let u = target;
  for (let step = 0; step < 10; step++) {
    const mu = 1 - u;
    const x = 3 * mu * mu * u * x1 + 3 * mu * u * u * x2 + u ** 3;
    const dx = 3 * mu * mu * x1 + 6 * mu * u * (x2 - x1) + 3 * u * u * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    u = clamp01(u - (x - target) / dx);
  }
  const mu = 1 - u;
  return 3 * mu * mu * u * y1 + 3 * mu * u * u * y2 + u ** 3;
}

export function popScale(dt: number) {
  if (dt < 0) return 0;
  if (dt >= APPEAR) return 1;
  return Math.max(0, easeOutBack(dt / APPEAR, 2.4));
}

export function chunkMotion(dt: number) {
  if (dt < 0) return { scale: 0.72, dy: 42 };
  if (dt >= CHUNK_IN) return { scale: 1, dy: 0 };
  const u = easeOutCubic(dt / CHUNK_IN);
  return { scale: 0.72 + 0.28 * u, dy: 42 * (1 - u) };
}

export function tiltAngle(text: string, start: number) {
  const unit = mulberry32(hash32(`${text}|${start.toFixed(3)}`))();
  return -4 + unit * 8;
}

export function punchJitter(dt: number, seed: number, fps = 30) {
  if (dt < 0 || dt > PUNCH_DUR) return { x: 0, y: 0, zoom: 1 };
  const fade = 1 - dt / PUNCH_DUR;
  const frame = Math.floor(dt * fps);
  const rng = mulberry32((seed + 10_007 + frame) >>> 0);
  const amp = 7 * fade;
  return { x: -amp + rng() * amp * 2, y: -amp + rng() * amp * 2, zoom: 1 + 0.12 * fade };
}

export function hash32(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
