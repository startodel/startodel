import { randomBytes } from "node:crypto";

// Keep public identities distinct even when two fixtures with the same base coexist.
export function fixtureIdentity(base: string) {
  return `${base}-${randomBytes(6).toString("hex")}`;
}
