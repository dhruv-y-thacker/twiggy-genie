import { Token } from '../models/Token.js';

export function createTokenRepository() {
  return {
    create: (fields) => Token.create(fields),
    findActive: (tokenHash, kind) => Token.findOne({ tokenHash, kind, expiresAt: { $gt: new Date() } }).lean(),
    remove: (tokenHash) => Token.deleteOne({ tokenHash }),
  };
}
