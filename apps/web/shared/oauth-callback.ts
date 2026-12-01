/** Both providers return to the same site. Keep the existing public origin on upgrades. */
export function publicOAuthCallback(oauth: {
  github: { redirectURL?: string };
  google: { redirectURL?: string };
}) {
  return oauth.github.redirectURL || oauth.google.redirectURL;
}
