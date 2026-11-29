/** Tokens the Owner can still use: connected, or created and not yet connected. */
export function actionableTokens<T extends { revokedAt: string | null }>(
  tokens: readonly T[],
): T[] {
  return tokens.filter((token) => !token.revokedAt);
}
