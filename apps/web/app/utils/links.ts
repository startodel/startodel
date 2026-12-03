import { parseHttpUrl } from "@startodel/core";

export function httpUrl(value: string) {
  return parseHttpUrl(value)?.href;
}
export function trackSourceLink(value: string) {
  const url = parseHttpUrl(value);
  if (!url) return;
  return {
    href: url.href,
    label: url.host.replace(/^www\./, "") + url.pathname.replace(/\/+$/, ""),
  };
}
export function youtubeEmbed(value: string) {
  const url = parseHttpUrl(value);
  if (!url) return;
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") id = /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
  if (["youtube.com", "www.youtube.com"].includes(url.hostname)) {
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/shorts\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
  }
  if (id && /^[\w-]{11}$/.test(id)) return "https://www.youtube-nocookie.com/embed/" + id;
}
