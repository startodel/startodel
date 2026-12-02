import { expect, test } from "vite-plus/test";
import {
  postLength,
  postText,
  shareMessage,
  shareText,
  telegramShareUrl,
  xShareUrl,
} from "../app/utils/share";

const url = "https://startodel.com/ru/t/nodejs-backend-event-loop-streams";
const title = "Node.js backend: event loop, стримы и асинхронность";
const hook = "Бесплатный трек на Startodel: 13 тем, 40 уроков, ≈ 5,5 ч";

test("the share text is the title and one line about it, and the message ends with the link", () => {
  expect(shareText(title, hook)).toBe(title + "\n" + hook);
  expect(shareText(title)).toBe(title);
  expect(shareMessage(title, hook, url)).toBe(title + "\n" + hook + "\n" + url);
  expect(shareMessage(title, undefined, url)).toBe(title + "\n" + url);
});

test("Telegram and X get the text and the link as separate, fully encoded parameters", () => {
  const telegram = new URL(telegramShareUrl(url, shareText(title, hook)));
  expect(telegram.origin + telegram.pathname).toBe("https://t.me/share/url");
  expect([...telegram.searchParams]).toEqual([
    ["url", url],
    ["text", title + "\n" + hook],
  ]);
  // A space is %20 and a line break is %0A, so no client reads a plus sign as text.
  expect(telegram.search).not.toMatch(/[+ \n]/);
  expect(telegram.search).toContain("%0A");

  const x = new URL(xShareUrl(url, "50% & more?"));
  expect(x.origin + x.pathname).toBe("https://x.com/intent/post");
  expect([...x.searchParams]).toEqual([
    ["text", "50% & more?"],
    ["url", url],
  ]);
});

test("a post is measured the way X weighs it", () => {
  expect(postLength("Track")).toBe(5);
  expect(postLength("Трек, 5 тем")).toBe(11);
  // CJK, emoji and the ellipsis weigh two each.
  expect(postLength("日本語")).toBe(6);
  expect(postLength("🚀")).toBe(2);
  expect(postLength("…")).toBe(2);
  // A decomposed letter counts as the one character it composes to.
  expect(postLength("и\u0306")).toBe(1);
});

test("a post with its link fits in 280 and a long title is cut before the line about it", () => {
  // 280, less the 23 a link always counts for and the space before it.
  const room = 256;
  expect(postText(title, hook)).toBe(title + "\n" + hook);
  expect(postText(title)).toBe(title);

  const long = "Очень длинное название трека ".repeat(18).trim();
  const post = postText(long, hook);
  expect(postLength(post)).toBeLessThanOrEqual(room);
  expect(postLength(post)).toBeGreaterThan(room - 3);
  expect(post.endsWith("…\n" + hook)).toBe(true);
  expect(post).not.toMatch(/\s…/);
  expect(long.startsWith(post.slice(0, post.indexOf("…")))).toBe(true);

  // Heavy characters run out of room twice as fast.
  const heavy = postText("課".repeat(200), hook);
  expect(postLength(heavy)).toBeLessThanOrEqual(room);
  expect(heavy.endsWith("…\n" + hook)).toBe(true);

  // A cut never leaves half of an emoji.
  const emoji = postText("👩‍💻".repeat(80));
  expect(postLength(emoji)).toBeLessThanOrEqual(room);
  expect(emoji.replace(/…$/, "").replaceAll("👩‍💻", "")).toBe("");

  // When the line about it leaves no room for a title, the whole text is cut instead.
  const crowded = postText("Title", "x".repeat(300));
  expect(postLength(crowded)).toBeLessThanOrEqual(room);
  expect(crowded.startsWith("Title\nxxx")).toBe(true);
  expect(crowded.endsWith("…")).toBe(true);
});
