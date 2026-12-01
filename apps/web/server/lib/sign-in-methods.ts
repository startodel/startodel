import { createError, defineHandler } from "nuxt/server";
import { userData } from "./database";
import { mailTransportMode } from "./mail-transport";

export function availableSignInMethods() {
  const { github, google } = useRuntimeConfig().oauth;
  return {
    email: mailTransportMode() !== "unavailable",
    github: !!(github.clientId && github.clientSecret),
    google: !!(google.clientId && google.clientSecret),
  };
}

export function unlinkProvider(provider: "github" | "google") {
  return defineHandler(async (event) => {
    const data = await userData(event);
    const available = availableSignInMethods();
    const user = await data.unlinkProvider(provider, available);
    if (!user) {
      if (!available.email && (await data.getSignInMethods())?.email)
        throw createError({
          status: 503,
          message: "Email sign-in unavailable",
          data: { reason: "unavailable" },
        });
      throw createError({
        status: 409,
        message: "Another sign-in method required",
        data: { reason: "lastMethod" },
      });
    }
    await replaceUserSession(event, { user });
    return { ok: true };
  });
}
