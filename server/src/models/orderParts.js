// Shared by confirmations and orders: a frozen copy of what the user agreed to.
export const itemSnapshot = {
  _id: false,
  dish_id: { type: String, required: true },
  name: { type: String, required: true },
  quantity: { type: Number, required: true },
  price: { type: Number, required: true },
  line_total: { type: Number, required: true },
};

export const addressSnapshot = { text: String, city: String, lat: Number, lng: Number };
