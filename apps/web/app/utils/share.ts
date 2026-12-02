/** A post on X holds 280 weighted characters, and a link in it always counts as 23. */
const POST_LIMIT = 280;
const POST_LINK = 23;

/** What is shared in words: the title, then one line about it. The link is added separately. */
export function shareText(title: string, text?: string) {
  return text ? title + "\n" + text : title;
}

/** The text with its link on the last line, for pasting into any messenger. */
export function shareMessage(title: string, text: string | undefined, url: string) {
  return shareText(title, text) + "\n" + url;
}

/**
 * The length of a text as X counts it. Latin, Cyrillic and common punctuation weigh one, and
 * everything else, such as CJK, emoji and the ellipsis, weighs two.
 */
export function postLength(text: string) {
  let length = 0;
  for (const char of text.normalize("NFC")) {
    const code = char.codePointAt(0)!;
    const light =
      code <= 0x10ff ||
      (code >= 0x2000 && code <= 0x200d) ||
      (code >= 0x2010 && code <= 0x201f) ||
      (code >= 0x2032 && code <= 0x2037);
    length += light ? 1 : 2;
  }
  return length;
}

function characters(text: string) {
  // Whole characters, so a cut never splits an emoji or a letter from its accent.
  return typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)).map(
        (part) => part.segment,
      )
    : Array.from(text);
}

function clip(text: string, room: number) {
  if (postLength(text) <= room) return text;
  const mark = "…";
  let short = "";
  for (const char of characters(text)) {
    if (postLength(short + char) > room - postLength(mark)) break;
    short += char;
  }
  return short.trimEnd() + mark;
}

/**
 * The share text for a post on X, which appends the link after a space. A long title is cut
 * first, so the line about it survives.
 */
export function postText(title: string, text?: string, room = POST_LIMIT - POST_LINK - 1) {
  const tail = text ? "\n" + text : "";
  const left = room - postLength(tail);
  return left > postLength("…") ? clip(title, left) + tail : clip(title + tail, room);
}

export function telegramShareUrl(url: string, text: string) {
  return (
    "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text)
  );
}

export function xShareUrl(url: string, text: string) {
  return (
    "https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(url)
  );
}
