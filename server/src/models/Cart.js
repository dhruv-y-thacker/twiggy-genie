import mongoose from 'mongoose';

const cartSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  restaurantId: { type: String, default: null },
  // No prices here: they are always read from the menu.
  items: [{ _id: false, dishId: { type: String, required: true }, quantity: { type: Number, required: true, min: 1 } }],
  // Goes up on every change and never down. A preview is valid for one version only.
  version: { type: Number, default: 0 },
});

export const Cart = mongoose.model('Cart', cartSchema);
