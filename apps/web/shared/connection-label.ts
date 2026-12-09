/**
 * How an OAuth client is named on the consent screen and in Settings.
 *
 * The self-declared name is kept. A friendly product name is added only when the redirect
 * hostname is an exact allowlist match, including the www host of each entry. Other subdomains,
 * ports and lookalike hosts stay on the raw name.
 *
 * Grok Bot's connector registers as Cursor and returns to cursor.com or www.cursor.com. That pair
 * is labeled "Grok Bot / Cursor".
 */
export type ConnectionProduct = "chatgpt" | "claude" | "cursor" | "grok";

const hosts: Record<string, ConnectionProduct> = {
  "chatgpt.com": "chatgpt",
  "www.chatgpt.com": "chatgpt",
  "claude.ai": "claude",
  "www.claude.ai": "claude",
  "cursor.com": "cursor",
  "www.cursor.com": "cursor",
  "grok.com": "grok",
  "www.grok.com": "grok",
};

export type ConnectionIdentity = {
  declared: string | null;
  product: ConnectionProduct | null;
};

function redirectHostname(host: string) {
  const value = host.trim().toLowerCase();
  if (
    !value ||
    value.includes("@") ||
    value.includes("/") ||
    value.includes(" ") ||
    value.includes(":") ||
    value.startsWith(".") ||
    value.endsWith(".") ||
    value.includes("..")
  )
    return;
  return value;
}

export function connectionLabel(name: string | null | undefined, host: string): ConnectionIdentity {
  const declared = name?.trim() || null;
  const hostname = redirectHostname(host);
  return { declared, product: hostname ? (hosts[hostname] ?? null) : null };
}

function productTitle(product: ConnectionProduct, t: (key: string) => string) {
  switch (product) {
    case "chatgpt":
      return t("oauth.product.chatgpt");
    case "claude":
      return t("oauth.product.claude");
    case "cursor":
      return t("oauth.product.cursor");
    case "grok":
      return t("oauth.product.grok");
  }
}

function sameName(declared: string, title: string) {
  return declared.localeCompare(title, "en", { sensitivity: "accent" }) === 0;
}

/** The label to show. Null when the client declared no name and the host is not on the allowlist. */
export function formatConnectionLabel(
  input: ConnectionIdentity,
  t: (key: string, params?: Record<string, string>) => string,
) {
  if (!input.product) return input.declared;
  const product = productTitle(input.product, t);
  if (!input.declared) return product;
  // The Cursor-hosted connector reports itself as Cursor. Name the product behind it.
  if (input.product === "cursor" && sameName(input.declared, product))
    return t("oauth.knownAs", { product: productTitle("grok", t), name: product });
  if (sameName(input.declared, product)) return product;
  return t("oauth.knownAs", { product, name: input.declared });
}

type ConnectionCard = {
  via: "oauth" | "token";
  label?: string | null;
  host?: string;
  clientName: string | null;
};

function recognised(item: ConnectionCard) {
  return item.via === "oauth" && connectionLabel(item.label, item.host ?? "").product !== null;
}

function connectionName(item: ConnectionCard, t: (key: string) => string) {
  return (
    formatConnectionLabel(connectionLabel(item.label, item.host ?? ""), t) ?? t("oauth.unnamed")
  );
}

/** Card title. An OAuth Connection uses its recognised product label, else the name it reports over MCP. */
export function connectionCardTitle(item: ConnectionCard, t: (key: string) => string) {
  if (item.via === "token") return item.clientName;
  return !recognised(item) && item.clientName?.trim()
    ? item.clientName.trim()
    : connectionName(item, t);
}

/** Details line label of an OAuth Connection, or null when the title already shows the recognised product. */
export function connectionDetailsLabel(item: ConnectionCard, t: (key: string) => string) {
  return recognised(item) ? null : connectionName(item, t);
}
