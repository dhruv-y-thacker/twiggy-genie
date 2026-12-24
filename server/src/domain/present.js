// What the outside world sees of a dish or restaurant. Fields are listed one by one,
// so a new private database field can never leak by accident.
import { distanceKm } from './eta.js';

export function presentDish(dish, eta) {
  const { _id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating } = dish;
  return { id: _id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating, eta_minutes: eta };
}

export function presentRestaurant(restaurant, address) {
  const { _id, name, city, cuisine, description, rating, price_band, open_hours, is_open } = restaurant;
  return {
    id: _id,
    name,
    city,
    cuisine,
    description,
    rating,
    price_band,
    open_hours,
    is_open,
    distance_km: Number(distanceKm(restaurant, address).toFixed(1)),
  };
}
