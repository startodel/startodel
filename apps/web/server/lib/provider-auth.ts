import { requestVisitor } from "./visitor";
import { platformHome, signInReturnTo } from "../../shared/return-to";
import { createError, defineHandler, getQuery, sendRedirect, type RequestEvent } from "nuxt/server";
import { SignInConflict, type GitHubIdentity, type GoogleIdentity } from "@startodel/db";
import { requireUser } from "../utils/require-user";
import { signIn } from "./database";
import { consentPath, localized, pendingRequest, rememberSignInLocale } from "./oauth-http";
import type { UiLocale } from "../../shared/locale";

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

function pendingReturn(event: RequestEvent, session: Awaited<ReturnType<typeof getUserSession>>) {
  const intent = session.secure?.providerReturn;
  if (intent && intent.state === getQuery(event).state && intent.expires > Date.now())
    return signInReturnTo(intent.path);
}

function redirectState(event: RequestEvent) {
  const location = event.res.headers.get("location");
  return location && new URL(location, event.req.url).searchParams.get("state");
}

export async function finishProviderSignIn(
  event: RequestEvent,
  provider: Provider,
  profile: () => ProviderIdentity | Promise<ProviderIdentity>,
) {
  const session = await getUserSession(event);
  const owner = linkOwner(event, provider, session);
  const returnTo = !owner ? pendingReturn(event, session) : undefined;
  try {
    const account = await signIn(await profile(), owner, requestVisitor(event));
    const pending = !owner && !session.user ? pendingRequest(session) : undefined;
    await replaceUserSession(event, { user: account, secure: { oauthPending: pending } });
    const destination = owner
      ? localized(event, "/settings")
      : pending
        ? localized(event, consentPath(pending.id))
        : (returnTo ?? localized(event, platformHome));
    return sendRedirect(event, destination);
  } catch (error) {
    const query = new URLSearchParams({
      error: error instanceof SignInConflict ? "conflict" : "oauth",
    });
    if (returnTo) query.set("returnTo", returnTo);
    return sendRedirect(event, localized(event, owner ? "/settings" : "/signin") + "?" + query);
  }
}

export async function providerError(event: RequestEvent, provider: Provider, locale?: UiLocale) {
  const session = await getUserSession(event);
  const owner = linkOwner(event, provider, session);
  const returnTo = !owner && pendingReturn(event, session);
  if (returnTo)
    return sendRedirect(
      event,
      localized(event, "/signin", locale) + "?" + new URLSearchParams({ error: "oauth", returnTo }),
    );
  return sendRedirect(event, localized(event, owner ? "/settings" : "/", locale) + "?error=oauth");
}

export function providerRoute(provider: Provider, oauth: AuthHandler) {
  return defineHandler(async (event) => {
    if (event.req.method === "GET") {
      const query = getQuery(event);
      // The callback is a cross-site navigation, so the language has to be stored on this response.
      const locale = !query.code && !query.state ? rememberSignInLocale(event) : undefined;
      if (query.error) return providerError(event, provider, locale);
      try {
        const returnTo = !query.code && !query.state && signInReturnTo(query.returnTo);
        const redirect = await oauth(event);
        const state = returnTo && redirectState(event);
        if (state && returnTo)
          await setUserSession(event, {
            secure: {
              providerReturn: { state, path: returnTo, expires: Date.now() + 15 * 60_000 },
            },
          });
        return redirect;
      } catch {
        return providerError(event, provider, locale);
      }
    }
    if (event.req.method !== "POST") throw createError({ status: 405 });
    await requireUser(event);
    const origin = new URL(useRuntimeConfig().oauth[provider].redirectURL || event.req.url).origin;
    if (event.req.headers.get("origin") !== origin || new URL(event.req.url).search)
      throw createError({ status: 403 });
    const redirect = await oauth(event);
    const state = redirectState(event);
    if (state) await setUserSession(event, { secure: { [`${provider}LinkState`]: state } });
    return redirect;
  });
}
