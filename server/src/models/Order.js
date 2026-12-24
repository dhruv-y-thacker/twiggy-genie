import mongoose from 'mongoose';
import { ALL_STATUSES } from '../domain/lifecycle.js';
import { addressSnapshot, itemSnapshot } from './orderParts.js';

const orderSchema = new mongoose.Schema(
  {
    _id: String,
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    confirmationId: { type: String, required: true },
    cartVersion: { type: Number, required: true },
    restaurantId: { type: String, required: true },
    restaurantName: { type: String, required: true },
    items: [itemSnapshot],
    total: { type: Number, required: true },
    etaMinutes: { type: Number, required: true },
    address: addressSnapshot,
    status: { type: String, enum: ALL_STATUSES, required: true },
    history: [{ _id: false, status: String, at: Date }],
    nextStatusAt: { type: Date, default: null }, // null once delivered or cancelled
  },
  { timestamps: true },
);

// These two rules stop double orders inside the database, whatever the timing:
// one order per confirmation, and one order per state of a cart.
orderSchema.index({ confirmationId: 1 }, { unique: true });
orderSchema.index({ userId: 1, cartVersion: 1 }, { unique: true });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ nextStatusAt: 1 });

export const Order = mongoose.model('Order', orderSchema);
