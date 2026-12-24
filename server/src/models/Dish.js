import mongoose from 'mongoose';

const dishSchema = new mongoose.Schema({
  _id: String, // dataset id, such as D0001
  restaurant_id: { type: String, ref: 'Restaurant', required: true, index: true },
  name: { type: String, required: true },
  veg_type: { type: String, enum: ['veg', 'egg', 'nonveg'], required: true },
  jain_friendly: { type: Boolean, required: true },
  spice_level: { type: Number, required: true },
  allergens: { type: [String], required: true },
  price: { type: Number, required: true },
  prep_minutes: { type: Number, required: true },
  rating: { type: Number, required: true },
});

export const Dish = mongoose.model('Dish', dishSchema);
