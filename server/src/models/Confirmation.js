import mongoose from 'mongoose';
import { addressSnapshot, itemSnapshot } from './orderParts.js';

const confirmationSchema = new mongoose.Schema(
  {
    _id: String, // random and unguessable: this is the confirmation id
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    cartVersion: { type: Number, required: true },
    restaurantId: { type: String, required: true },
    restaurantName: { type: String, required: true },
    items: [itemSnapshot],
    total: { type: Number, required: true },
    etaMinutes: { type: Number, required: true },
    address: addressSnapshot,
    // Limits stated in the request, checked again when the order is placed.
    limits: { diet: String, allergens: [String] },
    highValueAskedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// Cleanup only, a day late on purpose, so a late user is told "expired" and not "unknown".
confirmationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const Confirmation = mongoose.model('Confirmation', confirmationSchema);
