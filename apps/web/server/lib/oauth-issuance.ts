import { isUuid } from "@startodel/core";
import type { OAuthIssuance } from "@startodel/db";
import { useRuntimeConfig } from "nuxt/server";

export function platformOwnerIds() {
  const { platformOwnerIds: value } = useRuntimeConfig();
  return typeof value === "string"
    ? value
        .split(",")
        .map((id) => id.trim().toLowerCase())
        .filter(isUuid)
    : [];
}

// This switch is never consulted when resolving an existing bearer or refreshing it.
export function oauthIssuance(): OAuthIssuance {
  return {
    scoped: useRuntimeConfig().mcpScopedGrants === "enabled",
    platformOwnerIds: platformOwnerIds(),
  };
}
