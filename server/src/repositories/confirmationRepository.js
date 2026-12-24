import { Confirmation } from '../models/Confirmation.js';

export function createConfirmationRepository() {
  return {
    create: (fields) => Confirmation.create(fields),
    findOwned: (userId, id) => Confirmation.findOne({ _id: id, userId }).lean(),
    markHighValueAsked: (id) => Confirmation.updateOne({ _id: id }, { $set: { highValueAskedAt: new Date() } }),
  };
}
