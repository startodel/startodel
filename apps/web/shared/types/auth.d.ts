declare module "#auth-utils" {
  interface SecureSessionData {
    providerReturn?: { state: string; path: string; expires: number };
    googleLinkState?: string;
    githubLinkState?: string;
    oauthPending?: { id: string; expires: number } | null;
  }
  interface User {
    id: string;
    login: string;
    name: string | null;
    avatarUrl: string | null;
  }
}

export {};
