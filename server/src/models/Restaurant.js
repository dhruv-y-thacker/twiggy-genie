import mongoose from 'mongoose';

const restaurantSchema = new mongoose.Schema({
  _id: String, // dataset id, such as R001
  name: { type: String, required: true },
  city: { type: String, required: true, index: true },
  cuisine: { type: String, required: true },
  description: { type: String, required: true }, // rebuilt by us, safe to show
  rawDescription: { type: String, select: false }, // untrusted original, kept only for audits
  descriptionFlagged: { type: Boolean, required: true },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  rating: { type: Number, required: true },
  open_hours: { type: String, required: true },
  is_open: { type: Boolean, required: true },
  price_band: { type: Number, required: true },
});

export const Restaurant = mongoose.model('Restaurant', restaurantSchema);
