import { User } from '../models/User.js';

const DUPLICATE_KEY = 11000;

export function createUserRepository() {
  return {
    /** Returns null when the email is taken. The unique index decides, so races are safe. */
    async create(fields) {
      try {
        return (await User.create(fields)).toObject();
      } catch (error) {
        if (error.code === DUPLICATE_KEY) return null;
        throw error;
      }
    },
    findById: (id) => User.findById(id).lean(),
    findByEmailWithPassword: (email) => User.findOne({ email }).select('+passwordHash').lean(),
    update: (id, changes) =>
      User.findByIdAndUpdate(id, { $set: changes }, { returnDocument: 'after', runValidators: true }).lean(),
  };
}
