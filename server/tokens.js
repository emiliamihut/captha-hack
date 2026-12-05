import { randomBytes } from 'node:crypto';

/**
 * Tokenuri de verificare: dovada pe care pagina o duce site-ului, iar site-ul o
 * confirmă la /api/siteverify. Un token se poate folosi o singură dată.
 */
export function createTokens({ tokenTtlMs, now }) {
  const tokens = new Map(); // token → { statement, expiresAt }

  function issue(statement) {
    const time = now();
    for (const [token, entry] of tokens) {
      if (entry.expiresAt <= time) tokens.delete(token);
    }
    const token = randomBytes(24).toString('base64url');
    const expiresAt = time + tokenTtlMs;
    tokens.set(token, { statement, expiresAt });
    return { token, expiresAt };
  }

  function redeem(token) {
    const entry = typeof token === 'string' ? tokens.get(token) : undefined;
    if (!entry) return { success: false, error: 'invalid_or_used_token' };
    tokens.delete(token);
    if (entry.expiresAt <= now()) return { success: false, error: 'expired_token' };
    return { success: true, ...entry.statement };
  }

  return { issue, redeem };
}
