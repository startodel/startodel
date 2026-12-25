import { createError, defineHandler, getRouterParam } from "nuxt/server";
import { oauthIssuance } from "../../lib/oauth-issuance";
import { pendingRequest } from "../../lib/oauth-http";
import { userData } from "../../lib/database";
export default defineHandler(async (event) => {
  event.res.headers.set("referrer-policy", "no-referrer");
  const request = pendingRequest(await getUserSession(event));
  if (request && request.id === getRouterParam(event, "id")) {
    const preview = await (
      await userData(event)
    ).connections.preview(useRuntimeConfig().appSecret, request.id, oauthIssuance());
    if (preview) return preview;
  }
  throw createError({ status: 404 });
});
