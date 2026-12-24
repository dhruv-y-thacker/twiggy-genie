import { Cart } from '../models/Cart.js';

const DUPLICATE_KEY = 11000;

export function createCartRepository() {
  return {
    async find(userId) {
      try {
        return await Cart.findOneAndUpdate({ userId }, {}, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }).lean();
      } catch (error) {
        // Two first requests at once: the other one created the cart.
        if (error.code === DUPLICATE_KEY) return Cart.findOne({ userId }).lean();
        throw error;
      }
    },

    /** Saves only if nobody changed the cart since `version` was read. */
    async replace(userId, version, { restaurantId, items }) {
      const result = await Cart.updateOne({ userId, version }, { $set: { restaurantId, items }, $inc: { version: 1 } });
      return result.modifiedCount === 1;
    },
  };
}
