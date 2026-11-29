/**
 * How an OAuth client is named on the consent screen and in Settings.
 *
 * The self-declared name is kept. A friendly product name is added only when the redirect
 * hostname is an exact allowlist match. Subdomains, ports and lookalike hosts stay on the raw name.
 */
export type ConnectionProduct = "chatgpt" | "claude" | "cursor" | "grok";

const hosts: Record<string, ConnectionProduct> = {
  "chatgpt.com": "chatgpt",
  "claude.ai": "claude",
  "cursor.com": "cursor",
  "grok.com": "grok",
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

/** The label to show. Null when the client declared no name and the host is not on the allowlist. */
export function formatConnectionLabel(
  input: ConnectionIdentity,
  t: (key: string, params?: Record<string, string>) => string,
) {
  if (!input.product) return input.declared;
  const product = productTitle(input.product, t);
  if (
    !input.declared ||
    input.declared.localeCompare(product, "en", { sensitivity: "accent" }) === 0
  )
    return product;
  return t("oauth.knownAs", { product, name: input.declared });
}
