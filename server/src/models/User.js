import mongoose from 'mongoose';
import { ALLERGENS } from '../domain/allergens.js';
import { DIETS } from '../domain/guardrails.js';
import { CITY_CENTRES } from '../domain/eta.js';

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Eval users have no password, so they cannot log in through the website.
    passwordHash: { type: String, select: false },
    name: { type: String, required: true },
    diet: { type: String, enum: DIETS, required: true },
    allergens: [{ type: String, enum: ALLERGENS }],
    budget: { type: Number, required: true, min: 1 },
    address: {
      text: { type: String, required: true },
      city: { type: String, enum: Object.keys(CITY_CENTRES), required: true },
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
    },
    isEval: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);
