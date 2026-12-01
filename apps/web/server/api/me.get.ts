import { publicOAuthCallback } from "../../shared/oauth-callback";
import { defineHandler, useRuntimeConfig } from "nuxt/server";
import { userData } from "../lib/database";
import { found } from "../utils/input";
export default defineHandler(async (event) => {
  const data = await userData(event);
  const profile = found(await data.getProfile());
  const { user } = await getUserSession(event);
  const callback = publicOAuthCallback(useRuntimeConfig().oauth);
  return {
    user,
    handle: await data.getPublicHandle(),
    profile,
    onboarded: profile.onboardedAt !== null,
    mcpUrl: new URL("/mcp", callback || event.req.url).href,
  };
});
