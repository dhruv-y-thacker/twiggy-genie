import { Conversation } from '../models/Conversation.js';

const DUPLICATE_KEY = 11000;

export function createConversationRepository() {
  return {
    find: (userId) => Conversation.findOne({ userId }).lean(),

    /** Takes the chat for one turn. Returns null while another turn is running. The lock expires, so a crash cannot block a user. */
    async lock(userId, lockId, lockedUntil) {
      try {
        return await Conversation.findOneAndUpdate(
          { userId, lockedUntil: { $lte: new Date() } },
          { $set: { lockId, lockedUntil } },
          { upsert: true, returnDocument: 'after' },
        ).lean();
      } catch (error) {
        // A locked chat does not match the filter, so the upsert hits the unique index.
        if (error.code === DUPLICATE_KEY) return null;
        throw error;
      }
    },

    /** Saves and unlocks, only if this turn still holds the lock. */
    save: (userId, lockId, { messages, state }) =>
      Conversation.updateOne({ userId, lockId }, { $set: { messages, state, lockId: null, lockedUntil: new Date(0) } }),

    /** Refuses while a turn is running. */
    async remove(userId) {
      const removed = await Conversation.deleteOne({ userId, lockedUntil: { $lte: new Date() } });
      return removed.deletedCount === 1 || (await Conversation.exists({ userId })) === null;
    },
  };
}
