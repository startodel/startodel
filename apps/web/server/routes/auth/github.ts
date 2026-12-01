import { finishProviderSignIn, providerError, providerRoute } from "../../lib/provider-auth";

async function verifiedPrimaryEmail(token: string) {
  const api = useRuntimeConfig().oauth.github.apiURL;
  for (let page = 1; ; page++) {
    const emails = await $fetch<{ email: string; verified: boolean; primary: boolean }[]>(
      api + "/user/emails",
      {
        query: { per_page: 100, page },
        headers: { Authorization: "token " + token, "User-Agent": "Startodel" },
        retry: 0,
        timeout: 10000,
      },
    );
    const primary = emails.find((entry) => entry.primary === true);
    if (primary || emails.length < 100)
      return primary?.verified === true ? primary.email : undefined;
  }
}

export default providerRoute(
  "github",
  defineOAuthGitHubEventHandler({
    config: { scope: ["user:email"] },
    onSuccess: (event, { user, tokens }) =>
      finishProviderSignIn(event, "github", async () => ({
        githubId: BigInt(user.id),
        login: user.login,
        name: user.name,
        avatarUrl: user.avatar_url,
        verifiedPrimaryEmail: await verifiedPrimaryEmail(tokens.access_token),
      })),
    onError: (event) => providerError(event, "github"),
  }),
);
