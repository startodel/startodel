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
export type FocusPage = { lead?: string; body?: string; details: FocusDetail[] };
type TextDetail = Extract<FocusDetail, { type: "paragraph" | "code" }>;
type Part = { role: "lead" | "body"; text: string } | { role: "detail"; block: FocusDetail };
type Fits = (page: FocusPage) => boolean;
class FocusRoomError extends RangeError {}
const blank = (): FocusPage => ({ details: [] });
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
): FocusPage[] {
  const [lead, ...body] = explanation.split(/\r?\n/);
  const parts: Part[] = [{ role: "lead", text: lead! }];
  if (body.length) parts.push({ role: "body", text: body.join("\n") });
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
      if (page.lead !== undefined || page.body !== undefined || page.details.length) {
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
  if (page.lead !== undefined || page.body !== undefined || page.details.length) flush();
  return result;
}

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
  compact: boolean;
  dense?: true;
  needsRoom?: true;
  pages: FocusPage[];
};
export function fitFocusPaper(
  paper: HTMLElement,
  explanation: string,
  details: BoardDetail[],
  readVisual: (block: BoardVisual) => string = boardVisualText,
): FocusFit {
  if (fitsElement(paper)) return { compact: false, pages: [] as FocusPage[] };
  const ruler = paper.cloneNode(true) as HTMLElement;
  ruler.classList.add("is-compact");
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
    // A docked mobile sheet fills its grid cell. Else let the compact
    // presentation's width resolve against the same stage as the real paper.
    width: getComputedStyle(paper).position === "relative" ? paper.offsetWidth + "px" : "",
    maxHeight: paper.offsetHeight + "px",
    height: "auto",
  });
  paper.parentElement!.append(ruler);
  try {
    if (fitsElement(ruler)) return { compact: true, pages: [] as FocusPage[] };
    // Only try the final readable density if it avoids a continuation entirely.
    // Large cards still paginate at the more generous compact type size.
    if (matchMedia("(width > 49rem) and (height > 32rem)").matches) {
      ruler.classList.add("is-dense");
      if (fitsElement(ruler)) return { compact: true, dense: true, pages: [] };
      ruler.classList.remove("is-dense");
    }
    const source = ruler.querySelector(".s-inspector")!;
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
    lead.remove();
    body?.remove();
    rich?.remove();
    const fixed = Array.from(source.children);
    const fits: Fits = (page) => {
      source.replaceChildren(...fixed);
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
      return { compact: true, pages: focusPages(explanation, details, fits, readVisual) };
    } catch (error) {
      // A tall relationship heading can use every line of the docked paper.
      // Let the caller reserve the reading area before measuring once more.
      if (
        error instanceof FocusRoomError &&
        getComputedStyle(paper).position === "relative" &&
        !paper.classList.contains("is-roomy")
      )
        return { compact: true, needsRoom: true, pages: [] };
      throw error;
    }
  } finally {
    ruler.remove();
  }
}
