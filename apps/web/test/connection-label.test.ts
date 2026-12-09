import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import {
  connectionCardTitle,
  connectionDetailsLabel,
  connectionLabel,
  formatConnectionLabel,
} from "../shared/connection-label";
import { formatLocalTimestamp, localTimestampFields } from "../shared/local-time";
import { serverIconSizes, serverIcons, serverLogoUri } from "../shared/server-icons";

function catalog(messages: typeof en) {
  return (key: string, params?: Record<string, string>) => {
    const value = key.split(".").reduce<unknown>((node, part) => {
      if (node && typeof node === "object") return (node as Record<string, unknown>)[part];
      return undefined;
    }, messages);
    if (typeof value !== "string") throw new Error("missing " + key);
    return value.replace(/\{(\w+)\}/g, (_, name: string) => params?.[name] ?? "");
  };
}

const t = catalog(en);

test("a known redirect host names the product and keeps a different self-reported name", () => {
  for (const messages of [en, ru]) {
    const translate = catalog(messages);
    expect(formatConnectionLabel(connectionLabel("Cursor", "grok.com"), translate)).toBe(
      translate("oauth.knownAs", { product: translate("oauth.product.grok"), name: "Cursor" }),
    );
    expect(messages.oauth.product.grok).toBe("Grok Bot");
    expect(messages.oauth.knownAs).toBe("{product} / {name}");
  }
  expect(formatConnectionLabel(connectionLabel("Cursor IDE", "cursor.com"), t)).toBe(
    t("oauth.knownAs", { product: t("oauth.product.cursor"), name: "Cursor IDE" }),
  );
});

test("cursor.com and www.cursor.com with the declared name Cursor are Grok Bot / Cursor", () => {
  const label = t("oauth.knownAs", {
    product: t("oauth.product.grok"),
    name: t("oauth.product.cursor"),
  });
  for (const host of ["cursor.com", "www.cursor.com", "WWW.CURSOR.COM"]) {
    expect(formatConnectionLabel(connectionLabel("Cursor", host), t), host).toBe(label);
    expect(connectionLabel("Cursor", host).product, host).toBe("cursor");
  }
  expect(formatConnectionLabel(connectionLabel("cursor", "www.cursor.com"), t)).toBe(label);
});

test("www hosts of the other products match exactly, and uncertain hosts keep the raw name", () => {
  expect(formatConnectionLabel(connectionLabel("ChatGPT", "chatgpt.com"), t)).toBe(
    en.oauth.product.chatgpt,
  );
  expect(formatConnectionLabel(connectionLabel("ChatGPT", "www.chatgpt.com"), t)).toBe(
    en.oauth.product.chatgpt,
  );
  expect(formatConnectionLabel(connectionLabel("  Claude  ", "www.claude.ai"), t)).toBe(
    en.oauth.product.claude,
  );
  expect(formatConnectionLabel(connectionLabel("Cursor", "www.grok.com"), t)).toBe(
    t("oauth.knownAs", { product: t("oauth.product.grok"), name: "Cursor" }),
  );
  expect(formatConnectionLabel(connectionLabel(null, "grok.com"), t)).toBe(en.oauth.product.grok);
  expect(formatConnectionLabel(connectionLabel("   ", "cursor.com"), t)).toBe(
    en.oauth.product.cursor,
  );

  for (const host of [
    "preview.grok.com",
    "grok.com.evil.test",
    "notgrok.com",
    "oauth.cursor.com",
    "api.cursor.com",
    "www.cursor.com.evil.test",
    "www.www.cursor.com",
    "cursor.com:8443",
    "www.cursor.com:443",
    "cursor.sh",
    "agent.example.org",
    "localhost",
  ]) {
    expect(formatConnectionLabel(connectionLabel("Cursor", host), t), host).toBe("Cursor");
    expect(connectionLabel("Cursor", host).product, host).toBeNull();
  }
  expect(formatConnectionLabel(connectionLabel(null, "agent.example.org"), t)).toBeNull();
  expect(formatConnectionLabel(connectionLabel("  ", "agent.example.org"), t)).toBeNull();
  expect(connectionLabel("Cursor", "GROK.com").product).toBe("grok");
});

test("initialize icons are absolute PNG and SVG URLs with sizes", () => {
  const origin = "https://startodel.com";
  const icons = serverIcons(origin);
  expect(serverLogoUri(origin)).toBe(origin + "/brand/icon-512.png");
  expect(icons.map((icon) => icon.mimeType)).toEqual([
    ...serverIconSizes.map(() => "image/png"),
    "image/svg+xml",
  ]);
  for (const [index, size] of serverIconSizes.entries()) {
    expect(icons[index]).toEqual({
      src: `${origin}/brand/icon-${size}.png`,
      mimeType: "image/png",
      sizes: [`${size}x${size}`],
    });
  }
  expect(icons.at(-1)).toEqual({
    src: origin + "/brand/favicon.svg",
    mimeType: "image/svg+xml",
    sizes: ["any"],
  });
  for (const size of serverIconSizes) {
    const bytes = readFileSync(new URL(`../public/brand/icon-${size}.png`, import.meta.url));
    expect(bytes.readUInt32BE(16), String(size)).toBe(size);
    expect(bytes.readUInt32BE(20), String(size)).toBe(size);
  }
});

test("connection activity uses the viewer time zone and does not name the zone", () => {
  const iso = "2026-11-28T14:42:00.000Z";
  expect(localTimestampFields).not.toHaveProperty("timeZone");
  expect(localTimestampFields).not.toHaveProperty("timeZoneName");
  const utc = formatLocalTimestamp("en", iso, "UTC");
  const paris = formatLocalTimestamp("en", iso, "Europe/Paris");
  expect(utc).not.toMatch(/\bUTC\b|\bGMT\b/);
  expect(paris).not.toMatch(/\bUTC\b|\bGMT\b/);
  expect(paris).not.toBe(utc);
  expect(utc).toMatch(/42/);
  expect(paris).toMatch(/42/);
  expect(en.connectedAgent.lastActive.replace("{date}", utc)).not.toMatch(/\bUTC\b/);

  const source = readFileSync(
    new URL("../app/components/ui/AgentIdentity.vue", import.meta.url),
    "utf8",
  );
  expect(source).toContain("onMounted");
  expect(source).toContain("formatLocalTimestamp");
  expect(source).not.toContain("timeZoneName");
  expect(source).not.toContain('timeZone: "UTC"');
});

test("connection cards title OAuth by the recognised product and drop it from the details line", () => {
  const oauth = (label: string | null, host: string, clientName: string | null) => ({
    via: "oauth" as const,
    label,
    host,
    clientName,
  });
  for (const [host, product] of [
    ["chatgpt.com", "chatgpt"],
    ["claude.ai", "claude"],
    ["grok.com", "grok"],
  ] as const) {
    const item = oauth(en.oauth.product[product], host, "openai-mcp");
    expect(connectionCardTitle(item, t), host).toBe(en.oauth.product[product]);
    const bridge = oauth("openai-mcp", host, "openai-mcp");
    expect(connectionCardTitle(bridge, t), host).toBe(
      t("oauth.knownAs", { product: en.oauth.product[product], name: "openai-mcp" }),
    );
    expect(connectionDetailsLabel(bridge, t), host).toBeNull();
    expect(connectionDetailsLabel(item, t), host).toBeNull();
  }
  const grokBot = oauth("Cursor", "www.cursor.com", "Study Bridge");
  expect(connectionCardTitle(grokBot, t)).toBe(
    t("oauth.knownAs", { product: en.oauth.product.grok, name: en.oauth.product.cursor }),
  );
  expect(connectionDetailsLabel(grokBot, t)).toBeNull();

  const unknown = oauth("Study Desk", "agent.example.org", "openai-mcp");
  expect(connectionCardTitle(unknown, t)).toBe("openai-mcp");
  expect(connectionDetailsLabel(unknown, t)).toBe("Study Desk");
  const unnamed = oauth(null, "agent.example.org", null);
  expect(connectionCardTitle(unnamed, t)).toBe(en.oauth.unnamed);
  expect(connectionDetailsLabel(unnamed, t)).toBe(en.oauth.unnamed);

  const token = { via: "token" as const, label: "Laptop", clientName: "Study Desk" };
  expect(connectionCardTitle(token, t)).toBe("Study Desk");
});
