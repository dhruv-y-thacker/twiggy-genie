import { createHash, randomBytes } from 'node:crypto';
import { Token } from '../models/Token.js';
import { User } from '../models/User.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const TOKEN_LIFE_MS = { session: 7 * DAY_MS, mcp: 90 * DAY_MS };

// Tokens are 256 random bits, so a fast hash is enough. Slow hashes are for guessable passwords.
const hash = (token) => createHash('sha256').update(token).digest('hex');

export async function issueToken(userId, kind) {
  const token = `twg_${randomBytes(32).toString('base64url')}`;
  await Token.create({ userId, kind, tokenHash: hash(token), expiresAt: new Date(Date.now() + TOKEN_LIFE_MS[kind]) });
  return token;
}

/** Returns the token's owner, or null if it is unknown, expired or of another kind. */
export async function findUserByToken(token, kind) {
  const record = await Token.findOne({ tokenHash: hash(token), kind, expiresAt: { $gt: new Date() } }).lean();
  return record ? User.findById(record.userId).lean() : null;
}

export async function revokeToken(token) {
  await Token.deleteOne({ tokenHash: hash(token) });
}
