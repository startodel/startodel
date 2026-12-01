import { createError, defineHandler, getQuery, sendRedirect, type RequestEvent } from "nuxt/server";
import { SignInConflict, type GitHubIdentity, type GoogleIdentity } from "@startodel/db";
import { requireUser } from "../utils/require-user";
import { signIn } from "./database";
import { consentPath, localized, pendingRequest } from "./oauth-http";

type Provider = "github" | "google";
type ProviderIdentity = GitHubIdentity | GoogleIdentity;
type AuthHandler = (event: RequestEvent) => Promise<unknown>;

function linkOwner(
  event: RequestEvent,
  provider: Provider,
  session: Awaited<ReturnType<typeof getUserSession>>,
) {
  const state = getQuery(event).state;
  return state && state === session.secure?.[`${provider}LinkState`] ? session.user?.id : undefined;
}

export async function finishProviderSignIn(
  event: RequestEvent,
  provider: Provider,
  profile: () => ProviderIdentity | Promise<ProviderIdentity>,
) {
  const session = await getUserSession(event);
  const owner = linkOwner(event, provider, session);
  try {
    const account = await signIn(await profile(), owner);
    const pending = !owner && !session.user ? pendingRequest(session) : undefined;
    await replaceUserSession(event, { user: account, secure: { oauthPending: pending } });
    return sendRedirect(
      event,
      localized(event, owner ? "/settings" : pending ? consentPath(pending.id) : "/dashboard"),
    );
  } catch (error) {
    return sendRedirect(
      event,
      localized(event, owner ? "/settings" : "/signin") +
        (error instanceof SignInConflict ? "?error=conflict" : "?error=oauth"),
    );
  }
}

export async function providerError(event: RequestEvent, provider: Provider) {
  const owner = linkOwner(event, provider, await getUserSession(event));
  return sendRedirect(event, localized(event, owner ? "/settings" : "/") + "?error=oauth");
}

export function providerRoute(provider: Provider, oauth: AuthHandler) {
  return defineHandler(async (event) => {
    if (event.req.method === "GET") {
      if (getQuery(event).error) return providerError(event, provider);
      try {
        return await oauth(event);
      } catch {
        return providerError(event, provider);
      }
    }
    if (event.req.method !== "POST") throw createError({ status: 405 });
    await requireUser(event);
    const origin = new URL(useRuntimeConfig().oauth[provider].redirectURL || event.req.url).origin;
    if (event.req.headers.get("origin") !== origin || new URL(event.req.url).search)
      throw createError({ status: 403 });
    const redirect = await oauth(event);
    const location = event.res.headers.get("location");
    const state = location && new URL(location, origin).searchParams.get("state");
    if (state) await setUserSession(event, { secure: { [`${provider}LinkState`]: state } });
    return redirect;
  });
}
