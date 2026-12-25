import { createHash, randomBytes } from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;
export const TOKEN_LIFE_MS = { session: 7 * DAY_MS, mcp: 90 * DAY_MS };

// Tokens are 256 random bits, so a fast hash is enough. Slow hashes are for guessable passwords.
const hash = (token) => createHash('sha256').update(token).digest('hex');

export function createTokenService({ tokens, users }) {
  return {
    async issue(userId, kind, lifeMs = TOKEN_LIFE_MS[kind]) {
      const token = `twg_${randomBytes(32).toString('base64url')}`;
      const expiresAt = new Date(Date.now() + lifeMs);
      await tokens.create({ userId, kind, tokenHash: hash(token), expiresAt });
      return token;
    },

    /** Returns the owner, or null if the token is unknown, expired or of another kind. */
    async findOwner(token, kind) {
      const record = await tokens.findActive(hash(token), kind);
      return record ? users.findById(record.userId) : null;
    },

    revoke: (token) => tokens.remove(hash(token)),
    revokeAll: (userId, kind) => tokens.removeAll(userId, kind),
  };
}
