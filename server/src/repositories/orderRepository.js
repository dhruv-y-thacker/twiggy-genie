import { Order } from '../models/Order.js';

const DUPLICATE_KEY = 11000;

export function createOrderRepository() {
  return {
    /** Returns null if this confirmation or this cart was already ordered. */
    async create(fields) {
      try {
        return (await Order.create(fields)).toObject();
      } catch (error) {
        if (error.code === DUPLICATE_KEY) return null;
        throw error;
      }
    },
    findOwned: (userId, id) => Order.findOne({ _id: id, userId }).lean(),
    findByConfirmation: (userId, confirmationId) => Order.findOne({ confirmationId, userId }).lean(),
    findRecent: (userId, limit) => Order.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean(),
    findDue: (now, limit) => Order.find({ nextStatusAt: { $ne: null, $lte: now } }).sort({ nextStatusAt: 1 }).limit(limit).lean(),

    /** Moves an order only if its status is still one of `from`. Returns null if something else moved it first. */
    changeStatus: (id, from, { status, nextStatusAt, steps }) =>
      Order.findOneAndUpdate(
        { _id: id, status: { $in: from } },
        { $set: { status, nextStatusAt }, $push: { history: { $each: steps } } },
        { returnDocument: 'after' },
      ).lean(),
  };
}
