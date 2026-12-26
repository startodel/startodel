import {
  isBoardVisual,
  boardVisualText,
  type BoardDetail,
  type BoardVisual,
} from "@startodel/core";

export type FocusDetail = BoardDetail & {
  start?: number;
  codeRange?: { source: string; offset: number };
};
export type FocusPage = { subtitle?: string; lead?: string; body?: string; details: FocusDetail[] };
type TextDetail = Extract<FocusDetail, { type: "paragraph" | "code" }>;
type Part =
  | { role: "subtitle" | "lead" | "body"; text: string }
  | { role: "detail"; block: FocusDetail };
type Fits = (page: FocusPage) => boolean;
class FocusRoomError extends RangeError {}
const hasCopy = (page: FocusPage) => page.subtitle || page.lead || page.body || page.details.length;
function add(page: FocusPage, part: Part): FocusPage {
  return part.role === "detail"
    ? { ...page, details: [...page.details, part.block] }
    : { ...page, [part.role]: part.text };
}

// A single unbroken code line or word can exceed a page. Split at grapheme
// boundaries in that case, preserving the original separators and characters.
function splitText(text: string, fits: (prefix: string) => boolean, code: boolean): number {
  const stops = Array.from(
    new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
    ({ index, segment }) => index + segment.length,
  );
  let lo = 0,
    hi = stops.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(text.slice(0, stops[mid - 1]))) lo = mid;
    else hi = mid - 1;
  }
  const end = stops[lo - 1] ?? 0;
  if (!end || end === text.length) return end;
  const prefix = text.slice(0, end);
  const at = code ? prefix.lastIndexOf("\n") + 1 : (prefix.match(/^.*\s/s)?.[0].length ?? 0);
  return at > 0 ? at : end;
}

export function focusPages(
  explanation: string,
  details: BoardDetail[],
  fits: Fits,
  readVisual: (block: BoardVisual) => string = boardVisualText,
  subtitle?: string,
): FocusPage[] {
  const blank = (): FocusPage => (subtitle ? { subtitle: "", details: [] } : { details: [] });
  const [lead, ...body] = explanation.split(/\r?\n/);
  const parts: Part[] = [];
  if (subtitle) parts.push({ role: "subtitle", text: subtitle });
  if (lead) parts.push({ role: "lead", text: lead });
  const rest = body.join("\n");
  if (rest) parts.push({ role: "body", text: rest });
  for (const block of details) parts.push({ role: "detail", block });
  const result: FocusPage[] = [];
  let page = blank();
  const flush = () => {
    result.push(page);
    page = blank();
  };
  for (let part of parts) {
    const preferRows =
      part.role === "detail" &&
      isBoardVisual(part.block) &&
      (part.block.type === "sequence" ||
        part.block.type === "relation" ||
        part.block.variant === "checklist" ||
        part.block.variant === "share" ||
        part.block.variant === "range");
    while (true) {
      const candidate = add(page, part);
      if (fits(candidate)) {
        page = candidate;
        break;
      }
      if (hasCopy(page)) {
        flush();
        continue;
      }
      // A complete visual gets the first chance on a fresh page. Only
      // replace it when it cannot fit even there. The paragraph then follows
      // the usual grapheme-safe continuation path.
      if (part.role === "detail" && isBoardVisual(part.block)) {
        part = {
          role: "detail",
          block: { type: "paragraph", text: readVisual(part.block) },
        };
        continue;
      }
      if (part.role === "detail" && part.block.type === "list") {
        const block = part.block;
        let n = 0;
        while (
          n < block.items.length &&
          fits(
            add(page, { role: "detail", block: { ...block, items: block.items.slice(0, n + 1) } }),
          )
        )
          n++;
        if (!n) {
          const item = block.items[0]!;
          const end = splitText(
            item,
            (prefix) => fits(add(page, { role: "detail", block: { ...block, items: [prefix] } })),
            false,
          );
          if (!end) throw new FocusRoomError("No room for focus text");
          page = add(page, { role: "detail", block: { ...block, items: [item.slice(0, end)] } });
          flush();
          part = {
            role: "detail",
            block: { ...block, items: [item.slice(end), ...block.items.slice(1)] },
          };
        } else {
          page = add(page, { role: "detail", block: { ...block, items: block.items.slice(0, n) } });
          flush();
          if (n === block.items.length) break;
          part = {
            role: "detail",
            block: { ...block, items: block.items.slice(n), start: (block.start ?? 1) + n },
          };
        }
      } else {
        const text = part.role === "detail" ? (part.block as TextDetail).text : part.text;
        const make = (value: string, offset = 0): Part => {
          if (part.role !== "detail") return { ...part, text: value };
          const block = { ...(part.block as TextDetail), text: value };
          // A continuation can start inside a string or comment. Keep grammar context
          // for the renderer only. Measurement and navigation still use the slice.
          if (block.type === "code" && block.language)
            block.codeRange = {
              source: block.codeRange?.source ?? text,
              offset: (block.codeRange?.offset ?? 0) + offset,
            };
          return { role: "detail", block };
        };
        let end = splitText(
          text,
          (prefix) => fits(add(page, make(prefix))),
          part.role === "detail" && part.block.type === "code",
        );
        if (!end) throw new FocusRoomError("No room for focus text");
        // Prefer whole labelled rows when a visual becomes plain text.
        // A row taller than the paper still uses the measured word/grapheme cut.
        if (preferRows && end < text.length) {
          const row = text.lastIndexOf("\n", end - 1);
          if (row > 0) end = row + 1;
        }
        page = add(page, make(text.slice(0, end)));
        flush();
        if (end === text.length) break;
        part = make(text.slice(end), end);
      }
    }
  }
  if (hasCopy(page)) flush();
  return result;
}

// Count the explanation and details only. Relationship headers can repeat or flow once.
export function focusPageLength(
  page: FocusPage,
  readVisual: (block: BoardVisual) => string = boardVisualText,
) {
  return (
    (page.lead?.length ?? 0) +
    (page.body?.length ?? 0) +
    page.details.reduce(
      (length, block) =>
        length +
        (block.type === "list"
          ? block.items.reduce((n, item) => n + item.length, 0)
          : isBoardVisual(block)
            ? readVisual(block).length
            : block.text.length),
      0,
    )
  );
}
function fitsElement(el: HTMLElement) {
  return (
    el.scrollHeight <= el.clientHeight + 1 &&
    el.scrollWidth <= el.clientWidth + 1 &&
    [...el.querySelectorAll("pre")].every((pre) => pre.scrollWidth <= pre.clientWidth + 1)
  );
}

// Use the actual Inspector's rendered elements and typography. Only textContent
// is changed on the cloned ruler; author text is never interpreted as HTML.
// The ruler is hidden and removed synchronously, before the next browser paint.
type FocusFit = {
  expandFrom?: string;
  pages: FocusPage[];
};
export function fitFocusPaper(
  paper: HTMLElement,
  explanation: string,
  details: BoardDetail[],
  readVisual: (block: BoardVisual) => string = boardVisualText,
): FocusFit {
  if (fitsElement(paper)) return { pages: [] };
  const ruler = paper.cloneNode(true) as HTMLElement;
  const size = getComputedStyle(paper);
  ruler.setAttribute("aria-hidden", "true");
  ruler.inert = true;
  Object.assign(ruler.style, {
    position: "absolute",
    visibility: "hidden",
    pointerEvents: "none",
    left: "0",
    right: "auto",
    top: "0",
    bottom: "auto",
    translate: "none",
    // Preserve fractional dimensions, including a docked grid cell on phones.
    width: size.width,
    maxHeight: size.height,
    height: "auto",
  });
  paper.parentElement!.append(ruler);
  try {
    const source = ruler.querySelector(".s-inspector__copy")!;
    const subtitle = ruler.querySelector<HTMLElement>(".s-inspector__subtitle");
    const lead = source.querySelector(".s-inspector__lead")!;
    const body = source.querySelector(".s-inspector__body");
    const rich = source.querySelector(".s-board-details");
    const paragraph = rich?.querySelector(":scope > p") ?? document.createElement("p");
    // One DOM child per original detail. Clone each actual rendered visual,
    // even when two of the same variant have different labels and heights.
    const visuals = new Map<BoardDetail, Element>();
    details.forEach((block, i) => {
      if (isBoardVisual(block)) visuals.set(block, rich!.children[i]!);
    });
    const ordered = rich?.querySelector(":scope > ol"),
      unordered = rich?.querySelector(":scope > ul");
    const code =
      rich?.querySelector(":scope > figure:has(figcaption)") ??
      rich?.querySelector(":scope > figure");
    const clone = (element: Element) => element.cloneNode(true) as HTMLElement;
    const fits: Fits = (page) => {
      if (subtitle && page.subtitle !== undefined) {
        subtitle.hidden = !page.subtitle;
        subtitle.textContent = page.subtitle;
      }
      source.replaceChildren();
      for (const [value, template] of [
        [page.lead, lead],
        [page.body, body],
      ] as const) {
        if (value !== undefined && template) {
          const element = clone(template);
          element.textContent = value;
          source.append(element);
        }
      }
      if (page.details.length && rich) {
        const element = clone(rich);
        element.replaceChildren();
        for (const block of page.details) {
          if (isBoardVisual(block)) {
            element.append(clone(visuals.get(block)!));
          } else if (block.type === "paragraph") {
            const p = clone(paragraph);
            p.textContent = block.text;
            element.append(p);
          } else if (block.type === "list") {
            const list = clone((block.ordered ? ordered : unordered)!);
            const li = list.querySelector("li")!;
            list.replaceChildren();
            if (block.ordered && block.start) list.setAttribute("start", String(block.start));
            for (const item of block.items) {
              const entry = clone(li);
              entry.textContent = item;
              list.append(entry);
            }
            element.append(list);
          } else if (block.type === "code" && code) {
            const figure = clone(code);
            const caption = figure.querySelector("figcaption");
            if (caption && !block.language) caption.remove();
            else if (caption) caption.textContent = block.language!;
            figure.querySelector("code")!.textContent = block.text;
            element.append(figure);
          }
        }
        source.append(element);
      }
      return fitsElement(ruler);
    };
    try {
      return { pages: focusPages(explanation, details, fits, readVisual) };
    } catch (error) {
      if (!(error instanceof FocusRoomError)) throw error;
      if (!paper.classList.contains("is-roomy"))
        return { expandFrom: getComputedStyle(source).width, pages: [] };
      // If repeating both endpoint labels leaves no room for even one line,
      // read them once in order. The relationship title stays fixed.
      if (!subtitle?.textContent) throw error;
      return { pages: focusPages(explanation, details, fits, readVisual, subtitle.textContent) };
    }
  } finally {
    ruler.remove();
  }
}
