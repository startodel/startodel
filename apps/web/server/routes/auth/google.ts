import { z } from "zod";
import { finishProviderSignIn, providerError, providerRoute } from "../../lib/provider-auth";

const googleProfile = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().optional(),
  email_verified: z.boolean().optional(),
  name: z.string().optional(),
  picture: z.string().optional(),
});

export default providerRoute(
  "google",
  defineOAuthGoogleEventHandler({
    config: { scope: ["openid", "email", "profile"] },
    onSuccess: (event, { user }) =>
      finishProviderSignIn(event, "google", () => {
        const profile = googleProfile.parse(user);
        return {
          sub: profile.sub,
          email: profile.email,
          emailVerified: profile.email_verified === true,
          name: profile.name ?? null,
          avatarUrl: profile.picture ?? null,
        };
      }),
    onError: (event) => providerError(event, "google"),
  }),
);
