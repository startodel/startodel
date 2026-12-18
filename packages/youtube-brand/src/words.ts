import { hash32, tiltAngle } from "./motion.ts";
import { HOLD, MIN_EVENT, MIN_WORD } from "./tokens.ts";

export interface CaptionWord {
  text: string;
  start: number;
  end: number;
}

export function readCaptionWords(value: unknown): CaptionWord[] {
  if (!Array.isArray(value)) {
    throw new Error("Caption file must be a JSON array of { text, start, end }.");
  }
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error(`Word ${index} is not an object.`);
    const row = item as Record<string, unknown>;
    if (typeof row.text !== "string" || row.text.trim() === "") {
      throw new Error(`Word ${index} needs a text string.`);
    }
    if (typeof row.start !== "number" || typeof row.end !== "number" || row.end < row.start) {
      throw new Error(`Word ${index} needs start and end in seconds, with end after start.`);
    }
    return { text: row.text, start: row.start, end: row.end };
  });
}

interface WordKind {
  /** Stands as a highlighted term when choosing a group of one or two words. */
  groupKey: boolean;
  /** Drawn at 1.4× with the keyword treatment. */
  renderKey: boolean;
  punch: boolean;
  emoji: string | null;
}

export interface DrawnWord {
  text: string;
  raw: string;
  start: number;
  end: number;
  key: boolean;
  punch: boolean;
  emoji: string | null;
  angle: number;
  seed: number;
}

export interface CaptionEvent {
  t0: number;
  t1: number;
  words: DrawnWord[];
}

export interface CaptionStyle {
  captionCy?: number;
  maxGroupW?: number;
  baseSize?: number;
  keyMult?: number;
  stroke?: number;
  hold?: number;
  minWord?: number;
  minEvent?: number;
  /** Draw Twemoji next to a matched keyword. Default true. */
  emoji?: boolean;
  /** Do not join words across this time (a hook/CTA cut). */
  breakAt?: number;
  /** Replaces the default keyword map. The value is an emoji or null. */
  keywords?: Readonly<Record<string, string | null>>;
  punches?: readonly string[];
  standalone?: readonly string[];
}

/** Twemoji files shipped in `assets/emoji`. Keys are emoji without VS16. */
const EMOJI_FILES: Readonly<Record<string, string>> = {
  "🚀": "1f680.png",
  "🤖": "1f916.png",
  "📊": "1f4ca.png",
  "⚙": "2699.png",
  "🌐": "1f310.png",
  "✅": "2705.png",
  "📚": "1f4da.png",
  "🔁": "1f501.png",
  "⚡": "26a1.png",
  "🔥": "1f525.png",
  "💡": "1f4a1.png",
};

const KEY_EMOJI: Readonly<Record<string, string | null>> = {
  стартодел: "🚀",
  "startodel.com": "🌐",
  агент: "🤖",
  агента: "🤖",
  агенту: "🤖",
  агенты: "🤖",
  агентом: "🤖",
  уровень: "📊",
  уровни: "📊",
  "event loop": "⚙️",
  "node.js": "⚙️",
  node: "⚙️",
  mcp: null,
  chatgpt: null,
  claude: null,
};

const EXTRA_EMOJI: Readonly<Record<string, string>> = {
  курс: "📚",
  тесты: "✅",
  тест: "✅",
  рекомендации: "💡",
  разбор: "🔥",
  соберите: "⚡",
  собери: "⚡",
};

const NO_ACCENT = new Set(["бесплатно", "бесплатный", "бесплатная", "free"]);

const STANDALONE_DEFAULT = [
  "стартодел",
  "startodel.com",
  "event loop",
  "node.js",
  "chatgpt",
  "claude",
] as const;

const PUNCH_DEFAULT = [
  ...STANDALONE_DEFAULT,
  "курс",
  "тесты",
  "тест",
  "рекомендации",
  "разбор",
  "разборы",
  "собери",
  "соберите",
  "практике",
  "стрим",
  "стримы",
  "стримом",
  "память",
  "памяти",
  "мегабайт",
  "мегабайта",
  "чанк",
  "chunk",
  "кириллицу",
  "readline",
  "байты",
  "миллионов",
  "потолок",
  "error",
  "emit",
  "процесс",
  "падает",
  "слушателей",
  "утечка",
  "fetch",
  "readable",
  "web",
  "попался",
  "микрозадачи",
  "ацб",
  "гитхаб",
  "github",
  "курсов",
  "солид",
  "автору",
  "комментарий",
  "авторским",
  "нейронке",
  "нейрослопом",
  "ide",
  "ресурсы",
  "сервере",
  "съела",
  "паузы",
  "отдохнуть",
  "твиче",
] as const;

const DISPLAY: Readonly<Record<string, string>> = {
  стартодел: "СТАРТОДЕЛ",
  "startodel.com": "STARTODEL.COM",
  chatgpt: "CHATGPT",
  claude: "CLAUDE",
  postgresql: "POSTGRESQL",
  github: "GITHUB",
  mit: "MIT",
  "node.js": "NODE.JS",
  node: "NODE",
  "event loop": "EVENT LOOP",
  mcp: "MCP",
  react: "REACT",
  email: "EMAIL",
  js: "JS",
};

export function emojiFile(symbol: string) {
  const bare = symbol.replaceAll("\uFE0F", "");
  return EMOJI_FILES[bare] ?? null;
}

function matchKey(text: string) {
  return text
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/^[.,;:!?…«»“”„‟‘’]+|[.,;:!?…«»“”„‟‘’]+$/gu, "")
    .trim();
}

/** Uppercase on-screen text. Strips typographic quotes and em/en dashes. */
export function displayForm(text: string) {
  const cleaned = text
    .replace(/[«»“”„‟‘’]/gu, "")
    .replace(/[—–]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const low = cleaned.toLowerCase().replaceAll("ё", "е");
  return DISPLAY[low] ?? cleaned.toUpperCase();
}

export function classifyWord(text: string, style?: CaptionStyle): WordKind {
  const low = matchKey(text);
  if (NO_ACCENT.has(low)) return { groupKey: false, renderKey: false, punch: false, emoji: null };
  const custom = style?.keywords;
  let groupKey = false;
  let emoji: string | null = null;
  if (custom) {
    if (Object.hasOwn(custom, low)) {
      groupKey = true;
      emoji = custom[low] ?? null;
    }
  } else if (Object.hasOwn(KEY_EMOJI, low)) {
    groupKey = true;
    emoji = KEY_EMOJI[low] ?? null;
  } else if (low.startsWith("агент")) {
    groupKey = true;
    emoji = "🤖";
  } else if (low.startsWith("уровн")) {
    groupKey = true;
    emoji = "📊";
  }
  if (!custom && EXTRA_EMOJI[low]) emoji = EXTRA_EMOJI[low] ?? null;
  const punches = new Set(style?.punches ?? (custom ? [] : PUNCH_DEFAULT));
  const stem = !custom && (low.startsWith("агент") || low.startsWith("уровн"));
  const punch = punches.has(low) || stem;
  if (style?.emoji === false) emoji = null;
  return { groupKey, renderKey: groupKey || punch, punch, emoji };
}

function core(text: string) {
  return matchKey(text).replaceAll(",", "");
}

function joinPair(a: string, b: string) {
  if ((a === "node" || a === "нод") && (b === "js" || b === ".js" || b === "js." || b === "джс"))
    return "Node.js";
  if (a === "startodel" && (b.startsWith("com") || b.startsWith(".com"))) return "startodel.com";
  if (a === "event" && b === "loop") return "event loop";
  if ((a === "e" || a === "e-") && b.replaceAll("-", "").includes("mail")) return "email";
  if (a === "какие" && b.replaceAll("-", "") === "то") return "какие-то";
  if ((a === "19" || a === "19.0") && (b === ".0" || b === "0")) return "19";
  return null;
}

/** Join tokens the recognizer splits: Node + js, startodel + com, event + loop. */
export function mergeTokens(words: readonly CaptionWord[]): CaptionWord[] {
  const merged: CaptionWord[] = [];
  let i = 0;
  while (i < words.length) {
    const current = words[i];
    if (!current) break;
    const next = words[i + 1];
    if (next) {
      const joined = joinPair(core(current.text), core(next.text));
      if (joined) {
        merged.push({ text: joined, start: current.start, end: next.end });
        i += 2;
        continue;
      }
    }
    const text = current.text.trim();
    if (/^[.,;:!?…-]+$/u.test(text)) {
      const prev = merged.at(-1);
      if (prev) prev.end = Math.max(prev.end, current.end);
      i += 1;
      continue;
    }
    merged.push({ text, start: current.start, end: current.end });
    i += 1;
  }
  return merged;
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

/**
 * Keep each word on screen at least ~100 ms, cap a runaway timestamp,
 * stop a word from crossing the next one, and split a bunched pair by length.
 */
export function clampWordTiming(
  words: readonly CaptionWord[],
  style?: CaptionStyle,
): CaptionWord[] {
  const minWord = style?.minWord ?? MIN_WORD;
  const out = words.map((word) => {
    const span = word.end - word.start;
    const cap = 0.25 + 0.08 * word.text.length;
    const end = word.start + Math.min(Math.max(span, minWord), cap);
    return { text: word.text, start: round3(word.start), end: round3(end) };
  });
  const uncross = () => {
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i];
      const b = out[i + 1];
      if (!a || !b || a.end <= b.start) continue;
      a.end = round3(Math.max(a.start + 0.08, b.start - 0.01));
      if (a.end < a.start) a.end = a.start;
    }
  };
  uncross();
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i];
    const b = out[i + 1];
    if (!a || !b) continue;
    if (b.start - a.start < 0.14 && b.end - a.start > 0.3) {
      const share = a.text.length / Math.max(1, a.text.length + b.text.length);
      const mid = round3(a.start + (b.end - a.start) * share);
      a.end = round3(mid - 0.01);
      b.start = mid;
      if (a.end < a.start) a.end = a.start;
    }
  }
  uncross();
  return out;
}

export function groupWords(words: readonly CaptionWord[], style?: CaptionStyle): CaptionWord[][] {
  const standalone = new Set(style?.standalone ?? STANDALONE_DEFAULT);
  const chunks: CaptionWord[][] = [];
  let i = 0;
  while (i < words.length) {
    const first = words[i];
    if (!first) break;
    const low1 = matchKey(first.text);
    const long1 = low1.length >= 12;
    const key1 = classifyWord(first.text, style).groupKey;
    if (standalone.has(low1)) {
      chunks.push([first]);
      i += 1;
      continue;
    }
    const second = words[i + 1];
    let take = 1;
    if (second) {
      const low2 = matchKey(second.text);
      const crosses =
        style?.breakAt !== undefined &&
        first.start < style.breakAt &&
        style.breakAt <= second.start;
      if (!crosses && !standalone.has(low2)) {
        const gap = second.start - first.end;
        const long2 = low2.length >= 12;
        if (gap < 0.45 && !(long1 && long2) && !(long1 && key1)) take = 2;
      }
    }
    chunks.push(words.slice(i, i + take));
    i += take;
  }
  return chunks;
}

function mergeShortEvents(events: CaptionEvent[], minEvent: number) {
  const out = events.map((event) => ({ ...event, words: [...event.words] }));
  let i = 0;
  while (i < out.length) {
    const event = out[i];
    if (!event) break;
    if (event.t1 - event.t0 >= minEvent - 1e-9) {
      i += 1;
      continue;
    }
    const prev = out[i - 1];
    if (prev) {
      prev.words.push(...event.words);
      prev.t1 = event.t1;
      out.splice(i, 1);
      continue;
    }
    const next = out[i + 1];
    if (next) {
      next.words.unshift(...event.words);
      next.t0 = event.t0;
      out.splice(i, 1);
      continue;
    }
    event.t1 = round3(event.t0 + minEvent);
    i += 1;
  }
  return out;
}

/** Group words, then clamp overlaps and merge flashes shorter than ~120 ms. */
export function captionEvents(words: readonly CaptionWord[], style?: CaptionStyle): CaptionEvent[] {
  const prepared = clampWordTiming(mergeTokens(words), style);
  const chunks = groupWords(prepared, style);
  const hold = style?.hold ?? HOLD;
  const events: CaptionEvent[] = chunks.map((chunk, index) => {
    const first = chunk[0];
    const last = chunk[chunk.length - 1];
    if (!first || !last) return { t0: 0, t1: 0, words: [] };
    const t0 = first.start;
    const next = chunks[index + 1]?.[0]?.start;
    let t1 = last.end + hold;
    if (next !== undefined) t1 = Math.min(next, t1);
    if (t1 <= t0) t1 = t0 + 0.2;
    return {
      t0: round3(t0),
      t1: round3(t1),
      words: chunk.map((word) => {
        const kind = classifyWord(word.text, style);
        const text = displayForm(word.text);
        return {
          text,
          raw: word.text,
          start: word.start,
          end: word.end,
          key: kind.renderKey,
          punch: kind.punch,
          emoji: kind.emoji,
          angle: tiltAngle(text, word.start),
          seed: hash32(`${word.text}|${word.start.toFixed(3)}`),
        };
      }),
    };
  });
  events.sort((a, b) => a.t0 - b.t0);
  for (let i = 0; i < events.length - 1; i++) {
    const a = events[i];
    const b = events[i + 1];
    if (!a || !b) continue;
    if (a.t1 > b.t0) a.t1 = b.t0;
    if (a.t1 - a.t0 < 0.08) a.t1 = Math.min(b.t0, round3(a.t0 + 0.08));
  }
  return mergeShortEvents(
    events.filter((event) => event.words.length > 0),
    style?.minEvent ?? MIN_EVENT,
  );
}
